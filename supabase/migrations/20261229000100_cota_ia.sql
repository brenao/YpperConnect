-- =====================================================================
-- IA: cota mensal por empresa e registro de uso
--
-- Cada chamada paga à IA (assistente, instrutor, triagem, catálogo,
-- base de conhecimento) grava uma linha. Respostas prontas da barreira
-- não chamam a IA e não contam. O operador da plataforma define a cota
-- de cada empresa (padrão 300 por mês); o mês é o de São Paulo.
-- =====================================================================

alter table public.tenants
  add column ia_cota_mensal integer not null default 300 check (ia_cota_mensal >= 0);

create table public.ia_uso (
  id             uuid not null default app.uuid_v7(),
  tenant_id      uuid not null references public.tenants (id) on delete cascade,
  usuario_id     uuid references auth.users (id) on delete set null,
  recurso        text not null check (recurso in ('assistente', 'instrutor', 'triagem', 'catalogo', 'conhecimento', 'outro')),
  tokens_entrada integer not null default 0,
  tokens_saida   integer not null default 0,
  criado_em      timestamptz not null default now(),
  constraint pk_ia_uso primary key (id)
);
create index ix_ia_uso_tenant_mes on public.ia_uso (tenant_id, criado_em);
alter table public.ia_uso enable row level security;
-- Sem política: leitura e escrita só pelas funções abaixo.

create function app.inicio_mes_sp() returns timestamptz
language sql stable set search_path = '' as $$
  select (date_trunc('month', now() at time zone 'America/Sao_Paulo')) at time zone 'America/Sao_Paulo'
$$;

create function app.membro_ativo(p_tenant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenant_membros m
                  where m.tenant_id = p_tenant and m.usuario_id = auth.uid() and m.ativo)
$$;

-- Situação da cota: membros da empresa e operadores da plataforma.
create function public.situacao_ia(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_cota integer;
  v_usadas integer;
begin
  if not (app.membro_ativo(p_tenant) or app.eh_admin_plataforma()) then
    raise exception 'Sem acesso a esta empresa.' using errcode = '42501';
  end if;
  select t.ia_cota_mensal into v_cota from public.tenants t where t.id = p_tenant;
  select count(*)::int into v_usadas from public.ia_uso u
   where u.tenant_id = p_tenant and u.criado_em >= app.inicio_mes_sp();
  return jsonb_build_object(
    'cota', v_cota,
    'usadas', v_usadas,
    'restam', greatest(v_cota - v_usadas, 0),
    'renova_em', ((date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date));
end $$;
revoke all on function public.situacao_ia(uuid) from public, anon;
grant execute on function public.situacao_ia(uuid) to authenticated;

-- Registra uma chamada já feita. A cota é conferida antes, no servidor.
create function public.registrar_uso_ia(p_tenant uuid, p_recurso text, p_entrada integer, p_saida integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.membro_ativo(p_tenant) then
    raise exception 'Sem acesso a esta empresa.' using errcode = '42501';
  end if;
  insert into public.ia_uso (tenant_id, usuario_id, recurso, tokens_entrada, tokens_saida)
  values (p_tenant, auth.uid(), p_recurso, greatest(coalesce(p_entrada, 0), 0), greatest(coalesce(p_saida, 0), 0));
end $$;
revoke all on function public.registrar_uso_ia(uuid, text, integer, integer) from public, anon;
grant execute on function public.registrar_uso_ia(uuid, text, integer, integer) to authenticated;

create function public.definir_cota_ia(p_tenant uuid, p_cota integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.exigir_admin_plataforma();
  if p_cota is null or p_cota < 0 or p_cota > 100000 then
    raise exception 'Cota inválida.' using errcode = '22023';
  end if;
  update public.tenants set ia_cota_mensal = p_cota where id = p_tenant;
end $$;
revoke all on function public.definir_cota_ia(uuid, integer) from public, anon;
grant execute on function public.definir_cota_ia(uuid, integer) to authenticated;
