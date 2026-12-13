-- =====================================================================
-- Painel da plataforma: ultimo acesso de cada empresa (dez/2026)
--   ultimo_acesso       = entrada mais recente entre os membros ativos
--   usuarios_acessaram  = quantos membros ativos ja entraram alguma vez
-- =====================================================================
drop function public.listar_empresas();

create function public.listar_empresas()
returns table (id uuid, nome text, slug text, cnpj text, criado_em timestamptz,
               usuarios bigint, chamados bigint,
               ultimo_acesso timestamptz, usuarios_acessaram bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.exigir_admin_plataforma();
  return query
    select t.id, t.nome, t.slug, t.cnpj, t.criado_em,
           (select count(*) from public.tenant_membros m where m.tenant_id = t.id and m.ativo),
           (select count(*) from public.chamados c where c.tenant_id = t.id and c.excluido_em is null),
           (select max(u.last_sign_in_at) from public.tenant_membros m
              join auth.users u on u.id = m.usuario_id
             where m.tenant_id = t.id and m.ativo),
           (select count(*) from public.tenant_membros m
              join auth.users u on u.id = m.usuario_id
             where m.tenant_id = t.id and m.ativo and u.last_sign_in_at is not null)
      from public.tenants t
     where t.excluido_em is null
     order by t.nome;
end $$;

revoke all on function public.listar_empresas() from public, anon;
grant execute on function public.listar_empresas() to authenticated;
