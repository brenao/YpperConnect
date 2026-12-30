-- CRM de vendas: cada afiliado só vê o seu; o operador vê tudo.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000059a1', 'op@se59.com'),
  ('00000000-0000-0000-0000-0000000059b1', 'ana@se59.com'),
  ('00000000-0000-0000-0000-0000000059c1', 'beto@se59.com'),
  ('00000000-0000-0000-0000-0000000059d1', 'zeca@se59.com');
insert into public.plataforma_admins (usuario_id) values ('00000000-0000-0000-0000-0000000059a1');
insert into public.afiliados (id, usuario_id, codigo, nome, email) values
  ('00000000-0000-0000-0000-0000000059a2', '00000000-0000-0000-0000-0000000059b1', 'ANA59', 'Ana', 'ana@se59.com'),
  ('00000000-0000-0000-0000-0000000059a3', '00000000-0000-0000-0000-0000000059c1', 'BETO59', 'Beto', 'beto@se59.com');

-- Solicitação com cupom vira lead da Ana; sem cupom, venda direta.
select public.registrar_solicitacao_acesso('Carla', 'carla@x.com', null, 'Empresa X', '11222333000181',
  '11-25', 'itsm', false, null, false, null, null, 'ana59', null);
select public.registrar_solicitacao_acesso('Davi', 'davi@y.com', null, 'Empresa Y', '11444777000161',
  '3-10', 'suite', false, null, false, null, null, null, null);
select is((select afiliado_id from public.crm_leads where empresa = 'Empresa X'),
  '00000000-0000-0000-0000-0000000059a2'::uuid, 'Cupom decide o afiliado do lead');
select is((select afiliado_id from public.crm_leads where empresa = 'Empresa Y'), null, 'Sem cupom: venda direta');
select is((select usuarios_estimados from public.crm_leads where empresa = 'Empresa X'), 25, 'Faixa vira estimativa');

set local role authenticated;

-- Ana (afiliada)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000059b1","role":"authenticated"}', true);
select is((select count(*)::int from public.crm_leads), 1, 'Afiliada vê só o próprio lead');
insert into public.crm_leads (empresa, afiliado_id, origem)
  values ('Prospect Ana', '00000000-0000-0000-0000-0000000059a3', 'evento');
select is((select afiliado_id from public.crm_leads where empresa = 'Prospect Ana'),
  '00000000-0000-0000-0000-0000000059a2'::uuid, 'Afiliada não escolhe outro afiliado');
select lives_ok($$ select public.crm_converter_lead((select id from public.crm_leads where empresa = 'Empresa X')) $$,
  'Afiliada converte o lead');
select is((select etapa from public.crm_leads where empresa = 'Empresa X'), 'convertido', 'Lead convertido');
select is((select count(*)::int from public.crm_contatos where nome = 'Carla'), 1, 'Contato nasce na conversão');
select set_config('t.cliente', (select id::text from public.crm_clientes where nome = 'Empresa X'), true);
insert into public.crm_oportunidades (cliente_id, titulo, valor_mensal_centavos, etapa)
  select id, 'ITSM 25 usuários', 120000, 'ganha' from public.crm_clientes where nome = 'Empresa X';
select isnt((select fechada_em from public.crm_oportunidades where titulo = 'ITSM 25 usuários'), null,
  'Ganha marca a data de fechamento');
insert into public.crm_pedidos (cliente_id, valor_mensal_centavos, situacao)
  select id, 120000, 'ativo' from public.crm_clientes where nome = 'Empresa X';
select is((select ativado_em from public.crm_pedidos limit 1), current_date, 'Pedido ativo ganha data de ativação');
select is((public.crm_resumo() ->> 'mrr_centavos')::int, 120000, 'Resumo traz o MRR');
select is((select mrr_centavos::int from public.crm_desempenho()), 120000, 'Desempenho: só a própria linha');

-- Beto não enxerga nada da Ana nem consegue gravar no cliente dela
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000059c1","role":"authenticated"}', true);
select is((select count(*)::int from public.crm_clientes), 0, 'Outro afiliado não vê o cliente');
select throws_ok($$ insert into public.crm_posvenda (cliente_id, titulo)
  values (current_setting('t.cliente')::uuid, 'Reclamação') $$, '42501', null, 'Não grava no cliente de outro afiliado');

-- Quem não é afiliado nem operador não grava
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000059d1","role":"authenticated"}', true);
select throws_ok($$ insert into public.crm_leads (empresa) values ('Intruso') $$, '42501', null,
  'Sem afiliado: sem CRM');

-- Operador vê tudo e o desempenho de todos, com venda direta
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000059a1","role":"authenticated"}', true);
select is((select count(*)::int from public.crm_desempenho() where afiliado in ('Ana', 'Beto', 'Venda direta')), 3,
  'Operador vê todos os afiliados e a venda direta');

select * from finish();
rollback;
