-- Gestao de problemas: analise, erro conhecido, resolucao em cascata,
-- permissoes e isolamento.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000034aa', 'ana@alfa34.com'),  -- admin da Alfa
  ('00000000-0000-0000-0000-0000000034bb', 'beto@beta34.com'), -- admin da Beta
  ('00000000-0000-0000-0000-0000000034cc', 'caio@alfa34.com'), -- Analista de TI
  ('00000000-0000-0000-0000-0000000034dd', 'rui@alfa34.com');  -- Usuario final

create temp table t as
select app.provisionar_tenant('Alfa', 'alfa34', '00000000-0000-0000-0000-0000000034aa') as alfa,
       app.provisionar_tenant('Beta', 'beta34', '00000000-0000-0000-0000-0000000034bb') as beta;
grant select on t to authenticated;
update public.assinaturas a set status = 'teste', teste_ate = current_date + 10
  from t where a.tenant_id in (t.alfa, t.beta);

insert into public.tenant_membros (tenant_id, usuario_id, tipo, equipe_id, perfil_id)
select t.alfa, '00000000-0000-0000-0000-0000000034cc', 'interno',
       (select id from public.equipes e where e.tenant_id = t.alfa and e.nome = 'Infraestrutura'),
       (select id from public.perfis_acesso p where p.tenant_id = t.alfa and p.nome = 'Analista de TI')
  from t;
insert into public.tenant_membros (tenant_id, usuario_id, tipo, perfil_id)
select t.alfa, '00000000-0000-0000-0000-0000000034dd', 'interno',
       (select id from public.perfis_acesso p where p.tenant_id = t.alfa and p.nome = 'Usuário final')
  from t;

-- Problema + 2 incidentes abertos + 1 ja resolvido, todos ligados.
-- (Montagem direta: o caminho da tela e criar_problema, testado no 45.)
select set_config('app.criando_problema', '1', true);
create temp table c (nome text primary key, id uuid);
grant select on c to authenticated;
with n as (
  insert into public.chamados (tenant_id, prefixo, titulo, descricao, tipo, impacto, urgencia,
                               prioridade, solicitante_id, origem, prazo_sla)
  select t.alfa, 'PRB', 'ERP lento', 'Lentidao no fechamento', 'problema', 'alto', 'media', 'P2',
         '00000000-0000-0000-0000-0000000034cc', 'portal', now() + interval '5 days' from t
  returning id)
insert into c select 'prb', id from n;
with n as (
  insert into public.chamados (tenant_id, prefixo, titulo, descricao, tipo, impacto, urgencia,
                               prioridade, solicitante_id, origem, prazo_sla,
                               problema_vinculado_id, status)
  select t.alfa, 'INC', 'ERP travou ' || g, 'Travou', 'incidente', 'medio', 'media', 'P3',
         '00000000-0000-0000-0000-0000000034dd', 'portal', now() + interval '1 day',
         (select id from c where nome = 'prb'),
         case when g = 3 then 'resolvido' else 'em_andamento' end
    from t, generate_series(1, 3) g
  returning id, titulo)
insert into c select 'inc' || right(titulo, 1), id from n;
-- Incidente comum (nao e problema)
with n as (
  insert into public.chamados (tenant_id, prefixo, titulo, descricao, tipo, impacto, urgencia,
                               prioridade, solicitante_id, origem, prazo_sla)
  select t.alfa, 'INC', 'Impressora', 'Sem papel', 'incidente', 'baixo', 'baixa', 'P4',
         '00000000-0000-0000-0000-0000000034dd', 'portal', now() + interval '1 day' from t
  returning id)
insert into c select 'inc_solto', id from n;

select set_config('app.criando_problema', '', true);

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- ------------------------------------------------------------ permissoes
select pg_temp.como('00000000-0000-0000-0000-0000000034dd');
-- 1
select throws_ok(format('select public.salvar_analise_problema(%L, %L, null, null)',
                        (select id from c where nome = 'prb'), 'x'),
                 '42501', 'Sem permissao para tratar problemas.', 'Usuario final nao trata problema');

select pg_temp.como('00000000-0000-0000-0000-0000000034bb');
-- 2
select throws_ok(format('select public.salvar_analise_problema(%L, %L, null, null)',
                        (select id from c where nome = 'prb'), 'x'),
                 'P0002', 'Problema nao encontrado.', 'Outra empresa nem enxerga o problema');

select pg_temp.como('00000000-0000-0000-0000-0000000034cc');
-- 3
select throws_ok(format('select public.salvar_analise_problema(%L, %L, null, null)',
                        (select id from c where nome = 'inc_solto'), 'x'),
                 '22023', 'Este chamado nao e um problema.', 'Incidente comum nao recebe analise');

