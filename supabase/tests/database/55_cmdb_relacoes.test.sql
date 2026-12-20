-- CMDB: relacoes entre ativos e alocacao de licencas.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(6);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000055a1', 'ti@cm55.com');
create temp table t as select
  public.checkout_criar_empresa('Cm 55', 'cm-55', '00000000-0000-0000-0000-0000000055a1',
                                'itsm_pro', 'mensal', 3, false, null) as emp;
grant select on t to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000055a1","role":"authenticated"}', true);

create temp table a as
with x as (
  insert into public.ativos (tenant_id, nome, tipo) values
    ((select emp from t), 'Servidor ERP', 'hardware'),
    ((select emp from t), 'Banco ERP', 'software'),
    ((select emp from t), 'Microsoft 365', 'licenca')
  returning id, nome)
select * from x;
update public.ativos set quantidade_licencas = 1 where nome = 'Microsoft 365';

select lives_ok($$insert into public.ativo_relacoes (tenant_id, origem_id, destino_id, tipo)
  select (select emp from t), (select id from a where nome = 'Banco ERP'), (select id from a where nome = 'Servidor ERP'), 'depende_de'$$,
  'TI cria relacao');
select throws_ok($$insert into public.ativo_relacoes (tenant_id, origem_id, destino_id, tipo)
  select (select emp from t), (select id from a where nome = 'Banco ERP'), (select id from a where nome = 'Banco ERP'), 'usa'$$,
  '23514', null, 'Ativo nao se relaciona consigo');

select lives_ok($$insert into public.ativo_licenca_alocacoes (tenant_id, licenca_id, usuario_id)
  select (select emp from t), (select id from a where nome = 'Microsoft 365'), '00000000-0000-0000-0000-0000000055a1'$$,
  'Aloca licenca para pessoa');
select throws_ok($$insert into public.ativo_licenca_alocacoes (tenant_id, licenca_id, ativo_id)
  select (select emp from t), (select id from a where nome = 'Microsoft 365'), (select id from a where nome = 'Servidor ERP')$$,
  '22023', null, 'Nao passa do comprado');
select throws_ok($$insert into public.ativo_licenca_alocacoes (tenant_id, licenca_id, usuario_id)
  select (select emp from t), (select id from a where nome = 'Servidor ERP'), '00000000-0000-0000-0000-0000000055a1'$$,
  '22023', null, 'Hardware nao recebe alocacao');
select is((select count(*)::int from public.ativo_relacoes), 1, 'Relacao visivel');

select * from finish();
rollback;
