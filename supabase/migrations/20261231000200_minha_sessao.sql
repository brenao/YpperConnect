-- =====================================================================
-- Sessão em uma ida ao banco
--
-- A cada chamada ao servidor, o app perguntava em duas rodadas: nome,
-- empresas e operador; depois perfil, plano e 2FA da empresa escolhida.
-- Esta função junta tudo numa consulta só, reaproveitando as mesmas
-- funções de antes (mesmas regras, mesmo resultado).
-- =====================================================================

create or replace function public.minha_sessao(p_slug text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_tenants jsonb;
  v_id uuid;
begin
  if v_uid is null then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'slug', t.slug, 'nome', t.nome, 'tipo', t.tipo)
                            order by t.n), '[]'::jsonb)
    into v_tenants
    from public.meus_tenants() with ordinality as t(id, slug, nome, tipo, n);

  select coalesce(
           (select (e ->> 'id')::uuid from jsonb_array_elements(v_tenants) e where e ->> 'slug' = p_slug limit 1),
           (v_tenants -> 0 ->> 'id')::uuid)
    into v_id;

  return jsonb_build_object(
    'nome', (select u.nome from public.usuarios u where u.id = v_uid),
    'email', (select u.email from public.usuarios u where u.id = v_uid),
    'tenants', v_tenants,
    'tenant_id', v_id,
    'admin_plataforma', public.sou_admin_plataforma(),
    'acesso', case when v_id is null then null else public.meu_acesso(v_id) end,
    'plano', case when v_id is null then null else public.situacao_assinatura(v_id) end,
    'exige_2fa', case when v_id is null then false else public.empresa_exige_2fa(v_id) end);
end $$;
revoke all on function public.minha_sessao(text) from public, anon;
grant execute on function public.minha_sessao(text) to authenticated;
