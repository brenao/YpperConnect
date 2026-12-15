-- =====================================================================
-- Mudancas e Problemas, versao 2 (dez/2026)
--
--   1. Problema precisa de pelo menos 1 incidente:
--      - nasce por criar_problema(dados, incidentes[]), que abre o
--        problema e liga os incidentes na mesma transacao;
--      - abrir chamado do tipo problema por outro caminho, ou trocar o
--        tipo de um chamado para problema, e recusado;
--      - o ultimo incidente de um problema aberto nao pode ser desligado.
--   2. Mudanca precisa de pelo menos 1 vinculo (incidente, problema,
--      requisicao ou demanda/projeto) para ser enviada.
--   3. Mudanca afeta varios sistemas (mudanca_sistemas). A coluna
--      sistema_id fica como o primeiro sistema, para relatorios antigos.
--   4. Demanda (projeto do backlog) ligada a mudanca (mudanca_projetos).
--   5. Anexos nos planos de implantacao, teste e retorno
--      (mudanca_anexos + bucket privado "mudancas-anexos").
--   6. Aprovacao em ordem: cada aprovador tem um nivel (ordem). So o
--      nivel mais baixo com pendencia vota; o seguinte vota depois.
--      Normal: aprovada quando todos os niveis aprovam. Emergencial:
--      basta uma aprovacao. Qualquer rejeicao rejeita.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Problema com incidente
-- ---------------------------------------------------------------------
create or replace function app.validar_problema() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.tipo = 'problema'
     and (tg_op = 'INSERT' or old.tipo is distinct from 'problema')
     and coalesce(current_setting('app.criando_problema', true), '') <> '1' then
    raise exception 'Um problema precisa de pelo menos um incidente. Use Problemas › Novo problema e escolha os incidentes.'
      using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger tg_chamados_validar_problema before insert or update of tipo on public.chamados
  for each row execute function app.validar_problema();

create or replace function app.manter_incidente_do_problema() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.problema_vinculado_id is not null
     and new.problema_vinculado_id is distinct from old.problema_vinculado_id
     and exists (select 1 from public.chamados p
                  where p.id = old.problema_vinculado_id
                    and p.excluido_em is null
                    and p.status not in ('resolvido', 'fechado', 'cancelado'))
     and not exists (select 1 from public.chamados i
                      where i.problema_vinculado_id = old.problema_vinculado_id
                        and i.id <> old.id and i.excluido_em is null) then
    raise exception 'Este é o único incidente do problema. Ligue outro incidente antes de desligar este.'
      using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger tg_chamados_manter_incidente before update of problema_vinculado_id on public.chamados
  for each row execute function app.manter_incidente_do_problema();

