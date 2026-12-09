-- CNPJ da empresa: gravado na contratacao com CNPJ e unico.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(5);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000032a1', 'um@cnpj32.com'),
  ('00000000-0000-0000-0000-0000000032a2', 'dois@cnpj32.com'),
  ('00000000-0000-0000-0000-0000000032a3', 'tres@cnpj32.com');

-- 1
select ok(app.cnpj_valido('11222333000181') and not app.cnpj_valido('11222333000182')
          and not app.cnpj_valido('11111111111111'), 'Digitos do CNPJ conferidos');

-- 2: contratou com CNPJ, a empresa fica com o CNPJ
create temp table t as
select public.checkout_criar_empresa('Empresa 32', 'empresa-32', '00000000-0000-0000-0000-0000000032a1',
         'itsm_pro', 'mensal', 3, false, null, null, null, null, null, '11222333000181') as tid;
select is((select cnpj from public.tenants, t where id = t.tid), '11222333000181',
          'Contratacao com CNPJ grava o CNPJ na empresa');

-- 3: mesmo CNPJ, outra contratacao: recusada por inteiro
select throws_ok($$select public.checkout_criar_empresa('Copia 32', 'copia-32', '00000000-0000-0000-0000-0000000032a2',
                     'itsm_pro', 'mensal', 3, false, null, null, null, null, null, '11222333000181')$$,
                 '23505', null, 'Mesmo CNPJ nao contrata outra empresa');
select ok(not exists (select 1 from public.tenants where slug = 'copia-32'),
          'Contratacao recusada nao deixa empresa pela metade');

-- 5: com CPF, a empresa fica sem CNPJ
create temp table t2 as
select public.checkout_criar_empresa('Pessoa 32', 'pessoa-32', '00000000-0000-0000-0000-0000000032a3',
         'itsm_pro', 'mensal', 3, false, null, null, null, null, null, '52998224725') as tid;
select is((select cnpj from public.tenants, t2 where id = t2.tid), null, 'Contratacao com CPF nao preenche CNPJ');

select * from finish();
rollback;
