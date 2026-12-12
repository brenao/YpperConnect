-- Sprint 5: avaliacao do atendimento, chaves de API e webhooks.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(22);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000036aa', 'ana@alfa36.com'),  -- admin da Alfa
  ('00000000-0000-0000-0000-0000000036bb', 'beto@beta36.com'), -- admin da Beta
  ('00000000-0000-0000-0000-0000000036cc', 'caio@alfa36.com'), -- Analista de TI
  ('00000000-0000-0000-0000-0000000036dd', 'rui@alfa36.com');  -- Usuario final

create temp table t as
select app.provisionar_tenant('Alfa', 'alfa36', '00000000-0000-0000-0000-0000000036aa') as alfa,
       app.provisionar_tenant('Beta', 'beta36', '00000000-0000-0000-0000-0000000036bb') as beta;
grant select on t to authenticated;
update public.assinaturas a set status = 'teste', teste_ate = current_date + 10
  from t where a.tenant_id in (t.alfa, t.beta);

insert into public.tenant_membros (tenant_id, usuario_id, tipo, equipe_id, perfil_id)
select t.alfa, '00000000-0000-0000-0000-0000000036cc', 'interno',
       (select id from public.equipes e where e.tenant_id = t.alfa and e.nome = 'Infraestrutura'),
       (select id from public.perfis_acesso p where p.tenant_id = t.alfa and p.nome = 'Analista de TI')
  from t;
insert into public.tenant_membros (tenant_id, usuario_id, tipo, perfil_id)
select t.alfa, '00000000-0000-0000-0000-0000000036dd', 'interno',
       (select id from public.perfis_acesso p where p.tenant_id = t.alfa and p.nome = 'Usuário final')
  from t;

create temp table c (nome text primary key, id uuid);
grant select on c to authenticated;
with n as (
  insert into public.chamados (tenant_id, prefixo, titulo, descricao, tipo, impacto, urgencia,
                               prioridade, solicitante_id, origem, prazo_sla, status, resolvido_em)
  select t.alfa, 'INC', 'VPN caiu ' || g, 'Sem VPN', 'incidente', 'medio', 'media', 'P3',
         '00000000-0000-0000-0000-0000000036dd', 'portal', now() + interval '1 day',
         case g when 1 then 'resolvido' when 2 then 'em_andamento' else 'resolvido' end,
         case g when 3 then now() - interval '40 days' when 1 then now() end
    from t, generate_series(1, 3) g
  returning id, titulo)
insert into c select 'inc' || right(titulo, 1), id from n;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- ------------------------------------------------------------ avaliacao
select pg_temp.como('00000000-0000-0000-0000-0000000036cc');
-- 1
select throws_ok(format('select public.avaliar_chamado(%L, 5, null)', (select id from c where nome = 'inc1')),
                 '42501', 'So quem abriu o chamado avalia o atendimento.', 'Analista nao avalia chamado de outro');

select pg_temp.como('00000000-0000-0000-0000-0000000036dd');
-- 2
select throws_ok(format('select public.avaliar_chamado(%L, 5, null)', (select id from c where nome = 'inc2')),
                 '22023', 'O chamado ainda nao foi resolvido.', 'Chamado em andamento nao e avaliado');
-- 3
select throws_ok(format('select public.avaliar_chamado(%L, 5, null)', (select id from c where nome = 'inc3')),
                 '22023', 'O prazo para avaliar este chamado terminou.', 'Depois de 30 dias nao avalia');
-- 4
select throws_ok(format('select public.avaliar_chamado(%L, 6, null)', (select id from c where nome = 'inc1')),
                 '22023', 'Nota invalida.', 'Nota fora de 1 a 5');
-- 5
select lives_ok(format('select public.avaliar_chamado(%L, 2, %L)', (select id from c where nome = 'inc1'), 'Demorou'),
                'Solicitante avalia o chamado resolvido');
-- 6
select lives_ok(format('select public.avaliar_chamado(%L, 5, null)', (select id from c where nome = 'inc1')),
                'Solicitante pode mudar a nota');
