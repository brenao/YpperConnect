-- Projeto ágil: metodologia, pontos e planning poker com votos ocultos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(10);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000060a1', 'gp@pa60.com'),
                                          ('00000000-0000-0000-0000-0000000060a2', 'dev@pa60.com');
create temp table t as select
  public.checkout_criar_empresa('Pa 60', 'pa-60', '00000000-0000-0000-0000-0000000060a1',
                                'suite_pro', 'mensal', 3, false, null) as emp;
grant select on t to authenticated;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select emp, '00000000-0000-0000-0000-0000000060a2', 'interno' from t;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000060a1","role":"authenticated"}', true);
create temp table p as
with x as (insert into public.projetos (tenant_id, nome, inicio, fim, metodologia)
           values ((select emp from t), 'App', current_date, current_date, 'agil') returning id)
select id from x;
create temp table ca as
with x as (insert into public.projeto_tarefas (tenant_id, projeto_id, nome, inicio, fim)
           values ((select emp from t), (select id from p), 'Login com Microsoft', current_date, current_date) returning id)
select id from x;

select is((select metodologia from public.projetos where id = (select id from p)), 'agil', 'Projeto ágil');
select throws_ok($$update public.projeto_tarefas set pontos = 4 where id = (select id from ca)$$,
                 '23514', null, 'Pontos só na sequência de Fibonacci');

-- GP vota 5
select lives_ok($$insert into public.projeto_poker_votos (tenant_id, tarefa_id, rodada, valor)
                  values ((select emp from t), (select id from ca), 1, '5')$$, 'GP vota');

-- Dev vota 8 e não vê o voto do GP antes da revelação
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000060a2","role":"authenticated"}', true);
insert into public.projeto_poker_votos (tenant_id, tarefa_id, rodada, valor)
values ((select emp from t), (select id from ca), 1, '8');
select is(jsonb_array_length(public.poker_estado((select id from ca)) -> 'votos'), 2, 'Mesa mostra quem votou');
select is((select count(*)::int from jsonb_array_elements(public.poker_estado((select id from ca)) -> 'votos') v
            where v ->> 'valor' is not null), 1, 'Antes de revelar, só o próprio voto aparece');
select is((select count(*)::int from public.projeto_poker_votos), 1, 'Tabela devolve só o próprio voto');

-- Revelado: todos aparecem e não se vota mais nesta rodada
update public.projeto_tarefas set poker_revelado = true where id = (select id from ca);
select is((select count(*)::int from jsonb_array_elements(public.poker_estado((select id from ca)) -> 'votos') v
            where v ->> 'valor' is not null), 2, 'Revelado: todos os votos aparecem');
select throws_ok($$update public.projeto_poker_votos set valor = '3' where tarefa_id = (select id from ca)$$,
                 '22023', null, 'Depois de revelar, não muda o voto');

-- Nova rodada: mesa limpa
update public.projeto_tarefas set poker_rodada = 2, poker_revelado = false where id = (select id from ca);
select is(jsonb_array_length(public.poker_estado((select id from ca)) -> 'votos'), 0, 'Nova rodada começa vazia');
select throws_ok($$insert into public.projeto_poker_votos (tenant_id, tarefa_id, rodada, valor)
                   values ((select emp from t), (select id from ca), 1, '3')$$,
                 '22023', null, 'Rodada encerrada não aceita voto');

select * from finish();
rollback;
