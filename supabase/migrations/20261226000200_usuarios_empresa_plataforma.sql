-- Painel da plataforma: usuários de uma empresa, com último acesso e
-- convite pendente (nunca entrou nem criou senha). Só operador da plataforma.
create function public.usuarios_empresa_plataforma(p_tenant uuid)
returns table (usuario_id uuid, nome text, email text, admin boolean, ativo boolean,
               ultimo_acesso timestamptz, convite_pendente boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.exigir_admin_plataforma();
  return query
    select m.usuario_id, p.nome, coalesce(p.email, u.email::text), m.admin, m.ativo,
           u.last_sign_in_at,
           (u.last_sign_in_at is null and coalesce(u.encrypted_password, '') = '')
      from public.tenant_membros m
      join auth.users u on u.id = m.usuario_id
      left join public.usuarios p on p.id = m.usuario_id
     where m.tenant_id = p_tenant
     order by m.ativo desc, p.nome;
end $$;
revoke all on function public.usuarios_empresa_plataforma(uuid) from public, anon;
grant execute on function public.usuarios_empresa_plataforma(uuid) to authenticated;
