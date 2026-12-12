-- =====================================================================
-- Sprint 6: relatorios de atendimento (ITIL) e valor agregado (EVM)
--
--   - relatorio_atendimento: MTTR, MTTA, cumprimento de SLA, resolucao
--     no primeiro contato, reaberturas, backlog por idade e satisfacao,
--     no total, por prioridade, por equipe e por analista;
--   - custo realizado do projeto: com ele e o CAPEX (orcamento), o
--     projeto ganha CPI. O SPI sai do progresso real contra o esperado
--     pela baseline, que ja existiam.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Custo realizado do projeto (informado pelo gerente)
-- ---------------------------------------------------------------------
alter table public.projetos
  add column custo_realizado     numeric(14,2) check (custo_realizado is null or custo_realizado >= 0),
  add column custo_realizado_em  date;

-- ---------------------------------------------------------------------
-- 2. Relatorio de atendimento
--
-- Periodo: chamados resolvidos nos ultimos p_dias (o que mede eficiencia
-- e o que foi entregue). Backlog e idade: o que esta aberto agora.
-- Problemas ficam de fora: tem ciclo proprio e prazo de outra natureza.
--
-- Primeiro contato (FCR): resolvido sem reabertura, sem troca de equipe
-- e com no maximo um responsavel ao longo da vida do chamado.
-- Tempos em horas corridas (a aderencia ao SLA ja considera o calendario).
-- ---------------------------------------------------------------------
create or replace function public.relatorio_atendimento(p_tenant uuid, p_dias integer)
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_desde timestamptz := now() - make_interval(days => greatest(1, least(p_dias, 730)));
  v jsonb;
begin
  if not app.eh_interno(p_tenant) then
    raise exception 'Sem permissao para ver relatorios.' using errcode = '42501';
  end if;

  with c as (
    select ch.*, e.nome as equipe_nome, u.nome as responsavel_nome
      from public.chamados ch
      left join public.equipes e on e.id = ch.equipe_id
      left join public.usuarios u on u.id = ch.responsavel_id
     where ch.tenant_id = p_tenant and ch.excluido_em is null and ch.tipo <> 'problema'
  ), hist as (
    select h.chamado_id,
           bool_or(h.campo = 'reabertura') as reaberto,
           bool_or(h.campo = 'equipeId') as trocou_equipe,
           count(distinct h.valor_novo) filter (where h.campo in ('responsavelId', 'responsavel_id')
                                                  and h.valor_novo is not null) as responsaveis
      from public.chamado_historico h
     where h.tenant_id = p_tenant
     group by h.chamado_id
  ), r as (
    -- Resolvidos no periodo.
    select c.*,
           extract(epoch from (c.resolvido_em - c.criado_em)) / 3600 as horas_resolucao,
           (c.resolvido_em <= c.prazo_sla) as no_prazo,
           coalesce(h.reaberto, false) as reaberto,
           (not coalesce(h.reaberto, false) and not coalesce(h.trocou_equipe, false)
            and coalesce(h.responsaveis, 0) <= 1) as primeiro_contato,
           a.nota
      from c
      left join hist h on h.chamado_id = c.id
      left join public.chamado_avaliacoes a on a.tenant_id = c.tenant_id and a.chamado_id = c.id
     where c.resolvido_em >= v_desde
  ), abertos as (
    select c.*, extract(epoch from (now() - c.criado_em)) / 86400 as idade_dias
      from c where c.status in ('novo', 'triagem', 'em_andamento', 'aguardando')
  ), criados as (
    select c.*, extract(epoch from (c.respondido_em - c.criado_em)) / 3600 as horas_resposta
      from c where c.criado_em >= v_desde
  )
  select jsonb_build_object(
    'dias', p_dias,
    'resumo', jsonb_build_object(
      'abertos', (select count(*) from abertos),
      'vencidos', (select count(*) from abertos where prazo_sla < now()),
      'criados', (select count(*) from criados),
      'resolvidos', (select count(*) from r),
      'mttrHoras', (select round(avg(horas_resolucao)::numeric, 1) from r),
      'mttaHoras', (select round(avg(horas_resposta)::numeric, 1) from criados where respondido_em is not null),
      'slaPct', (select round(100.0 * count(*) filter (where no_prazo) / nullif(count(*), 0)) from r),
      'fcrPct', (select round(100.0 * count(*) filter (where primeiro_contato) / nullif(count(*), 0)) from r),
      'reabertosPct', (select round(100.0 * count(*) filter (where reaberto) / nullif(count(*), 0)) from r),
      'avaliacoes', (select count(nota) from r),
      'csatPct', (select round(100.0 * count(*) filter (where nota >= 4) / nullif(count(nota), 0)) from r)
    ),
    'idade', (
      select jsonb_agg(jsonb_build_object('faixa', f.faixa, 'total', coalesce(x.total, 0)) order by f.ordem)
        from (values (1, '0 a 2 dias'), (2, '3 a 7 dias'), (3, '8 a 30 dias'), (4, 'mais de 30 dias'))
             as f(ordem, faixa)
        left join (
          select case when idade_dias < 3 then 1 when idade_dias < 8 then 2
                      when idade_dias <= 30 then 3 else 4 end as ordem,
                 count(*) as total
            from abertos group by 1) x on x.ordem = f.ordem
    ),
    'porPrioridade', coalesce((
      select jsonb_agg(linha order by linha->>'prioridade') from (
        select jsonb_build_object(
                 'prioridade', p.prioridade,
                 'resolvidos', count(r.id),
                 'abertos', (select count(*) from abertos a where a.prioridade = p.prioridade),
                 'mttrHoras', round(avg(r.horas_resolucao)::numeric, 1),
                 'slaPct', round(100.0 * count(r.id) filter (where r.no_prazo) / nullif(count(r.id), 0))
               ) as linha
          from (values ('P1'), ('P2'), ('P3'), ('P4')) as p(prioridade)
          left join r on r.prioridade = p.prioridade
         group by p.prioridade) t
    ), '[]'::jsonb),
    'porEquipe', coalesce((
      select jsonb_agg(linha order by (linha->>'resolvidos')::int desc) from (
        select jsonb_build_object(
                 'nome', coalesce(equipe_nome, 'Sem equipe'),
                 'resolvidos', count(*),
                 'mttrHoras', round(avg(horas_resolucao)::numeric, 1),
                 'slaPct', round(100.0 * count(*) filter (where no_prazo) / nullif(count(*), 0)),
                 'fcrPct', round(100.0 * count(*) filter (where primeiro_contato) / nullif(count(*), 0)),
                 'avaliacoes', count(nota),
                 'csatPct', round(100.0 * count(*) filter (where nota >= 4) / nullif(count(nota), 0))
               ) as linha
          from r group by equipe_nome) t
    ), '[]'::jsonb),
    'porAnalista', coalesce((
      select jsonb_agg(linha order by (linha->>'resolvidos')::int desc) from (
        select jsonb_build_object(
                 'nome', coalesce(responsavel_nome, 'Sem responsável'),
                 'resolvidos', count(*),
                 'mttrHoras', round(avg(horas_resolucao)::numeric, 1),
                 'slaPct', round(100.0 * count(*) filter (where no_prazo) / nullif(count(*), 0)),
                 'fcrPct', round(100.0 * count(*) filter (where primeiro_contato) / nullif(count(*), 0)),
                 'avaliacoes', count(nota),
                 'csatPct', round(100.0 * count(*) filter (where nota >= 4) / nullif(count(nota), 0))
               ) as linha
          from r group by responsavel_nome) t
    ), '[]'::jsonb)
  ) into v;
  return v;
