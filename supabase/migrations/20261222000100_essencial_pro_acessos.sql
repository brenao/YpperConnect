-- =====================================================================
-- Essencial x Pro e ultimo acesso dos usuarios (dez/2026)
--
--   - empresa_pro(tenant): a assinatura vigente e de um plano Pro. Usada
--     pelo servidor na API publica e nos webhooks (recursos do Pro). As
--     telas Pro sao barradas pela guarda de rotas do app;
--   - acessos_usuarios(tenant): para o administrador ver quem ja entrou
--     no sistema (auth.users.last_sign_in_at) e quem nunca acessou.
-- =====================================================================

create or replace function app.empresa_pro(p_tenant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.assinaturas a
      join public.planos p on p.codigo = a.plano_codigo
     where a.tenant_id = p_tenant and a.status <> 'cancelada' and p.nivel = 'pro')
$$;
revoke all on function app.empresa_pro(uuid) from public, anon, authenticated;

create or replace function public.empresa_pro(p_tenant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.empresa_pro(p_tenant)
$$;
revoke all on function public.empresa_pro(uuid) from public, anon, authenticated;
grant execute on function public.empresa_pro(uuid) to service_role;

-- Ultimo acesso de cada membro da empresa. So o administrador da empresa.
create or replace function public.acessos_usuarios(p_tenant uuid)
returns table (usuario_id uuid, ultimo_acesso timestamptz, conta_criada_em timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.tem_permissao(p_tenant, 'cadastro.gerenciar') then
    raise exception 'Somente administradores veem os acessos.' using errcode = '42501';
  end if;
  return query
  select m.usuario_id, u.last_sign_in_at, u.created_at
    from public.tenant_membros m
    join auth.users u on u.id = m.usuario_id
   where m.tenant_id = p_tenant;
end $$;
revoke all on function public.acessos_usuarios(uuid) from public, anon;
grant execute on function public.acessos_usuarios(uuid) to authenticated;
