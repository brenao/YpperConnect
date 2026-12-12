-- =====================================================================
-- Sprint 5: pesquisa de satisfacao (CSAT), API publica e webhooks
--
--   - chamado_avaliacoes: nota de 1 a 5 (e comentario) do solicitante,
--     pelo sistema ou pelo link do e-mail de chamado resolvido;
--   - api_chaves: chaves por empresa (so o hash fica no banco). A API age
--     com a identidade de quem criou a chave: o RLS continua valendo;
--   - webhooks + webhook_entregas: avisos HTTP assinados para outros
--     sistemas (chamado criado, atualizado, resolvido; mudanca aprovada
--     ou rejeitada), com registro de cada entrega.
-- =====================================================================

-- Chamado aberto pela API tem origem propria.
alter table public.chamados drop constraint chamados_origem_check;
alter table public.chamados add constraint chamados_origem_check
  check (origem in ('portal', 'ia', 'email', 'telefone', 'api'));

-- ---------------------------------------------------------------------
-- 1. Avaliacao do atendimento
-- ---------------------------------------------------------------------
create table public.chamado_avaliacoes (
  tenant_id      uuid not null references public.tenants (id) on delete cascade,
  chamado_id     uuid not null,
  nota           smallint not null check (nota between 1 and 5),
  comentario     text check (char_length(comentario) <= 2000),
  avaliado_por   uuid not null,
  origem         text not null default 'sistema' check (origem in ('sistema', 'email')),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  constraint pk_chamado_avaliacoes primary key (tenant_id, chamado_id),
  constraint fk_chamado_avaliacoes_chamado foreign key (tenant_id, chamado_id)
    references public.chamados (tenant_id, id) on delete cascade
);
create index ix_chamado_avaliacoes_data on public.chamado_avaliacoes (tenant_id, criado_em desc);

create trigger tg_chamado_avaliacoes_atualizado before update on public.chamado_avaliacoes
  for each row execute function app.tocar_atualizado_em();

revoke all on public.chamado_avaliacoes from anon, authenticated;
grant select on public.chamado_avaliacoes to authenticated;
alter table public.chamado_avaliacoes enable row level security;

-- A TI e a gestao (internos) leem todas; o solicitante le a sua.
create policy chamado_avaliacoes_ler on public.chamado_avaliacoes for select to authenticated
  using (app.eh_interno(tenant_id) or avaliado_por = (select auth.uid()));
create policy chamado_avaliacoes_empresa_da_sessao on public.chamado_avaliacoes
  as restrictive for all to authenticated
  using (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())
  with check (app.tenant_corrente() is null or tenant_id = app.tenant_corrente());

-- Nucleo: so o solicitante, so com o chamado resolvido ou fechado. Pode
-- mudar de ideia (a nota e substituida), ate 30 dias depois da solucao.
create or replace function app.gravar_avaliacao(
  p_chamado uuid, p_usuario uuid, p_nota integer, p_comentario text, p_origem text)
returns void
language plpgsql security definer set search_path = '' as $$
declare c public.chamados;
begin
  select * into c from public.chamados where id = p_chamado and excluido_em is null;
  if c.id is null then
    raise exception 'Chamado nao encontrado.' using errcode = 'P0002';
  end if;
  if c.solicitante_id is distinct from p_usuario then
    raise exception 'So quem abriu o chamado avalia o atendimento.' using errcode = '42501';
  end if;
  if c.status not in ('resolvido', 'fechado') then
    raise exception 'O chamado ainda nao foi resolvido.' using errcode = '22023';
  end if;
  if coalesce(c.resolvido_em, c.fechado_em, now()) < now() - interval '30 days' then
    raise exception 'O prazo para avaliar este chamado terminou.' using errcode = '22023';
  end if;
  if p_nota is null or p_nota not between 1 and 5 then
    raise exception 'Nota invalida.' using errcode = '22023';
  end if;

  insert into public.chamado_avaliacoes (tenant_id, chamado_id, nota, comentario, avaliado_por, origem)
  values (c.tenant_id, c.id, p_nota, nullif(btrim(coalesce(p_comentario, '')), ''), p_usuario, p_origem)
  on conflict (tenant_id, chamado_id) do update
     set nota = excluded.nota,
         comentario = coalesce(excluded.comentario, public.chamado_avaliacoes.comentario),
         origem = excluded.origem;

  insert into public.chamado_historico (tenant_id, chamado_id, autor_id, campo, valor_anterior, valor_novo)
  values (c.tenant_id, c.id, p_usuario, 'avaliacao', null, p_nota::text);
