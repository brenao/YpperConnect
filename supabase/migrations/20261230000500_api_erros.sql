-- =====================================================================
-- API, webhooks e códigos de erro (Sprint 12)
--   1. Falhas de tela gravadas para busca pelo código (BO-XXXX-XXXX) na
--      plataforma; guardadas por 90 dias.
--   2. Webhook "chamado.fechado", inclusive no fechamento automático
--      (o banco enfileira; a rotina diária envia).
--   3. API: escopos novos projetos:ler e mudancas:ler.
-- =====================================================================

-- 1. Falhas de tela -----------------------------------------------------
create table public.erros_tela (
  id         uuid not null default app.uuid_v7(),
  codigo     text not null check (codigo ~ '^BO-[0-9A-F]{4}-[0-9A-F]{4}$'),
  mensagem   text not null check (char_length(mensagem) <= 500),
  pilha      text check (char_length(pilha) <= 4000),
  endereco   text not null check (char_length(endereco) <= 500),
  usuario_id uuid,
  tenant_id  uuid,
  criado_em  timestamptz not null default now(),
  constraint pk_erros_tela primary key (id)
);
create index ix_erros_tela_codigo on public.erros_tela (codigo);
create index ix_erros_tela_criado on public.erros_tela (criado_em desc);
alter table public.erros_tela enable row level security;
create policy erros_tela_operador on public.erros_tela for select to authenticated
  using (app.eh_admin_plataforma());
grant select on public.erros_tela to authenticated;

create or replace function public.limpar_erros_tela() returns integer
language sql security definer set search_path = '' as $$
  with x as (delete from public.erros_tela where criado_em < now() - interval '90 days' returning 1)
  select count(*)::int from x
$$;
revoke all on function public.limpar_erros_tela() from public, anon, authenticated;

-- 2. chamado.fechado ----------------------------------------------------
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.webhooks'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) ilike '%chamado.resolvido%';
  if c is not null then execute format('alter table public.webhooks drop constraint %I', c); end if;
end $$;
alter table public.webhooks add constraint ck_webhooks_eventos
  check (cardinality(eventos) > 0 and eventos <@ array[
    'chamado.criado', 'chamado.atualizado', 'chamado.resolvido', 'chamado.fechado',
    'mudanca.aprovada', 'mudanca.rejeitada']::text[]);

create table public.webhook_pendentes (
  id         uuid not null default app.uuid_v7(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  evento     text not null,
  chamado_id uuid not null,
  criado_em  timestamptz not null default now(),
  enviado_em timestamptz,
  constraint pk_webhook_pendentes primary key (id)
);
create index ix_webhook_pendentes_abertos on public.webhook_pendentes (criado_em) where enviado_em is null;
alter table public.webhook_pendentes enable row level security;

create or replace function public.fechar_chamados_resolvidos()
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  c record;
  v_total integer := 0;
begin
  for c in
    select ch.id, ch.tenant_id, ch.resolvido_em, app.fuso_empresa(ch.tenant_id) as tz
      from public.chamados ch
      join public.tenants t on t.id = ch.tenant_id and t.ativo
     where ch.status = 'resolvido' and ch.excluido_em is null and ch.resolvido_em is not null
  loop
    if app.dias_uteis_entre(c.tenant_id,
                            (c.resolvido_em at time zone c.tz)::date,
                            (now() at time zone c.tz)::date) >= 3 then
      update public.chamados set status = 'fechado', fechado_em = now() where id = c.id;
      insert into public.chamado_historico
        (tenant_id, chamado_id, autor_id, campo, valor_anterior, valor_novo)
      values (c.tenant_id, c.id, null, 'status', 'resolvido', 'fechado'),
             (c.tenant_id, c.id, null, 'fechamento_automatico', null,
              'Fechado automaticamente: 3 dias úteis sem confirmação do solicitante');
      -- Webhook só para quem assina o evento (a rotina envia).
      if exists (select 1 from public.webhooks w
                  where w.tenant_id = c.tenant_id and w.ativo and 'chamado.fechado' = any (w.eventos)) then
        insert into public.webhook_pendentes (tenant_id, evento, chamado_id)
        values (c.tenant_id, 'chamado.fechado', c.id);
      end if;
      v_total := v_total + 1;
    end if;
  end loop;
  return v_total;
end $$;
revoke all on function public.fechar_chamados_resolvidos() from public, anon, authenticated;

-- 3. Escopos da API -------------------------------------------------------
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.api_chaves'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) ilike '%ativos:ler%';
  if c is not null then execute format('alter table public.api_chaves drop constraint %I', c); end if;
end $$;
alter table public.api_chaves add constraint ck_api_chaves_escopos
  check (cardinality(escopos) > 0 and escopos <@ array[
    'chamados:ler', 'chamados:escrever', 'ativos:ler', 'projetos:ler', 'mudancas:ler']::text[]);
