-- =====================================================================
-- Melhorias da versao Rosset no modulo de Projetos (dez/2026)
--
--   1. Termino fixado: a data digitada manda e o esforco se ajusta.
--   2. Quando a tarefa mudou pela ultima vez (indicador "sem noticia").
--   3. Backlog, Em andamento, Paralisados e Matriz em telas proprias.
--   4. Ver projetos da area virou permissao (projetos.area).
--   5. Ausencia propria e calendario viram permissoes de perfil.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1 e 2. Tarefas
-- ---------------------------------------------------------------------
alter table public.projeto_tarefas
  add column fim_fixado boolean not null default false,
  add column atualizado_em timestamptz;

comment on column public.projeto_tarefas.fim_fixado is
  'A data de termino foi digitada, nao calculada. O esforco passa a ser derivado do intervalo e da capacidade de quem executa.';

-- Retroage para a criacao do projeto, e nao para agora: dar now() a
-- todas zeraria o relogio da carteira inteira de uma vez.
update public.projeto_tarefas t
   set atualizado_em = coalesce(t.concluido_em, p.criado_em)
  from public.projetos p
 where p.id = t.projeto_id;

alter table public.projeto_tarefas alter column atualizado_em set default now();

create index ix_tarefas_projeto_atualizado
  on public.projeto_tarefas (tenant_id, projeto_id, atualizado_em desc);

-- Mudanca de conteudo marca a tarefa como mexida.
create trigger tg_projeto_tarefas_atualizado
  before update of nome, atividade, inicio, fim, progresso, quadro, duracao, ativo
  on public.projeto_tarefas
  for each row execute function app.tocar_atualizado_em();

-- ---------------------------------------------------------------------
-- 3. Telas de projetos: quem ve /projetos ou /backlog ve as quatro
-- ---------------------------------------------------------------------
insert into public.perfil_modulos (tenant_id, perfil_id, modulo_key)
select distinct pm.tenant_id, pm.perfil_id, v.chave
  from public.perfil_modulos pm
 cross join (values ('/backlog'), ('/paralisados'), ('/matriz')) as v(chave)
 where pm.modulo_key in ('/projetos', '/backlog')
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 4 e 5. Permissoes novas, para quem ja tinha o equivalente
-- ---------------------------------------------------------------------
-- Ver a area: diretoria, gestor de portfolio e perfis de administrador.
insert into public.perfil_features (tenant_id, perfil_id, feature_key)
select distinct pf.tenant_id, pf.perfil_id, 'projetos.area'
  from public.perfil_features pf
 where pf.feature_key in ('projetos.visao_diretoria', 'projetos.portfolio')
on conflict do nothing;
insert into public.perfil_features (tenant_id, perfil_id, feature_key)
select p.tenant_id, p.id, 'projetos.area'
  from public.perfis_acesso p
 where p.cargo in ('administrador', 'diretoria')
on conflict do nothing;

-- Quem administra recursos ganha ausencia propria e calendario.
insert into public.perfil_features (tenant_id, perfil_id, feature_key)
select distinct pf.tenant_id, pf.perfil_id, k.chave
  from public.perfil_features pf
 cross join (values ('recurso.ausencia_propria'), ('calendario.editar')) as k(chave)
 where pf.feature_key = 'recurso.editar'
on conflict do nothing;

-- Gerente de projetos de negocio marca as proprias ausencias.
insert into public.perfil_features (tenant_id, perfil_id, feature_key)
select p.tenant_id, p.id, 'recurso.ausencia_propria'
  from public.perfis_acesso p
 where p.sistema and p.nome = 'Gerente de Projetos'
on conflict do nothing;

-- ---------------------------------------------------------------------
-- RLS: a permissao vale tambem no banco
-- ---------------------------------------------------------------------
create or replace function app.tem_feature(p_tenant uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tenant_membros m
      join public.tenants t on t.id = m.tenant_id and t.ativo
     where m.tenant_id = p_tenant and m.usuario_id = auth.uid() and m.ativo
       and (m.admin or exists (select 1 from public.perfil_features pf
                                join public.perfis_acesso p on p.id = pf.perfil_id and p.ativo
                               where pf.perfil_id = m.perfil_id
                                 and pf.feature_key = p_feature)))
$$;
grant execute on function app.tem_feature(uuid, text) to authenticated;

-- Calendario: administrador ou quem tem calendario.editar.
do $$
declare t text;
begin
  foreach t in array array['localidades', 'expediente', 'feriados'] loop
    execute format('drop policy if exists %1$s_incluir on public.%1$I', t);
    execute format('drop policy if exists %1$s_alterar on public.%1$I', t);
    execute format($f$create policy %1$s_incluir on public.%1$I for insert to authenticated
      with check (app.tem_permissao(tenant_id, 'cadastro.gerenciar')
                  or app.tem_feature(tenant_id, 'calendario.editar'))$f$, t);
    execute format($f$create policy %1$s_alterar on public.%1$I for update to authenticated
      using (app.tem_permissao(tenant_id, 'cadastro.gerenciar')
             or app.tem_feature(tenant_id, 'calendario.editar'))
      with check (app.tem_permissao(tenant_id, 'cadastro.gerenciar')
                  or app.tem_feature(tenant_id, 'calendario.editar'))$f$, t);
  end loop;