end $$;
revoke all on function public.relatorio_atendimento(uuid, integer) from public, anon;
grant execute on function public.relatorio_atendimento(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Menu: quem ve Governanca passa a ver Relatorios
-- ---------------------------------------------------------------------
insert into public.perfil_modulos (tenant_id, perfil_id, modulo_key)
select pm.tenant_id, pm.perfil_id, '/relatorios'
  from public.perfil_modulos pm
 where pm.modulo_key = '/governanca'
on conflict do nothing;

-- Empresas novas: perfis padrao com /relatorios ao lado de /governanca.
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
             '/diretoria','/governanca','/relatorios','/mudancas','/problemas','/ativos','/administracao','/permissoes'],
       array['chamado.criar','chamado.editar','chamado.problema','conhecimento.editar',
             'catalogo.editar','projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar',
             'admin.usuarios','admin.sistemas','admin.permissoes','projetos.coach','projetos.area']),
      ('Analista de TI', 'analista', 'ti',
       'Atende chamados, gerencia problemas, projetos e a base de conhecimento.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz','/recursos',
             '/governanca','/relatorios','/mudancas','/problemas','/ativos'],
       array['chamado.criar','chamado.editar','chamado.problema','conhecimento.editar',
             'projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar','projetos.coach']),
      ('Gerente de Projetos de TI', 'gerente_projetos', 'ti',
       'Conduz os projetos de TI: cronograma, recursos e acompanhamento dos chamados.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz','/recursos',
             '/governanca','/relatorios','/mudancas','/problemas','/ativos'],
       array['chamado.criar','chamado.editar','projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar',
             'projetos.portfolio','projetos.area','projetos.coach']),
      ('Gerente de Projetos', 'gerente_projetos', 'negocio',
       'Cria e gerencia os projetos da própria área e abre chamados.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz'],
       array['chamado.criar','projeto.criar','projeto.editar','projetos.coach',
             'recurso.ausencia_propria']),
      ('Gestor / Diretoria', 'diretoria', null,
       'Visualiza indicadores executivos de projetos e atendimento.',
       array['/','/chamados','/conhecimento','/projetos','/backlog','/paralisados','/matriz','/recursos','/diretoria','/governanca','/relatorios','/mudancas','/problemas','/ativos'],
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
