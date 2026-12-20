-- Codigos de recuperacao do 2FA.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(7);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000053a1', 'ana@rec53.com');
set local role authenticated;

-- 1: sem aal2 nao gera
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000053a1","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select public.gerar_codigos_recuperacao(array_fill(repeat('a', 64), array[10]))$$,
                 '42501', null, 'Sem o segundo nivel nao gera');

-- 2 e 3: com aal2 gera 10
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000053a1","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select public.gerar_codigos_recuperacao(array[
  repeat('1',64), repeat('2',64), repeat('3',64), repeat('4',64), repeat('5',64),
  repeat('6',64), repeat('7',64), repeat('8',64), repeat('9',64), repeat('0',64)])$$,
  'Gera os 10 codigos');
select is(public.codigos_recuperacao_restantes(), 10, 'Dez restantes');

-- 4 a 6: usa no primeiro nivel, uma vez so
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000053a1","role":"authenticated","aal":"aal1"}', true);
select ok(public.usar_codigo_recuperacao(repeat('1',64)), 'Codigo valido funciona');
select ok(not public.usar_codigo_recuperacao(repeat('1',64)), 'Codigo nao vale duas vezes');
select is(public.codigos_recuperacao_restantes(), 9, 'Nove restantes');

-- 7: tabela fechada
select is((select count(*)::int from public.mfa_recuperacao), 0, 'Tabela fechada para leitura direta');

select * from finish();
rollback;
