-- Metricas de IA: novos recursos na cota e painel da empresa.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000049aa', 'ana@alfa49.com'),
  ('00000000-0000-0000-0000-0000000049bb', 'rui@alfa49.com'),
  ('00000000-0000-0000-0000-0000000049cc', 'bia@beta49.com');

create temp table t as
select public.checkout_criar_empresa('Alfa 49', 'alfa-49', '00000000-0000-0000-0000-0000000049aa',
         'itsm_pro', 'mensal', 3, false, null, null, '2026-11-02', null, null, '52998224725') as alfa,
       public.checkout_criar_empresa('Beta 49', 'beta-49', '00000000-0000-0000-0000-0000000049cc',
         'itsm_pro', 'mensal', 3, false, null, null, '2026-11-02', null, null, '11222333000181') as beta;
grant select on t to authenticated;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select alfa, '00000000-0000-0000-0000-0000000049bb', 'interno' from t;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- 1 e 2: novos recursos aceitos
select pg_temp.como('00000000-0000-0000-0000-0000000049bb');
select lives_ok(format('select public.registrar_uso_ia(%L, %L, 100, 20)', (select alfa from t), 'atendimento'),
                'Registra uso de atendimento');
select lives_ok(format('select public.registrar_uso_ia(%L, %L, 300, 40)', (select alfa from t), 'projetos'),
                'Registra uso de projetos');

-- 3: membro comum nao ve metricas
select throws_ok(format('select public.metricas_ia(%L)', (select alfa from t)),
                 '42501', null, 'Membro comum nao ve metricas');

-- 4: outra empresa nao ve
select pg_temp.como('00000000-0000-0000-0000-0000000049cc');
select throws_ok(format('select public.metricas_ia(%L)', (select alfa from t)),
                 '42501', null, 'Outra empresa nao ve metricas');

-- 5 e 6: administrador ve usos e tokens
select pg_temp.como('00000000-0000-0000-0000-0000000049aa');
select is((public.metricas_ia((select alfa from t))->>'usos')::int, 2, 'Dois usos no mes');
select is((public.metricas_ia((select alfa from t))->>'tokens_entrada')::int, 400, 'Tokens de entrada somados');

select * from finish();
rollback;
