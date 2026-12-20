-- IA: cota mensal por empresa e registro de uso.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000047aa', 'op@plataforma47.com'),
  ('00000000-0000-0000-0000-0000000047bb', 'ana@alfa47.com'),
  ('00000000-0000-0000-0000-0000000047cc', 'bia@beta47.com');
insert into public.plataforma_admins (usuario_id) values ('00000000-0000-0000-0000-0000000047aa');

create temp table t as
select public.checkout_criar_empresa('Alfa 47', 'alfa-47', '00000000-0000-0000-0000-0000000047bb',
         'itsm_pro', 'mensal', 3, false, null, null, '2026-11-02', null, null, '52998224725') as alfa,
       public.checkout_criar_empresa('Beta 47', 'beta-47', '00000000-0000-0000-0000-0000000047cc',
         'itsm_pro', 'mensal', 3, false, null, null, '2026-11-02', null, null, '11222333000181') as beta;
grant select on t to authenticated;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- 1 e 2: cota padrão e registro
select pg_temp.como('00000000-0000-0000-0000-0000000047bb');
select is((public.situacao_ia((select alfa from t))->>'cota')::int, 300, 'Cota padrao de 300 por mes');
select public.registrar_uso_ia((select alfa from t), 'assistente', 120, 40);
select public.registrar_uso_ia((select alfa from t), 'instrutor', 500, 200);
select is((public.situacao_ia((select alfa from t))->>'usadas')::int, 2, 'Duas chamadas registradas no mes');

-- 3 e 4: outra empresa nao ve nem registra
select pg_temp.como('00000000-0000-0000-0000-0000000047cc');
select throws_ok(format('select public.situacao_ia(%L)', (select alfa from t)), '42501', null,
                 'Outra empresa nao ve a cota');
select throws_ok(format('select public.registrar_uso_ia(%L, %L, 1, 1)', (select alfa from t), 'assistente'),
                 '42501', null, 'Outra empresa nao registra uso');

-- 5: cliente nao muda a cota
select pg_temp.como('00000000-0000-0000-0000-0000000047bb');
select throws_ok(format('select public.definir_cota_ia(%L, 5000)', (select alfa from t)), '42501', null,
                 'Cliente nao altera a cota');

-- 6 e 7: operador ve e altera
select pg_temp.como('00000000-0000-0000-0000-0000000047aa');
select lives_ok(format('select public.definir_cota_ia(%L, 50)', (select alfa from t)), 'Operador altera a cota');
select is((public.situacao_ia((select alfa from t))->>'restam')::int, 48, 'Restam 48 da cota de 50');

-- 8: tabela fechada para leitura direta
select is((select count(*)::int from public.ia_uso), 0, 'ia_uso nao e lida diretamente');

select * from finish();
rollback;
