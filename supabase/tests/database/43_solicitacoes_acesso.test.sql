-- Solicitacao de acesso: registro pelo servidor, limites e leitura so do operador.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000043aa', 'op@beagleone43.com'),
  ('00000000-0000-0000-0000-0000000043bb', 'cliente@empresa43.com');
insert into public.plataforma_admins (usuario_id) values ('00000000-0000-0000-0000-0000000043aa');

create or replace function pg_temp.pedir(p_cnpj text, p_ip text) returns uuid language sql as $$
  select public.registrar_solicitacao_acesso('Ana Souza', 'Ana@Empresa43.com', '11 99999-0000',
    'Empresa 43', p_cnpj, '11-25', 'suite', true, 'GLPI', true, 'Duas prestadoras', null, null, p_ip)
$$;

-- 1 e 2: registro grava os dados normalizados
select isnt(pg_temp.pedir('11.222.333/0001-81', 'ip-a'), null, 'Solicitacao registrada');
select is((select email || '|' || cnpj || '|' || situacao from public.solicitacoes_acesso where empresa = 'Empresa 43' limit 1),
          'ana@empresa43.com|11222333000181|nova', 'E-mail em minusculas, CNPJ so numeros, situacao nova');

-- 3: CNPJ invalido e recusado
select throws_ok($$select pg_temp.pedir('11.222.333/0001-82', 'ip-b')$$, '23514', null, 'CNPJ invalido recusado');

-- 4: limite por CNPJ (3 por dia)
select pg_temp.pedir('11222333000181', 'ip-c');
select pg_temp.pedir('11222333000181', 'ip-d');
select is(pg_temp.pedir('11222333000181', 'ip-e'), null, 'Quarto pedido do mesmo CNPJ no dia fica de fora');

-- 5: limite por IP (5 por hora)
select pg_temp.pedir(c, 'ip-z') from unnest(array['04252011000110','33000167000101','60701190000104','00000000000191','27865757000102']) c;
select is(pg_temp.pedir('07526557000100', 'ip-z'), null, 'Sexto pedido do mesmo IP na hora fica de fora');

-- 6: e-mails dos operadores para o aviso
select is((select string_agg(e, ',') from public.emails_operadores_plataforma() e where e like '%43.com'),
          'op@beagleone43.com', 'Aviso vai para o operador da plataforma');

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- 7: cliente comum nao ve as solicitacoes
select pg_temp.como('00000000-0000-0000-0000-0000000043bb');
select is((select count(*)::int from public.solicitacoes_acesso), 0, 'Usuario comum nao ve solicitacoes');

-- 8 e 9: operador ve e muda a situacao
select pg_temp.como('00000000-0000-0000-0000-0000000043aa');
select is((select count(*)::int from public.solicitacoes_acesso where empresa = 'Empresa 43'), 8, 'Operador ve as solicitacoes');
update public.solicitacoes_acesso set situacao = 'em_contato' where empresa = 'Empresa 43';
select is((select count(*)::int from public.solicitacoes_acesso where situacao = 'em_contato'), 8, 'Operador muda a situacao');

select * from finish();
rollback;
