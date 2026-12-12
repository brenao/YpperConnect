-- Sprint 7: exigencia de duas etapas, incidentes de status e limite da API.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000038aa', 'ana@alfa38.com'),  -- admin da Alfa
  ('00000000-0000-0000-0000-0000000038bb', 'beto@beta38.com'), -- admin da Beta
  ('00000000-0000-0000-0000-0000000038cc', 'caio@alfa38.com'), -- membro comum
  ('00000000-0000-0000-0000-0000000038ee', 'op@beagle38.com'); -- operador da plataforma

create temp table t as
select app.provisionar_tenant('Alfa', 'alfa38', '00000000-0000-0000-0000-0000000038aa') as alfa,
       app.provisionar_tenant('Beta', 'beta38', '00000000-0000-0000-0000-0000000038bb') as beta;
grant select on t to authenticated;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select t.alfa, '00000000-0000-0000-0000-0000000038cc', 'interno' from t;
insert into public.plataforma_admins (usuario_id) values ('00000000-0000-0000-0000-0000000038ee');

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- ------------------------------------------------------------ duas etapas
select pg_temp.como('00000000-0000-0000-0000-0000000038cc');
-- 1
select is((select public.empresa_exige_2fa((select alfa from t))), false, 'Por padrao a empresa nao exige');
-- 2
select throws_ok(format('select public.definir_exigir_2fa(%L, true)', (select alfa from t)),
                 '42501', 'Sem permissao.', 'Membro comum nao liga a exigencia');
-- 3
select throws_ok(format('select * from public.situacao_2fa_membros(%L)', (select alfa from t)),
                 '42501', 'Sem permissao.', 'Membro comum nao ve quem ativou');

select pg_temp.como('00000000-0000-0000-0000-0000000038aa');
-- 4
select lives_ok(format('select public.definir_exigir_2fa(%L, true)', (select alfa from t)),
                'Administrador liga a exigencia');
-- 5
select is((select count(*)::int from public.situacao_2fa_membros((select alfa from t))), 2,
          'Administrador ve os membros da empresa');
-- 6
select is((select count(*)::int from public.situacao_2fa_membros((select alfa from t)) where ativo_2fa), 0,
          'Ninguem ativou ainda');

select pg_temp.como('00000000-0000-0000-0000-0000000038cc');
-- 7
select is((select public.empresa_exige_2fa((select alfa from t))), true, 'Membro ve que a empresa exige');
select pg_temp.como('00000000-0000-0000-0000-0000000038bb');
-- 8
select is((select public.empresa_exige_2fa((select alfa from t))), false,
          'Quem nao e da empresa nao descobre a configuracao');
-- 9
select throws_ok(format('select public.definir_exigir_2fa(%L, false)', (select alfa from t)),
                 '42501', 'Sem permissao.', 'Admin de outra empresa nao mexe');

-- ------------------------------------------------------------ status
select pg_temp.como('00000000-0000-0000-0000-0000000038aa');
-- 10
select throws_ok($$insert into public.status_incidentes (titulo, severidade) values ('Lento', 'degradado')$$,
                 '42501', null, 'Admin de empresa nao publica incidente da plataforma');
select pg_temp.como('00000000-0000-0000-0000-0000000038ee');
-- 11
select lives_ok($$insert into public.status_incidentes (titulo, severidade, componentes)
                  values ('Lentidao no login', 'degradado', array['login'])$$,
                'Operador da plataforma publica incidente');

-- ------------------------------------------------------------ limite da API
reset role;
insert into public.api_chaves (tenant_id, nome, prefixo, hash, escopos, usuario_id)
select alfa, 'ERP', 'bo_abcdef12', repeat('d', 64), array['chamados:ler'],
       '00000000-0000-0000-0000-0000000038aa' from t;
select public.contar_uso_api((select id from public.api_chaves where hash = repeat('d', 64)));
-- 12
select is((select public.contar_uso_api((select id from public.api_chaves where hash = repeat('d', 64)))),
          2, 'Cada chamada soma no minuto');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000038aa');
-- 13
select throws_ok(format('select public.contar_uso_api(%L)', (select id from public.api_chaves limit 1)),
                 '42501', null, 'Contagem so pela chave de servico');

select * from finish();
rollback;
