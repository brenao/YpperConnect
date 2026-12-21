-- Servico e sistema "Outros" em toda empresa.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(3);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000057a1', 'ana@ou57.com');
create temp table t as select
  public.checkout_criar_empresa('Ou 57', 'ou-57', '00000000-0000-0000-0000-0000000057a1',
                                'itsm_pro', 'mensal', 3, false, null) as emp;

select is((select count(*)::int from public.servicos where tenant_id = (select emp from t) and nome = 'Outros'), 1,
          'Empresa nova tem o servico Outros');
select is((select count(*)::int from public.sistemas where tenant_id = (select emp from t) and nome = 'Outros'), 1,
          'Empresa nova tem o sistema Outros');
select app.garantir_outros((select emp from t));
select is((select count(*)::int from public.servicos where tenant_id = (select emp from t) and nome = 'Outros'), 1,
          'Nao duplica');

select * from finish();
rollback;
