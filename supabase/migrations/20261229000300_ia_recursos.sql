-- IA: novos recursos medidos na cota (Sprint 10) e eventos de IA.
alter table public.ia_uso drop constraint if exists ia_uso_recurso_check;
alter table public.ia_uso add constraint ia_uso_recurso_check check (recurso in (
  'assistente', 'instrutor', 'triagem', 'catalogo', 'conhecimento',
  'atendimento', 'problemas', 'projetos', 'diretoria', 'outro'));

-- Métricas de IA da empresa no mês corrente (São Paulo) e nos últimos
-- 30 dias de deflexão. Administradores da empresa e operadores.
create function public.metricas_ia(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_desde timestamptz := app.inicio_mes_sp();
  v_30 timestamptz := now() - interval '30 days';
begin
  if not (app.tem_permissao(p_tenant, 'cadastro.gerenciar') or app.eh_admin_plataforma()) then
    raise exception 'Somente administradores.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'usos', (select count(*) from public.ia_uso u
              where u.tenant_id = p_tenant and u.criado_em >= v_desde),
    'tokens_entrada', (select coalesce(sum(u.tokens_entrada), 0) from public.ia_uso u
                        where u.tenant_id = p_tenant and u.criado_em >= v_desde),
    'tokens_saida', (select coalesce(sum(u.tokens_saida), 0) from public.ia_uso u
                      where u.tenant_id = p_tenant and u.criado_em >= v_desde),
    'por_recurso', coalesce((select jsonb_object_agg(r.recurso, r.total) from (
                      select u.recurso, count(*) as total from public.ia_uso u
                       where u.tenant_id = p_tenant and u.criado_em >= v_desde
                       group by u.recurso) r), '{}'::jsonb),
    'evitados_30d', (select count(*) from public.chamados_deflexao d
                      where d.tenant_id = p_tenant and d.criado_em >= v_30),
    'abertos_30d', (select count(*) from public.chamados c
                     where c.tenant_id = p_tenant and c.criado_em >= v_30));
end $$;
revoke all on function public.metricas_ia(uuid) from public, anon;
grant execute on function public.metricas_ia(uuid) to authenticated;
