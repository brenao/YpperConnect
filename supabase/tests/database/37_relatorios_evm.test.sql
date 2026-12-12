-- Sprint 6: relatorio de atendimento e custo realizado do projeto.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000037aa', 'ana@alfa37.com'),  -- admin da Alfa
  ('00000000-0000-0000-0000-0000000037bb', 'beto@beta37.com'), -- admin da Beta
  ('00000000-0000-0000-0000-0000000037dd', 'rui@alfa37.com');  -- cliente (externo)

create temp table t as
select app.provisionar_tenant('Alfa', 'alfa37', '00000000-0000-0000-0000-0000000037aa') as alfa,
       app.provisionar_tenant('Beta', 'beta37', '00000000-0000-0000-0000-0000000037bb') as beta;
grant select on t to authenticated;
update public.assinaturas a set status = 'teste', teste_ate = current_date + 10
  from t where a.tenant_id in (t.alfa, t.beta);

insert into public.tenant_membros (tenant_id, usuario_id, tipo, organizacao_id)
select t.alfa, '00000000-0000-0000-0000-0000000037dd', 'cliente',
       (select id from public.organizacoes o where o.tenant_id = t.alfa limit 1)
  from t;

-- 4 resolvidos no periodo: 3 no prazo, 1 reaberto; 1 resolvido antigo; 2 abertos.
insert into public.chamados (tenant_id, prefixo, titulo, descricao, tipo, impacto, urgencia,
                             prioridade, solicitante_id, origem, criado_em, prazo_sla, status,
                             resolvido_em, respondido_em, equipe_id)
select t.alfa, 'INC', x.titulo, 'x', 'incidente', 'medio', 'media', x.prio,
       '00000000-0000-0000-0000-0000000037aa', 'portal', x.criado, x.prazo, x.status, x.resolvido,
       x.criado + interval '1 hour',
       (select id from public.equipes e where e.tenant_id = t.alfa and e.nome = 'Service Desk')
  from t, (values
    ('A', 'P2', now() - interval '10 hours', now() + interval '1 day', 'resolvido', now() - interval '6 hours'),
    ('B', 'P2', now() - interval '20 hours', now() + interval '1 day', 'fechado',   now() - interval '10 hours'),
    ('C', 'P3', now() - interval '30 hours', now() + interval '1 day', 'resolvido', now() - interval '18 hours'),
    ('D', 'P3', now() - interval '3 days',   now() - interval '2 days', 'resolvido', now() - interval '1 day'),
    ('E', 'P4', now() - interval '200 days', now() - interval '199 days', 'fechado', now() - interval '190 days'),
    ('F', 'P2', now() - interval '1 day',    now() - interval '1 hour', 'em_andamento', null),
    ('G', 'P4', now() - interval '40 days',  now() + interval '5 days', 'novo', null)
  ) as x(titulo, prio, criado, prazo, status, resolvido);

insert into public.chamado_historico (tenant_id, chamado_id, campo, valor_novo)
select tenant_id, id, 'reabertura', 'x' from public.chamados where titulo = 'C';
insert into public.chamado_avaliacoes (tenant_id, chamado_id, nota, avaliado_por)
select tenant_id, id, n, '00000000-0000-0000-0000-0000000037aa'
  from public.chamados, (values ('A', 5), ('B', 2)) v(tt, n) where titulo = v.tt;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

select pg_temp.como('00000000-0000-0000-0000-0000000037aa');
create temp table rel as select public.relatorio_atendimento((select alfa from t), 90) as r;

-- 1
select is((select (r->'resumo'->>'resolvidos')::int from rel), 4, 'Resolvidos no periodo (fora o antigo)');
-- 2
select is((select (r->'resumo'->>'abertos')::int from rel), 2, 'Backlog aberto');
-- 3
select is((select (r->'resumo'->>'vencidos')::int from rel), 1, 'Abertos fora do prazo');
-- 4
select is((select (r->'resumo'->>'slaPct')::int from rel), 75, 'SLA: 3 de 4 no prazo');
-- 5
select is((select (r->'resumo'->>'reabertosPct')::int from rel), 25, 'Reabertos: 1 de 4');
-- 6
select is((select (r->'resumo'->>'fcrPct')::int from rel), 75, 'Primeiro contato: reaberto nao conta');
-- 7
select is((select (r->'resumo'->>'mttrHoras')::numeric from rel), 18.5, 'MTTR: media de 4, 10, 12 e 48 horas');
-- 8
select is((select (r->'resumo'->>'csatPct')::int from rel), 50, 'Satisfacao: 1 de 2 avaliacoes boas');
-- 9
select is((select (r->'idade'->3->>'total')::int from rel), 1, 'Um chamado aberto ha mais de 30 dias');
-- 10
select is((select r->'porEquipe'->0->>'nome' from rel), 'Service Desk', 'Agrupado por equipe');
-- 11
select is((select (r->'porPrioridade'->1->>'resolvidos')::int from rel), 2, 'P2: dois resolvidos');

select pg_temp.como('00000000-0000-0000-0000-0000000037bb');
-- 12
select throws_ok(format('select public.relatorio_atendimento(%L, 90)', (select alfa from t)),
                 '42501', 'Sem permissao para ver relatorios.', 'Outra empresa nao ve o relatorio');
select pg_temp.como('00000000-0000-0000-0000-0000000037dd');
-- 13
select throws_ok(format('select public.relatorio_atendimento(%L, 90)', (select alfa from t)),
                 '42501', 'Sem permissao para ver relatorios.', 'Cliente externo nao ve o relatorio');

reset role;
-- 14
select ok(exists (select 1 from public.perfil_modulos pm join t on pm.tenant_id = t.alfa
                   where pm.modulo_key = '/relatorios'),
          'Perfis da empresa nova ja vem com Relatorios');

select * from finish();
rollback;