-- 7
select is((select nota::int || ':' || comentario from public.chamado_avaliacoes), '5:Demorou',
          'Nota substituida, comentario mantido');
-- 8
select is((select count(*)::int from public.chamado_historico
            where chamado_id = (select id from c where nome = 'inc1') and campo = 'avaliacao'),
          2, 'Avaliacao vai para o historico');
-- 9
select throws_ok($$insert into public.chamado_avaliacoes (tenant_id, chamado_id, nota, avaliado_por)
                   select t.alfa, c.id, 1, '00000000-0000-0000-0000-0000000036dd' from t, c where c.nome = 'inc2'$$,
                 '42501', null, 'Ninguem grava avaliacao direto na tabela');

select pg_temp.como('00000000-0000-0000-0000-0000000036cc');
-- 10
select is((select count(*)::int from public.chamado_avaliacoes), 1, 'TI le as avaliacoes');
select pg_temp.como('00000000-0000-0000-0000-0000000036bb');
-- 11
select is((select count(*)::int from public.chamado_avaliacoes), 0, 'Outra empresa nao le');

-- ------------------------------------------------------------ chaves de API
select pg_temp.como('00000000-0000-0000-0000-0000000036cc');
-- 12
select throws_ok($$insert into public.api_chaves (tenant_id, nome, prefixo, hash, escopos)
                   select alfa, 'ERP', 'bo_abcdef12', repeat('a', 64), array['chamados:ler'] from t$$,
                 '42501', null, 'Analista nao cria chave de API');

select pg_temp.como('00000000-0000-0000-0000-0000000036aa');
-- 13
select lives_ok($$insert into public.api_chaves (tenant_id, nome, prefixo, hash, escopos)
                  select alfa, 'ERP', 'bo_abcdef12', repeat('a', 64), array['chamados:ler', 'chamados:escrever'] from t$$,
                'Administrador cria chave de API');
-- 14
select throws_ok($$select hash from public.api_chaves$$, '42501', null, 'O hash nao volta para a tela');
-- 15
select throws_ok($$insert into public.api_chaves (tenant_id, nome, prefixo, hash, escopos)
                   select alfa, 'X', 'bo_zzzzzz99', repeat('b', 64), array['tudo'] from t$$,
                 '23514', null, 'Escopo fora da lista e recusado');

reset role;
-- 16
select is((select usuario_id from public.identificar_chave_api(repeat('a', 64))),
          '00000000-0000-0000-0000-0000000036aa'::uuid, 'Chave valida identifica empresa e usuario');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000036aa');
select public.revogar_chave_api((select id from public.api_chaves));
reset role;
-- 17
select is((select count(*)::int from public.identificar_chave_api(repeat('a', 64))), 0,
          'Chave revogada nao funciona mais');
-- 18
select is((select count(*)::int from public.identificar_chave_api(repeat('c', 64))), 0,
          'Chave inexistente nao identifica nada');

-- ------------------------------------------------------------ webhooks
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000036aa');
-- 19
select throws_ok($$insert into public.webhooks (tenant_id, nome, url, segredo, eventos)
                   select alfa, 'ERP', 'http://erp.local/hook', repeat('s', 40), array['chamado.criado'] from t$$,
                 '23514', null, 'Webhook so aceita https');
-- 20
select lives_ok($$insert into public.webhooks (tenant_id, nome, url, segredo, eventos)
                  select alfa, 'ERP', 'https://erp.exemplo.com/hook', repeat('s', 40),
                         array['chamado.criado', 'mudanca.aprovada'] from t$$,
                'Administrador cadastra webhook');
select pg_temp.como('00000000-0000-0000-0000-0000000036cc');
-- 21
select is((select count(*)::int from public.webhooks), 0, 'Analista nao ve os webhooks (segredo)');
select pg_temp.como('00000000-0000-0000-0000-0000000036bb');
-- 22
select is((select count(*)::int from public.webhooks), 0, 'Outra empresa nao ve os webhooks');

select * from finish();
rollback;
