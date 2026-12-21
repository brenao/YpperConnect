-- Sessao em uma ida: mesmo resultado das funcoes separadas.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(5);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000058a1', 'ana@se58.com');
create temp table t as select
  public.checkout_criar_empresa('Se 58', 'se-58', '00000000-0000-0000-0000-0000000058a1',
                                'itsm_pro', 'mensal', 3, false, null) as emp;
grant select on t to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000058a1","role":"authenticated"}', true);

select is(public.minha_sessao('se-58') ->> 'tenant_id', (select emp from t)::text, 'Escolhe a empresa pelo slug');
select is(public.minha_sessao('nao-existe') ->> 'tenant_id', (select emp from t)::text, 'Slug desconhecido cai na primeira');
select is(public.minha_sessao('se-58') -> 'acesso', public.meu_acesso((select emp from t)), 'Mesmo acesso');
select is(public.minha_sessao('se-58') -> 'plano', public.situacao_assinatura((select emp from t)), 'Mesmo plano');

select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(public.minha_sessao('se-58'), null, 'Sem login, nada');

select * from finish();
rollback;
