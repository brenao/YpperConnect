-- Acompanhamento semanal dos projetos opcional por empresa.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000046aa', 'ana@acomp46.com'),
  ('00000000-0000-0000-0000-0000000046bb', 'beto@acomp46.com'),
  ('00000000-0000-0000-0000-0000000046cc', 'caio@outra46.com');

create temp table t as
select public.checkout_criar_empresa('Acomp 46', 'acomp-46', '00000000-0000-0000-0000-0000000046aa',
         'projetos_essencial', 'mensal', 3, false, null, null, '2026-11-02', null, null, '52998224725') as emp;
grant select on t to authenticated;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select t.emp, '00000000-0000-0000-0000-0000000046bb', 'interno' from t;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- 1: ligado por padrao
select pg_temp.como('00000000-0000-0000-0000-0000000046bb');
select is(public.configuracao_projetos((select emp from t))->>'acompanhamento', 'true',
          'Acompanhamento nasce ligado');

-- 2: membro comum nao altera
select throws_ok(format('select public.definir_acompanhamento_projetos(%L, false)', (select emp from t)),
                 '42501', null, 'Membro comum nao altera');

-- 3 e 4: administrador desliga e todos leem
select pg_temp.como('00000000-0000-0000-0000-0000000046aa');
select lives_ok(format('select public.definir_acompanhamento_projetos(%L, false)', (select emp from t)),
                'Administrador desliga');
select pg_temp.como('00000000-0000-0000-0000-0000000046bb');
select is(public.configuracao_projetos((select emp from t))->>'acompanhamento', 'false',
          'Membro le a configuracao desligada');

-- 5: quem nao e da empresa nao le
select pg_temp.como('00000000-0000-0000-0000-0000000046cc');
select is(public.configuracao_projetos((select emp from t)), null, 'Outra empresa nao le');

-- 6: religar
select pg_temp.como('00000000-0000-0000-0000-0000000046aa');
select public.definir_acompanhamento_projetos((select emp from t), true);
select is(public.configuracao_projetos((select emp from t))->>'acompanhamento', 'true', 'Religado');

select * from finish();
rollback;
