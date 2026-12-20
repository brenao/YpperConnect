-- Deflexao: chamados evitados com artigo da base de conhecimento.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(5);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000048aa', 'ana@alfa48.com'),
  ('00000000-0000-0000-0000-0000000048bb', 'rui@alfa48.com'),
  ('00000000-0000-0000-0000-0000000048cc', 'bia@beta48.com');

create temp table t as
select public.checkout_criar_empresa('Alfa 48', 'alfa-48', '00000000-0000-0000-0000-0000000048aa',
         'itsm_pro', 'mensal', 3, false, null, null, '2026-11-02', null, null, '52998224725') as alfa,
       public.checkout_criar_empresa('Beta 48', 'beta-48', '00000000-0000-0000-0000-0000000048cc',
         'itsm_pro', 'mensal', 3, false, null, null, '2026-11-02', null, null, '11222333000181') as beta;
grant select on t to authenticated;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select alfa, '00000000-0000-0000-0000-0000000048bb', 'interno' from t;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- 1: membro registra
select pg_temp.como('00000000-0000-0000-0000-0000000048bb');
select lives_ok(format('select public.registrar_deflexao(%L, null, %L)', (select alfa from t), 'novo_chamado'),
                'Membro registra chamado evitado');

-- 2: outra empresa nao registra
select pg_temp.como('00000000-0000-0000-0000-0000000048cc');
select throws_ok(format('select public.registrar_deflexao(%L, null, %L)', (select alfa from t), 'assistente'),
                 '42501', null, 'Outra empresa nao registra');

-- 3: membro comum nao ve o resumo
select pg_temp.como('00000000-0000-0000-0000-0000000048bb');
select throws_ok(format('select public.resumo_deflexao(%L, %L)', (select alfa from t), '2026-01-01'),
                 '42501', null, 'Membro comum nao ve o resumo');

-- 4 e 5: administrador ve
select pg_temp.como('00000000-0000-0000-0000-0000000048aa');
select is((public.resumo_deflexao((select alfa from t), '2026-01-01')->>'evitados')::int, 1, 'Um chamado evitado');
select is((select count(*)::int from public.chamados_deflexao), 0, 'Tabela fechada para leitura direta');

select * from finish();
rollback;