-- Abre o problema e liga os incidentes (mesmas regras do abrir_chamado).
create or replace function public.criar_problema(p jsonb, p_incidentes uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := (p->>'tenant_id')::uuid;
  v_novo jsonb;
  v_id uuid;
  v_validos int;
begin
  if not app.pode_tratar_problema(v_tenant)
     or (app.tenant_corrente() is not null and v_tenant <> app.tenant_corrente()) then
    raise exception 'Sem permissao para tratar problemas.' using errcode = '42501';
  end if;
  if not app.escrita_liberada(v_tenant) then
    raise exception 'A assinatura desta empresa não permite alterações.' using errcode = '42501';
  end if;
  if coalesce(array_length(p_incidentes, 1), 0) = 0 then
    raise exception 'Escolha pelo menos um incidente para o problema.' using errcode = 'P0001';
  end if;
  select count(*) into v_validos
    from public.chamados i
   where i.id = any (p_incidentes) and i.tenant_id = v_tenant
     and i.tipo = 'incidente' and i.excluido_em is null;
  if v_validos <> (select count(distinct x) from unnest(p_incidentes) x) then
    raise exception 'Escolha só incidentes desta empresa.' using errcode = 'P0001';
  end if;

  perform set_config('app.criando_problema', '1', true);
  v_novo := public.abrir_chamado(jsonb_set(p, '{tipo}', '"problema"'));
  perform set_config('app.criando_problema', '', true);
  v_id := (v_novo->>'id')::uuid;

  insert into public.chamado_historico (tenant_id, chamado_id, autor_id, campo, valor_anterior, valor_novo)
  select v_tenant, i.id, auth.uid(), 'problema_vinculado_id', i.problema_vinculado_id::text, v_id::text
    from public.chamados i where i.id = any (p_incidentes);
  update public.chamados set problema_vinculado_id = v_id
   where id = any (p_incidentes) and tenant_id = v_tenant;
  return v_novo;
end $$;
revoke all on function public.criar_problema(jsonb, uuid[]) from public, anon;
grant execute on function public.criar_problema(jsonb, uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- 3 e 4. Sistemas e demandas da mudanca
-- ---------------------------------------------------------------------
create table public.mudanca_sistemas (
  tenant_id   uuid not null,
  mudanca_id  uuid not null,
  sistema_id  uuid not null,
  criado_em   timestamptz not null default now(),
  constraint pk_mudanca_sistemas primary key (mudanca_id, sistema_id),
  constraint fk_mudanca_sistemas_mudanca foreign key (tenant_id, mudanca_id)
    references public.mudancas (tenant_id, id) on delete cascade,
  constraint fk_mudanca_sistemas_sistema foreign key (tenant_id, sistema_id)
    references public.sistemas (tenant_id, id)
);
create index ix_mudanca_sistemas_sistema on public.mudanca_sistemas (tenant_id, sistema_id);

insert into public.mudanca_sistemas (tenant_id, mudanca_id, sistema_id)
select tenant_id, id, sistema_id from public.mudancas where sistema_id is not null
on conflict do nothing;

create table public.mudanca_projetos (
  tenant_id   uuid not null,
  mudanca_id  uuid not null,
  projeto_id  uuid not null,
  criado_em   timestamptz not null default now(),
  constraint pk_mudanca_projetos primary key (mudanca_id, projeto_id),
  constraint fk_mudanca_projetos_mudanca foreign key (tenant_id, mudanca_id)
    references public.mudancas (tenant_id, id) on delete cascade,
  constraint fk_mudanca_projetos_projeto foreign key (tenant_id, projeto_id)
    references public.projetos (tenant_id, id)
);
create index ix_mudanca_projetos_projeto on public.mudanca_projetos (tenant_id, projeto_id);

-- ---------------------------------------------------------------------
-- 5. Anexos dos planos
-- ---------------------------------------------------------------------
create table public.mudanca_anexos (
  id           uuid not null default app.uuid_v7(),
  tenant_id    uuid not null,
  mudanca_id   uuid not null,
  plano        text not null check (plano in ('implantacao', 'teste', 'retorno')),
  nome         text not null check (length(trim(nome)) between 1 and 200),
  caminho      text not null check (length(caminho) <= 500),
  tamanho      bigint not null check (tamanho > 0 and tamanho <= 26214400),
  tipo_mime    text check (length(tipo_mime) <= 150),
  enviado_por  uuid not null default auth.uid(),
  criado_em    timestamptz not null default now(),
  constraint pk_mudanca_anexos primary key (id),
  constraint uq_mudanca_anexos_caminho unique (caminho),
  constraint fk_mudanca_anexos_mudanca foreign key (tenant_id, mudanca_id)
    references public.mudancas (tenant_id, id) on delete cascade
);
create index ix_mudanca_anexos on public.mudanca_anexos (tenant_id, mudanca_id, plano);

-- Bucket privado (so no Supabase; o banco de teste local nao tem storage).
do $$
begin
  if exists (select 1 from information_schema.tables
              where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('mudancas-anexos', 'mudancas-anexos', false, 26214400)
    on conflict (id) do nothing;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Seguranca das tabelas novas
-- ---------------------------------------------------------------------
revoke all on public.mudanca_sistemas, public.mudanca_projetos, public.mudanca_anexos from anon;
revoke update on public.mudanca_sistemas, public.mudanca_projetos, public.mudanca_anexos
  from authenticated;
alter table public.mudanca_sistemas enable row level security;
alter table public.mudanca_projetos enable row level security;
alter table public.mudanca_anexos   enable row level security;

-- Conteudo da mudanca so muda em rascunho ou rejeitada.
create or replace function app.mudanca_editavel(p_mudanca uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mudancas m
                  where m.id = p_mudanca and m.excluido_em is null
                    and m.status in ('rascunho', 'rejeitada'))
$$;
revoke all on function app.mudanca_editavel(uuid) from public, anon;
grant execute on function app.mudanca_editavel(uuid) to authenticated;

create policy mudanca_sistemas_ler on public.mudanca_sistemas for select to authenticated
  using (app.eh_interno(tenant_id));
create policy mudanca_sistemas_incluir on public.mudanca_sistemas for insert to authenticated
  with check (app.eh_ti(tenant_id) and app.mudanca_editavel(mudanca_id));
create policy mudanca_sistemas_excluir on public.mudanca_sistemas for delete to authenticated
  using (app.eh_ti(tenant_id) and app.mudanca_editavel(mudanca_id));

create policy mudanca_projetos_ler on public.mudanca_projetos for select to authenticated
  using (app.eh_interno(tenant_id));
create policy mudanca_projetos_incluir on public.mudanca_projetos for insert to authenticated
  with check (app.eh_ti(tenant_id));
create policy mudanca_projetos_excluir on public.mudanca_projetos for delete to authenticated
  using (app.eh_ti(tenant_id));

create policy mudanca_anexos_ler on public.mudanca_anexos for select to authenticated
  using (app.eh_interno(tenant_id));
create policy mudanca_anexos_incluir on public.mudanca_anexos for insert to authenticated
  with check (app.eh_ti(tenant_id) and enviado_por = (select auth.uid())
              and app.mudanca_editavel(mudanca_id));
create policy mudanca_anexos_excluir on public.mudanca_anexos for delete to authenticated
  using (app.eh_ti(tenant_id) and app.mudanca_editavel(mudanca_id));

do $$
declare t text;
begin
  foreach t in array array['mudanca_sistemas', 'mudanca_projetos', 'mudanca_anexos'] loop
    execute format($f$create policy %1$s_empresa_da_sessao on public.%1$I
      as restrictive for all to authenticated
      using (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())
      with check (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())$f$, t);
    execute format($f$create policy %1$s_plano_incluir on public.%1$I
      as restrictive for insert to authenticated with check (app.escrita_liberada(tenant_id))$f$, t);
    execute format($f$create policy %1$s_plano_excluir on public.%1$I
      as restrictive for delete to authenticated using (app.escrita_liberada(tenant_id))$f$, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 6. Aprovacao em ordem (nivel)
-- ---------------------------------------------------------------------
alter table public.mudanca_aprovadores
  add column ordem smallint not null default 1 check (ordem between 1 and 20);

-- Nivel que esta votando agora: o menor com aprovacao pendente.
create or replace function public.nivel_aprovacao_atual(p_mudanca uuid) returns smallint
language sql stable security definer set search_path = '' as $$
  select min(a.ordem) from public.mudanca_aprovadores a
   where a.mudanca_id = p_mudanca and a.decisao = 'pendente'
     and app.eh_interno(a.tenant_id)
$$;
revoke all on function public.nivel_aprovacao_atual(uuid) from public, anon;
grant execute on function public.nivel_aprovacao_atual(uuid) to authenticated;

-- Envio: agora exige pelo menos um vinculo.
create or replace function public.enviar_mudanca(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.mudancas := app.mudanca_para_fluxo(p_id);
  v_aprovadores int;
begin
  if v.status not in ('rascunho', 'rejeitada') then
    raise exception 'Só um rascunho ou uma mudança rejeitada pode ser enviada.' using errcode = 'P0001';
  end if;
  if coalesce(trim(v.plano_implantacao), '') = '' or coalesce(trim(v.plano_retorno), '') = '' then
    raise exception 'Preencha o plano de implantação e o plano de retorno.' using errcode = 'P0001';
  end if;
  if v.inicio_previsto is null or v.fim_previsto is null then
    raise exception 'Informe a janela: início e fim previstos.' using errcode = 'P0001';
  end if;

  if v.tipo = 'padrao' then
    if not exists (select 1 from public.mudanca_chamados where mudanca_id = v.id)
       and not exists (select 1 from public.mudanca_projetos where mudanca_id = v.id) then
      raise exception 'Ligue a mudança a pelo menos um incidente, problema ou demanda.'
        using errcode = 'P0001';
    end if;
    update public.mudancas set status = 'aprovada' where id = v.id;
    perform app.registrar_mudanca(v, 'aprovada', 'Mudança padrão: pré-aprovada.');
    return 'aprovada';
  end if;

  select count(*) into v_aprovadores from public.mudanca_aprovadores where mudanca_id = v.id;
  if v_aprovadores = 0 then
    raise exception 'Escolha pelo menos um aprovador.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.mudanca_chamados where mudanca_id = v.id)
     and not exists (select 1 from public.mudanca_projetos where mudanca_id = v.id) then
    raise exception 'Ligue a mudança a pelo menos um incidente, problema ou demanda.'
      using errcode = 'P0001';
  end if;

  update public.mudanca_aprovadores
     set decisao = 'pendente', comentario = null, decidido_em = null
   where mudanca_id = v.id;
  update public.mudancas set status = 'em_aprovacao' where id = v.id;
  perform app.registrar_mudanca(v, 'enviada');
  return 'em_aprovacao';
end $$;

-- Voto: so o nivel atual vota. Normal: aprovada quando nao sobra
-- pendencia. Emergencial: basta uma aprovacao. Rejeicao rejeita.
create or replace function public.decidir_mudanca(p_id uuid, p_aprovar boolean,
                                                  p_comentario text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.mudancas := app.mudanca_para_fluxo(p_id, false);
  v_minha smallint;
  v_nivel smallint;
  v_pendentes int;
  v_status text;
begin
  if v.status <> 'em_aprovacao' then
    raise exception 'Esta mudança não está aguardando aprovação.' using errcode = 'P0001';
  end if;
  if not p_aprovar and coalesce(trim(p_comentario), '') = '' then
    raise exception 'Explique o motivo da rejeição.' using errcode = 'P0001';
  end if;

  select ordem into v_minha from public.mudanca_aprovadores
   where mudanca_id = v.id and usuario_id = auth.uid() and decisao = 'pendente';
  if v_minha is null then
    raise exception 'Você não é aprovador pendente desta mudança.' using errcode = '42501';
  end if;
  select min(ordem) into v_nivel from public.mudanca_aprovadores
   where mudanca_id = v.id and decisao = 'pendente';
  if v_minha > v_nivel then
    raise exception 'Aguarde: a aprovação do nível % ainda não terminou.', v_nivel
      using errcode = 'P0001';
  end if;

  update public.mudanca_aprovadores
     set decisao = case when p_aprovar then 'aprovada' else 'rejeitada' end,
         comentario = nullif(trim(p_comentario), ''),
         decidido_em = now()
   where mudanca_id = v.id and usuario_id = auth.uid() and decisao = 'pendente';
  perform app.registrar_mudanca(v, case when p_aprovar then 'voto_aprovado' else 'voto_rejeitado' end,
                                p_comentario);

  select count(*) filter (where decisao = 'pendente') into v_pendentes
    from public.mudanca_aprovadores where mudanca_id = v.id;

  v_status := case
    when not p_aprovar then 'rejeitada'
    when v.tipo = 'emergencial' or v_pendentes = 0 then 'aprovada'
    else 'em_aprovacao' end;

  if v_status <> 'em_aprovacao' then
    update public.mudancas set status = v_status where id = v.id;
    perform app.registrar_mudanca(v, v_status);
  end if;
  return v_status;
end $$;
