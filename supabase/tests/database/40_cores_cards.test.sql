-- Cores dos cards por empresa.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000040aa', 'ana@alfa40.com'),
  ('00000000-0000-0000-0000-0000000040bb', 'beto@beta40.com'),
  ('00000000-0000-0000-0000-0000000040cc', 'caio@alfa40.com');
create temp table t as
select app.provisionar_tenant('Alfa', 'alfa40', '00000000-0000-0000-0000-0000000040aa') as alfa,
       app.provisionar_tenant('Beta', 'beta40', '00000000-0000-0000-0000-0000000040bb') as beta;
grant select on t to authenticated;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select alfa, '00000000-0000-0000-0000-0000000040cc', 'interno' from t;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

select pg_temp.como('00000000-0000-0000-0000-0000000040cc');
-- 1
select is((select public.cores_cards((select alfa from t))), null, 'Sem escolha: cores padrao');
-- 2
select throws_ok(format('select public.definir_cores_cards(%L, %L)', (select alfa from t),
                        '{"padrao":"#ffffff","atraso":"#ff0000","concluido":"#00ff00"}'),
                 '42501', 'Sem permissao.', 'Membro comum nao muda as cores');

select pg_temp.como('00000000-0000-0000-0000-0000000040aa');
-- 3
select lives_ok(format('select public.definir_cores_cards(%L, %L)', (select alfa from t),
                       '{"padrao":"#BFDBFE","atraso":"#FCA5A5","concluido":"#BBF7D0"}'),
                'Administrador escolhe as cores');
-- 4
select throws_ok(format('select public.definir_cores_cards(%L, %L)', (select alfa from t),
                        '{"padrao":"azul","atraso":"#fca5a5","concluido":"#bbf7d0"}'),
                 '23514', null, 'Cor fora do formato e recusada');

select pg_temp.como('00000000-0000-0000-0000-0000000040cc');
-- 5
select is((select public.cores_cards((select alfa from t))->>'padrao'), '#bfdbfe', 'Membro ve as cores da empresa');
select pg_temp.como('00000000-0000-0000-0000-0000000040bb');
-- 6
select is((select public.cores_cards((select alfa from t))), null, 'Outra empresa nao ve');

select pg_temp.como('00000000-0000-0000-0000-0000000040aa');
select public.definir_cores_cards((select alfa from t), null);
-- 7
select is((select public.cores_cards((select alfa from t))), null, 'Restaurar volta ao padrao');

select * from finish();
rollback;