end $$;
revoke all on function app.gravar_avaliacao(uuid, uuid, integer, text, text) from public, anon, authenticated;

-- Pelo sistema: quem esta logado.
create or replace function public.avaliar_chamado(p_chamado uuid, p_nota integer, p_comentario text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sem sessao.' using errcode = '42501';
  end if;
  if app.tenant_corrente() is not null and not exists (
       select 1 from public.chamados where id = p_chamado and tenant_id = app.tenant_corrente()) then
    raise exception 'Chamado nao encontrado.' using errcode = 'P0002';
  end if;
  perform app.gravar_avaliacao(p_chamado, (select auth.uid()), p_nota, p_comentario, 'sistema');
end $$;
revoke all on function public.avaliar_chamado(uuid, integer, text) from public, anon;
grant execute on function public.avaliar_chamado(uuid, integer, text) to authenticated;

-- Pelo link do e-mail (sem login): a aplicacao confere a assinatura do
-- link e chama com a chave de servico.
create or replace function public.avaliar_chamado_por_link(
  p_chamado uuid, p_usuario uuid, p_nota integer, p_comentario text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.gravar_avaliacao(p_chamado, p_usuario, p_nota, p_comentario, 'email');
end $$;
revoke all on function public.avaliar_chamado_por_link(uuid, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.avaliar_chamado_por_link(uuid, uuid, integer, text) to service_role;

-- ---------------------------------------------------------------------
-- 2. Chaves de API
-- ---------------------------------------------------------------------
create table public.api_chaves (
  id             uuid not null default app.uuid_v7(),
  tenant_id      uuid not null default app.tenant_corrente()
                 references public.tenants (id) on delete cascade,
  nome           text not null check (length(trim(nome)) between 2 and 80),
  prefixo        text not null check (prefixo ~ '^bo_[A-Za-z0-9_-]{6,16}$'),
  hash           text not null check (hash ~ '^[0-9a-f]{64}$'),
  escopos        text[] not null
                 check (cardinality(escopos) > 0 and escopos <@ array[
                   'chamados:ler', 'chamados:escrever', 'ativos:ler']::text[]),
  usuario_id     uuid not null default auth.uid(),
  criado_em      timestamptz not null default now(),
  ultimo_uso_em  timestamptz,
  revogada_em    timestamptz,
  revogada_por   uuid,
  constraint pk_api_chaves primary key (id),
  constraint uq_api_chaves_hash unique (hash),
  constraint fk_api_chaves_usuario foreign key (tenant_id, usuario_id)
    references public.tenant_membros (tenant_id, usuario_id)
);
create index ix_api_chaves_tenant on public.api_chaves (tenant_id, criado_em desc);

create trigger tg_api_chaves_auditoria after insert or update on public.api_chaves
  for each row execute function app.auditar();

revoke all on public.api_chaves from anon, authenticated;
-- O hash nao volta para a tela: so o prefixo identifica a chave.
grant select (id, tenant_id, nome, prefixo, escopos, usuario_id, criado_em, ultimo_uso_em,
              revogada_em, revogada_por)
  on public.api_chaves to authenticated;
grant insert (tenant_id, nome, prefixo, hash, escopos) on public.api_chaves to authenticated;
alter table public.api_chaves enable row level security;

create policy api_chaves_ler on public.api_chaves for select to authenticated
  using (app.tem_permissao(tenant_id, 'cadastro.gerenciar'));
create policy api_chaves_incluir on public.api_chaves for insert to authenticated
  with check (app.tem_permissao(tenant_id, 'cadastro.gerenciar') and usuario_id = (select auth.uid()) and revogada_em is null);

-- Revogar: so administrador, e nao tem volta.
create or replace function public.revogar_chave_api(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid;
begin
  select tenant_id into v_tenant from public.api_chaves where id = p_id;
  if v_tenant is null or not app.tem_permissao(v_tenant, 'cadastro.gerenciar')
     or (app.tenant_corrente() is not null and app.tenant_corrente() <> v_tenant) then
    raise exception 'Chave nao encontrada.' using errcode = 'P0002';
  end if;
  update public.api_chaves set revogada_em = now(), revogada_por = auth.uid()
   where id = p_id and revogada_em is null;
end $$;
revoke all on function public.revogar_chave_api(uuid) from public, anon;
grant execute on function public.revogar_chave_api(uuid) to authenticated;

-- Identificacao da chave na chamada da API (chave de servico). So vale
-- se a chave nao foi revogada, a empresa esta ativa e quem criou a chave
-- continua administrador ativo: quem sai da empresa leva as chaves junto.
create or replace function public.identificar_chave_api(p_hash text)
returns table (chave_id uuid, tenant_id uuid, usuario_id uuid, escopos text[], fuso text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  update public.api_chaves k
     set ultimo_uso_em = now()
    from public.tenants t, public.tenant_membros m
   where k.hash = p_hash and k.revogada_em is null
     and t.id = k.tenant_id and t.ativo and t.excluido_em is null
     and m.tenant_id = k.tenant_id and m.usuario_id = k.usuario_id and m.ativo and m.admin
  returning k.id, k.tenant_id, k.usuario_id, k.escopos, t.fuso_horario;
end $$;
revoke all on function public.identificar_chave_api(text) from public, anon, authenticated;
grant execute on function public.identificar_chave_api(text) to service_role;

-- ---------------------------------------------------------------------
-- 3. Webhooks
-- ---------------------------------------------------------------------
create table public.webhooks (
  id               uuid not null default app.uuid_v7(),
  tenant_id        uuid not null default app.tenant_corrente()
                   references public.tenants (id) on delete cascade,
  nome             text not null check (length(trim(nome)) between 2 and 80),
  url              text not null check (url ~ '^https://[^\s/$.?#][^\s]*$' and char_length(url) <= 1000),
  segredo          text not null check (char_length(segredo) between 32 and 128),
  eventos          text[] not null
                   check (cardinality(eventos) > 0 and eventos <@ array[
                     'chamado.criado', 'chamado.atualizado', 'chamado.resolvido',
                     'mudanca.aprovada', 'mudanca.rejeitada']::text[]),
  ativo            boolean not null default true,
  criado_por       uuid default auth.uid(),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  ultimo_envio_em  timestamptz,
  ultimo_status    integer,
  falhas_seguidas  integer not null default 0,
  constraint pk_webhooks primary key (id),
  constraint uq_webhooks_tenant_id unique (tenant_id, id)
);
create trigger tg_webhooks_atualizado before update on public.webhooks
  for each row execute function app.tocar_atualizado_em();
create trigger tg_webhooks_auditoria after insert or update on public.webhooks
  for each row execute function app.auditar();

create table public.webhook_entregas (
  id               uuid not null default app.uuid_v7(),
  tenant_id        uuid not null,
  webhook_id       uuid not null,
  evento           text not null,
  payload          jsonb not null,
  status           text not null default 'pendente' check (status in ('pendente', 'enviado', 'erro')),
  tentativas       smallint not null default 0,
  resposta_status  integer,
  erro             text,
  criado_em        timestamptz not null default now(),
  enviado_em       timestamptz,
  constraint pk_webhook_entregas primary key (id),
  constraint fk_webhook_entregas_webhook foreign key (tenant_id, webhook_id)
    references public.webhooks (tenant_id, id) on delete cascade
);
create index ix_webhook_entregas_fila on public.webhook_entregas (status, tentativas, criado_em);
create index ix_webhook_entregas_webhook on public.webhook_entregas (webhook_id, criado_em desc);

revoke all on public.webhooks, public.webhook_entregas from anon, authenticated;
grant select, insert, delete on public.webhooks to authenticated;
grant update (nome, url, eventos, ativo, segredo) on public.webhooks to authenticated;
grant select on public.webhook_entregas to authenticated;
alter table public.webhooks enable row level security;
alter table public.webhook_entregas enable row level security;

create policy webhooks_admin on public.webhooks for all to authenticated
  using (app.tem_permissao(tenant_id, 'cadastro.gerenciar')) with check (app.tem_permissao(tenant_id, 'cadastro.gerenciar'));
create policy webhook_entregas_ler on public.webhook_entregas for select to authenticated
  using (app.tem_permissao(tenant_id, 'cadastro.gerenciar'));

do $$
declare t text;
begin
  foreach t in array array['api_chaves', 'webhooks', 'webhook_entregas'] loop
    execute format($f$create policy %1$s_empresa_da_sessao on public.%1$I
      as restrictive for all to authenticated
      using (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())
      with check (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())$f$, t);
  end loop;
  foreach t in array array['api_chaves', 'webhooks'] loop
    execute format($f$create policy %1$s_plano_incluir on public.%1$I
      as restrictive for insert to authenticated with check (app.escrita_liberada(tenant_id))$f$, t);
  end loop;
end $$;