-- ------------------------------------------------------------ analise
-- 4
select throws_ok(format('select public.registrar_erro_conhecido(%L, true)', (select id from c where nome = 'prb')),
                 '22023', 'Preencha a causa raiz e a solucao de contorno antes de registrar o erro conhecido.',
                 'Erro conhecido exige causa e contorno');
-- 5
select lives_ok(format('select public.salvar_analise_problema(%L, %L, %L, null)',
                       (select id from c where nome = 'prb'),
                       'Indice ausente na tabela de lancamentos', 'Rodar o fechamento fora do horario'),
                'Analista salva causa raiz e contorno');
-- 6
select is((select fase from public.problema_analises where chamado_id = (select id from c where nome = 'prb')),
          'investigacao', 'Fase inicial e investigacao');
-- 7
select is((select status from public.chamados where id = (select id from c where nome = 'prb')),
          'em_andamento', 'Problema sai de novo ao comecar a analise');
-- 8
select is((select count(*)::int from public.chamado_historico
            where chamado_id = (select id from c where nome = 'prb')
              and campo in ('causaRaiz', 'solucaoContorno')),
          2, 'Cada campo alterado vai para o historico');
-- 9
select lives_ok(format('select public.salvar_analise_problema(%L, %L, %L, null)',
                       (select id from c where nome = 'prb'),
                       'Indice ausente na tabela de lancamentos', 'Rodar o fechamento fora do horario'),
                'Salvar sem mudar nada funciona');
-- 10
select is((select count(*)::int from public.chamado_historico
            where chamado_id = (select id from c where nome = 'prb')
              and campo in ('causaRaiz', 'solucaoContorno')),
          2, 'Sem alteracao, sem historico novo');

-- ------------------------------------------------------------ erro conhecido
-- 11
select isnt((select public.registrar_erro_conhecido((select id from c where nome = 'prb'), true)),
            null, 'Registrar erro conhecido publica o artigo');
-- 12
select is((select a.status from public.artigos a
             join public.problema_analises p on p.artigo_id = a.id
            where p.chamado_id = (select id from c where nome = 'prb')),
          'publicado', 'Artigo publicado na base de conhecimento');
-- 13
select ok((select a.conteudo like '%Rodar o fechamento fora do horario%' from public.artigos a
             join public.problema_analises p on p.artigo_id = a.id
            where p.chamado_id = (select id from c where nome = 'prb')),
          'Artigo traz a solucao de contorno');

-- Usuario final le a analise (contorno ajuda quem atende), mas nao altera.
select pg_temp.como('00000000-0000-0000-0000-0000000034dd');
-- 14
select is((select fase from public.problema_analises where chamado_id = (select id from c where nome = 'prb')),
          'erro_conhecido', 'Membro da empresa le a fase');
-- 15
select is_empty($$update public.problema_analises set causa_raiz = 'x' returning 1$$,
                'Usuario final nao altera a analise direto');

-- ------------------------------------------------------------ resolucao
select pg_temp.como('00000000-0000-0000-0000-0000000034cc');
-- 16
select throws_ok(format('select public.resolver_problema(%L, true)', (select id from c where nome = 'prb')),
                 '22023', 'Preencha a causa raiz e a solucao definitiva antes de resolver o problema.',
                 'Resolver exige solucao definitiva');

select public.salvar_analise_problema((select id from c where nome = 'prb'),
       'Indice ausente na tabela de lancamentos', 'Rodar o fechamento fora do horario',
       'Indice criado em producao');
-- 17
select is((select array_length(public.resolver_problema((select id from c where nome = 'prb'), true), 1)),
          2, 'Resolve so os incidentes ligados que estavam abertos');
-- 18
select is((select count(*)::int from public.chamados
            where problema_vinculado_id = (select id from c where nome = 'prb')
              and status = 'resolvido'
              and descricao_encerramento like 'Resolvido pela solução do problema PRB-%'),
          2, 'Incidentes recebem a solucao do problema como encerramento');
-- 19
select is((select status || '/' || p.fase from public.chamados ch
             join public.problema_analises p on p.chamado_id = ch.id
            where ch.id = (select id from c where nome = 'prb')),
          'resolvido/resolvido', 'Problema resolvido nas duas pontas');
-- 20
select ok((select a.conteudo like '%Indice criado em producao%' from public.artigos a
             join public.problema_analises p on p.artigo_id = a.id
            where p.chamado_id = (select id from c where nome = 'prb')),
          'Artigo ganha a solucao definitiva');

select * from finish();
rollback;
