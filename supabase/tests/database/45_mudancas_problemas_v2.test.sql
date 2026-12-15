-- Mudancas e Problemas v2: vinculos obrigatorios, varios sistemas,
-- anexos e aprovacao em ordem.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(17);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000045aa', 'admin@alfa45.com'),
  ('00000000-0000-0000-0000-0000000045bb', 'ti@alfa45.com'),
  ('00000000-0000-0000-0000-0000000045cc', 'gerente@alfa45.com'),
  ('00000000-0000-0000-0000-0000000045dd', 'diretor@alfa45.com');

create temp table t as
select public.checkout_criar_empresa('Alfa 45', 'alfa-45', '00000000-0000-0000-0000-0000000045aa',
         'itsm_pro', 'mensal', 5, false, null, null, '2026-11-02', null, null, '52998224725') as alfa;
grant select on t to authenticated;

insert into public.tenant_membros (tenant_id, usuario_id, tipo, equipe_id, perfil_id)
select t.alfa, u, 'interno',
       (select id from public.equipes e where e.tenant_id = t.alfa order by e.nome limit 1),
       (select id from public.perfis_acesso p where p.tenant_id = t.alfa and p.nome = 'Analista de TI')
  from t, unnest(array['00000000-0000-0000-0000-0000000045bb',
                       '00000000-0000-0000-0000-0000000045cc',
                       '00000000-0000-0000-0000-0000000045dd']::uuid[]) u;
insert into public.sistemas (tenant_id, nome, criticidade) select alfa, s, 'media' from t, unnest(array['ERP 45', 'CRM 45']) s;

create temp table x (nome text primary key, id uuid);
grant select, insert on x to authenticated;
with n as (
  insert into public.chamados (tenant_id, prefixo, titulo, descricao, tipo, impacto, urgencia,
                               prioridade, solicitante_id, origem, prazo_sla)
  select t.alfa, 'INC', 'ERP caiu ' || g, 'Caiu', 'incidente', 'medio', 'media', 'P3',
         '00000000-0000-0000-0000-0000000045bb', 'portal', now() + interval '1 day'
    from t, generate_series(1, 2) g
  returning id, titulo)
insert into x select 'inc' || right(titulo, 1), id from n;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
select pg_temp.como('00000000-0000-0000-0000-0000000045bb');

-- ------------------------------------------------------------ problema
-- 1: abrir problema direto e recusado
select throws_ok(format($$select public.abrir_chamado(jsonb_build_object('tenant_id', %L, 'prefixo', 'PRB',
                    'titulo', 'ERP instavel', 'descricao', 'x', 'tipo', 'problema', 'impacto', 'medio',
                    'urgencia', 'media', 'prioridade', 'P3', 'solicitante_id', %L))$$,
                   (select alfa from t), '00000000-0000-0000-0000-0000000045bb'),
                 'P0001', null, 'Problema sem incidente e recusado');
-- 2: sem incidentes tambem nao
select throws_ok(format($$select public.criar_problema(jsonb_build_object('tenant_id', %L), '{}')$$,
                   (select alfa from t)),
                 'P0001', 'Escolha pelo menos um incidente para o problema.', 'criar_problema exige incidente');
-- 3: com incidentes cria e liga
insert into x
select 'prb', (public.criar_problema(jsonb_build_object('tenant_id', t.alfa, 'prefixo', 'PRB',
         'titulo', 'ERP instavel', 'descricao', 'Quedas repetidas', 'impacto', 'medio',
         'urgencia', 'media', 'prioridade', 'P3', 'solicitante_id', '00000000-0000-0000-0000-0000000045bb',
         'prazo_sla', now() + interval '5 days'),
         array[(select id from x where nome = 'inc1'), (select id from x where nome = 'inc2')])->>'id')::uuid
  from t;
select is((select count(*)::int from public.chamados
            where problema_vinculado_id = (select id from x where nome = 'prb')), 2,
          'Problema nasce com os dois incidentes');
select is((select tipo from public.chamados where id = (select id from x where nome = 'prb')), 'problema',
          'Chamado criado como problema');
-- 5: desligar um ainda pode
select lives_ok(format('update public.chamados set problema_vinculado_id = null where id = %L',
                       (select id from x where nome = 'inc1')), 'Desliga um dos incidentes');
-- 6: o ultimo nao
select throws_ok(format('update public.chamados set problema_vinculado_id = null where id = %L',
                        (select id from x where nome = 'inc2')),
                 'P0001', null, 'Ultimo incidente do problema aberto nao desliga');
