-- CPF como documento da empresa e operador alterando acesso.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(8);

-- 1 a 3: documento
select ok(app.cnpj_valido('52998224725'), 'CPF valido aceito');
select ok(app.cnpj_valido('11222333000181'), 'CNPJ valido aceito');
select ok(not app.cnpj_valido('52998224700'), 'CPF invalido recusado');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000052a0', 'op@us52.com'),
  ('00000000-0000-0000-0000-0000000052a1', 'adm@us52.com'),
  ('00000000-0000-0000-0000-0000000052a2', 'ana@us52.com');
insert into public.plataforma_admins (usuario_id) values ('00000000-0000-0000-0000-0000000052a0');

create temp table t as select
  public.checkout_criar_empresa('Us 52', 'us-52', '00000000-0000-0000-0000-0000000052a1',
                                'suite_pro', 'mensal', 10, false, null) as emp;
grant select on t to authenticated;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select emp, '00000000-0000-0000-0000-0000000052a2', 'interno' from t;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- 4: administrador da empresa nao usa a funcao do operador
select pg_temp.como('00000000-0000-0000-0000-0000000052a1');
select throws_ok(format('select public.plataforma_definir_acesso(%L, %L, true, null)',
                        (select emp from t), '00000000-0000-0000-0000-0000000052a2'),
                 '42501', null, 'So o operador altera acesso pela plataforma');

-- 5: operador torna Ana administradora
select pg_temp.como('00000000-0000-0000-0000-0000000052a0');
select lives_ok(format('select public.plataforma_definir_acesso(%L, %L, true, null)',
                       (select emp from t), '00000000-0000-0000-0000-0000000052a2'),
                'Operador torna usuario administrador');

-- 6: nao tira o ultimo administrador
select lives_ok(format('select public.plataforma_definir_acesso(%L, %L, false, null)',
                       (select emp from t), '00000000-0000-0000-0000-0000000052a1'),
                'Tira um administrador quando ha outro');
select throws_ok(format('select public.plataforma_definir_acesso(%L, %L, false, null)',
                        (select emp from t), '00000000-0000-0000-0000-0000000052a2'),
                 '22023', null, 'Nao tira o ultimo administrador');

-- 8: auditoria registrada
reset role;
select is((select count(*)::int from public.auditoria
            where tenant_id = (select emp from t) and operacao = 'PLATAFORMA_ACESSO'), 2,
          'Alteracoes na auditoria');

select * from finish();
rollback;
