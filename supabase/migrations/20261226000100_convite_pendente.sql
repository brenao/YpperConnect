-- Administração › Usuários: mostra quem ainda não confirmou o convite
-- (nunca entrou e não criou senha), para o administrador reenviar.
drop function if exists public.acessos_usuarios(uuid);
create function public.acessos_usuarios(p_tenant uuid)
returns table (usuario_id uuid, ultimo_acesso timestamptz, conta_criada_em timestamptz, convite_pendente boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.tem_permissao(p_tenant, 'cadastro.gerenciar') then
    raise exception 'Somente administradores veem os acessos.' using errcode = '42501';
  end if;
  return query
  select m.usuario_id, u.last_sign_in_at, u.created_at,
         (u.last_sign_in_at is null and coalesce(u.encrypted_password, '') = '')
    from public.tenant_membros m
    join auth.users u on u.id = m.usuario_id
   where m.tenant_id = p_tenant;
end $$;
revoke all on function public.acessos_usuarios(uuid) from public, anon;
grant execute on function public.acessos_usuarios(uuid) to authenticated;
