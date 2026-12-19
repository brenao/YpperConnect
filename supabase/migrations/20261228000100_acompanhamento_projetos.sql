-- =====================================================================
-- Acompanhamento semanal dos projetos: opcional por empresa
--
-- Ligado (padrao): card de Acompanhamento no projeto, alertas, cobranca
-- na Visao diretoria e lembretes por e-mail aos gerentes.
-- Desligado: tudo isso some. So o administrador altera; todo membro le.
-- =====================================================================

alter table public.tenants
  add column acompanhamento_projetos boolean not null default true;

create function public.configuracao_projetos(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('acompanhamento', t.acompanhamento_projetos)
    from public.tenants t
   where t.id = p_tenant
     and exists (select 1 from public.tenant_membros m
                  where m.tenant_id = t.id and m.usuario_id = auth.uid() and m.ativo)
$$;
revoke all on function public.configuracao_projetos(uuid) from public, anon;
grant execute on function public.configuracao_projetos(uuid) to authenticated;

create function public.definir_acompanhamento_projetos(p_tenant uuid, p_ativo boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.tem_permissao(p_tenant, 'cadastro.gerenciar') then
    raise exception 'Somente administradores alteram esta configuracao.' using errcode = '42501';
  end if;
  update public.tenants set acompanhamento_projetos = coalesce(p_ativo, true) where id = p_tenant;
end $$;
revoke all on function public.definir_acompanhamento_projetos(uuid, boolean) from public, anon;
grant execute on function public.definir_acompanhamento_projetos(uuid, boolean) to authenticated;
