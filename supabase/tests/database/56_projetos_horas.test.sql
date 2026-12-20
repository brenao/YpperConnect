-- Apontamento de horas e horas uteis.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(6);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000056a1', 'gp@ph56.com'),
                                          ('00000000-0000-0000-0000-0000000056a2', 'rui@ph56.com');
create temp table t as select
  public.checkout_criar_empresa('Ph 56', 'ph-56', '00000000-0000-0000-0000-0000000056a1',
                                'suite_pro', 'mensal', 3, false, null) as emp;
grant select on t to authenticated;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select emp, '00000000-0000-0000-0000-0000000056a2', 'interno' from t;
insert into public.recursos (tenant_id, usuario_id, nome, custo_hora)
select emp, '00000000-0000-0000-0000-0000000056a1', 'GP', 150 from t;

-- 1: horas uteis (segunda 14/12/2026, 9h as 11h em Sao Paulo, dentro do expediente padrao)
select is(app.minutos_uteis_entre((select emp from t), '2026-12-14 09:00-03', '2026-12-14 11:00-03'), 120,
          'Duas horas uteis numa segunda');
-- 2: fim de semana nao conta (sabado 19/12/2026)
select is(app.minutos_uteis_entre((select emp from t), '2026-12-19 09:00-03', '2026-12-19 11:00-03'), 0,
          'Sabado nao conta');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000056a1","role":"authenticated"}', true);
create temp table p as
with x as (insert into public.projetos (tenant_id, nome, inicio, fim)
           values ((select emp from t), 'ERP', '2026-12-01', '2026-12-31') returning id)
select id from x;
create temp table ta as
with x as (insert into public.projeto_tarefas (tenant_id, projeto_id, nome, inicio, fim)
           values ((select emp from t), (select id from p), 'Levantamento', '2026-12-01', '2026-12-10') returning id)
select id from x;

-- 3 e 4: aponta as proprias horas, com custo congelado
select lives_ok($$insert into public.projeto_apontamentos (tenant_id, projeto_id, tarefa_id, data, minutos)
                  values ((select emp from t), (select id from p), (select id from ta), '2026-12-10', 90)$$,
                'Aponta as proprias horas');
select is((select custo_hora from public.projeto_apontamentos limit 1), 150.00::numeric, 'Custo/hora congelado');

-- 5: nao aponta em nome de outra pessoa
select throws_ok($$insert into public.projeto_apontamentos (tenant_id, projeto_id, tarefa_id, usuario_id, data, minutos)
                   values ((select emp from t), (select id from p), (select id from ta),
                           '00000000-0000-0000-0000-0000000056a2', '2026-12-10', 60)$$,
                 '42501', null, 'Nao aponta para outra pessoa');

-- 6: nao aponta no futuro
select throws_ok($$insert into public.projeto_apontamentos (tenant_id, projeto_id, tarefa_id, data, minutos)
                   values ((select emp from t), (select id from p), (select id from ta), current_date + 10, 60)$$,
                 '22023', null, 'Nao aponta no futuro');

select * from finish();
rollback;