end $$;

drop policy if exists expediente_excluir on public.expediente;
create policy expediente_excluir on public.expediente for delete to authenticated
  using (app.tem_permissao(tenant_id, 'cadastro.gerenciar')
         or app.tem_feature(tenant_id, 'calendario.editar'));

-- Ausencias: quem gere recursos, ou a propria pessoa com a permissao.
create or replace function app.ausencia_permitida(p_tenant uuid, p_recurso uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.pode_gerir_recursos(p_tenant)
      or (app.tem_feature(p_tenant, 'recurso.ausencia_propria')
          and exists (select 1 from public.recursos r
                       where r.id = p_recurso and r.tenant_id = p_tenant
                         and r.usuario_id = auth.uid()))
$$;
grant execute on function app.ausencia_permitida(uuid, uuid) to authenticated;

drop policy if exists ausencias_incluir on public.recurso_ausencias;
drop policy if exists ausencias_alterar on public.recurso_ausencias;
create policy ausencias_incluir on public.recurso_ausencias for insert to authenticated
  with check (app.ausencia_permitida(tenant_id, recurso_id));
create policy ausencias_alterar on public.recurso_ausencias for update to authenticated
  using (app.ausencia_permitida(tenant_id, recurso_id))
  with check (app.ausencia_permitida(tenant_id, recurso_id));

-- ---------------------------------------------------------------------
-- Empresas novas: perfis padrao com as telas e permissoes novas
-- ---------------------------------------------------------------------
create or replace function app.criar_perfis_padrao(p_tenant uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_perfil uuid;
begin
  for r in
    select * from (values
      ('Administrador de TI', 'administrador', 'ti',
       'Acesso total ao sistema, incluindo cadastros administrativos e perfis de acesso.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz','/recursos',
             '/diretoria','/governanca','/mudancas','/administracao','/permissoes'],
       array['chamado.criar','chamado.editar','chamado.problema','conhecimento.editar',
             'catalogo.editar','projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar',
             'admin.usuarios','admin.sistemas','admin.permissoes','projetos.coach','projetos.area']),
      ('Analista de TI', 'analista', 'ti',
       'Atende chamados, gerencia problemas, projetos e a base de conhecimento.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz','/recursos',
             '/governanca','/mudancas'],
       array['chamado.criar','chamado.editar','chamado.problema','conhecimento.editar',
             'projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar','projetos.coach']),
      ('Gerente de Projetos de TI', 'gerente_projetos', 'ti',
       'Conduz os projetos de TI: cronograma, recursos e acompanhamento dos chamados.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz','/recursos',
             '/governanca','/mudancas'],
       array['chamado.criar','chamado.editar','projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar',
             'projetos.portfolio','projetos.area','projetos.coach']),
      ('Gerente de Projetos', 'gerente_projetos', 'negocio',
       'Cria e gerencia os projetos da própria área e abre chamados.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz'],
       array['chamado.criar','projeto.criar','projeto.editar','projetos.coach',
             'recurso.ausencia_propria']),
      ('Gestor / Diretoria', 'diretoria', null,
       'Visualiza indicadores executivos de projetos e atendimento.',
       array['/','/chamados','/conhecimento','/projetos','/backlog','/paralisados','/matriz','/recursos','/diretoria','/governanca','/mudancas'],
       array['chamado.criar','projetos.coach','projetos.area']),
      ('Usuário final', 'analista', 'negocio',
       'Abre chamados pelo catálogo e consulta a base de conhecimento. Não cria problemas.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente'],
       array['chamado.criar','projetos.coach'])
    ) as v(nome, cargo, area, descricao, modulos, features)
  loop
    insert into public.perfis_acesso (tenant_id, nome, descricao, sistema, cargo, area)
    values (p_tenant, r.nome, r.descricao, true, r.cargo, r.area)
    on conflict (tenant_id, nome) do nothing
    returning id into v_perfil;

    if v_perfil is null then
      -- Ja existia: so marca cargo e area (as permissoes sao da empresa).
      update public.perfis_acesso
         set cargo = r.cargo, area = r.area
       where tenant_id = p_tenant and nome = r.nome and sistema and cargo is null;
      continue;
    end if;

    insert into public.perfil_modulos (tenant_id, perfil_id, modulo_key)
    select p_tenant, v_perfil, m from unnest(r.modulos) as m;

    insert into public.perfil_features (tenant_id, perfil_id, feature_key)
    select p_tenant, v_perfil, f from unnest(r.features) as f;
  end loop;
end $$;
revoke all on function app.criar_perfis_padrao(uuid) from public, anon, authenticated;
