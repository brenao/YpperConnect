-- =====================================================================
-- Cores dos cards por empresa
--
-- Os cards do quadro (kanban) do projeto: padrao, em atraso e concluido.
-- Nulo = cores padrao do BeagleOne. So o administrador altera; todo
-- membro le (o quadro de todos usa as cores da empresa).
-- =====================================================================

alter table public.tenants add column cores_cards jsonb
  check (cores_cards is null or (
    jsonb_typeof(cores_cards) = 'object'
    and (cores_cards->>'padrao') ~ '^#[0-9a-fA-F]{6}$'
    and (cores_cards->>'atraso') ~ '^#[0-9a-fA-F]{6}$'
    and (cores_cards->>'concluido') ~ '^#[0-9a-fA-F]{6}$'));

create or replace function public.cores_cards(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select t.cores_cards from public.tenants t
   where t.id = p_tenant
     and exists (select 1 from public.tenant_membros m
                  where m.tenant_id = t.id and m.usuario_id = auth.uid() and m.ativo)
$$;
revoke all on function public.cores_cards(uuid) from public, anon;
grant execute on function public.cores_cards(uuid) to authenticated;

-- p_cores nulo volta ao padrao.
create or replace function public.definir_cores_cards(p_tenant uuid, p_cores jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.tem_permissao(p_tenant, 'cadastro.gerenciar') then
    raise exception 'Sem permissao.' using errcode = '42501';
  end if;
  update public.tenants
     set cores_cards = case when p_cores is null then null
                            else jsonb_build_object('padrao', lower(p_cores->>'padrao'),
                                                    'atraso', lower(p_cores->>'atraso'),
                                                    'concluido', lower(p_cores->>'concluido')) end
   where id = p_tenant;
end $$;
revoke all on function public.definir_cores_cards(uuid, jsonb) from public, anon;
grant execute on function public.definir_cores_cards(uuid, jsonb) to authenticated;