-- 7: virar problema trocando o tipo nao pode
select throws_ok(format($$update public.chamados set tipo = 'problema' where id = %L$$,
                        (select id from x where nome = 'inc1')),
                 'P0001', null, 'Trocar o tipo para problema e recusado');

-- ------------------------------------------------------------ mudanca
with n as (
  insert into public.mudancas (tenant_id, titulo, descricao, plano_implantacao, plano_retorno,
                               inicio_previsto, fim_previsto)
  select t.alfa, 'Atualizar ERP', 'Versao nova', 'Aplicar', 'Voltar', now() + interval '1 day',
         now() + interval '1 day 2 hours' from t returning id)
insert into x select 'mud', id from n;

-- 8: varios sistemas
insert into public.mudanca_sistemas (tenant_id, mudanca_id, sistema_id)
select t.alfa, (select id from x where nome = 'mud'), s.id
  from t join public.sistemas s on s.tenant_id = t.alfa and s.nome in ('ERP 45', 'CRM 45');
select is((select count(*)::int from public.mudanca_sistemas where mudanca_id = (select id from x where nome = 'mud')),
          2, 'Mudanca afeta dois sistemas');

-- 9: anexo do plano
select lives_ok(format($$insert into public.mudanca_anexos (tenant_id, mudanca_id, plano, nome, caminho, tamanho)
                        values (%L, %L, 'implantacao', 'roteiro.pdf', 'a/b/roteiro.pdf', 1000)$$,
                       (select alfa from t), (select id from x where nome = 'mud')),
                'Anexa arquivo no plano de implantacao');

-- aprovadores em dois niveis: gerente (1) e diretor (2)
insert into public.mudanca_aprovadores (tenant_id, mudanca_id, usuario_id, ordem)
select t.alfa, (select id from x where nome = 'mud'), u, o
  from t, (values ('00000000-0000-0000-0000-0000000045cc'::uuid, 1),
                  ('00000000-0000-0000-0000-0000000045dd'::uuid, 2)) v(u, o);

-- 10: sem vinculo nao envia
select throws_ok(format('select public.enviar_mudanca(%L)', (select id from x where nome = 'mud')),
                 'P0001', 'Ligue a mudança a pelo menos um incidente, problema ou demanda.',
                 'Mudanca sem vinculo nao envia');
insert into public.mudanca_chamados (tenant_id, mudanca_id, chamado_id)
select t.alfa, (select id from x where nome = 'mud'), (select id from x where nome = 'prb') from t;
-- 11
select is(public.enviar_mudanca((select id from x where nome = 'mud')), 'em_aprovacao',
          'Com o problema ligado, envia');
-- 12: anexo travado depois de enviada
select throws_ok(format($$insert into public.mudanca_anexos (tenant_id, mudanca_id, plano, nome, caminho, tamanho)
                         values (%L, %L, 'teste', 'b.pdf', 'a/b/b.pdf', 10)$$,
                        (select alfa from t), (select id from x where nome = 'mud')),
                 '42501', null, 'Sem anexo novo depois de enviada');
-- 13
select is(public.nivel_aprovacao_atual((select id from x where nome = 'mud')), 1::smallint,
          'Nivel 1 vota primeiro');

-- 14: diretor (nivel 2) nao vota antes do gerente
select pg_temp.como('00000000-0000-0000-0000-0000000045dd');
select throws_ok(format('select public.decidir_mudanca(%L, true)', (select id from x where nome = 'mud')),
                 'P0001', 'Aguarde: a aprovação do nível 1 ainda não terminou.', 'Nivel 2 espera o nivel 1');
-- 15: gerente aprova, segue em aprovacao
select pg_temp.como('00000000-0000-0000-0000-0000000045cc');
select is(public.decidir_mudanca((select id from x where nome = 'mud'), true), 'em_aprovacao',
          'Nivel 1 aprovado, falta o nivel 2');
-- 16
select is(public.nivel_aprovacao_atual((select id from x where nome = 'mud')), 2::smallint,
          'Agora e a vez do nivel 2');
-- 17: diretor aprova, mudanca aprovada
select pg_temp.como('00000000-0000-0000-0000-0000000045dd');
select is(public.decidir_mudanca((select id from x where nome = 'mud'), true), 'aprovada',
          'Todos os niveis aprovaram');

select * from finish();
rollback;
