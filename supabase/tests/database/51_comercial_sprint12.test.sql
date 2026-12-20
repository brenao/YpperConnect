-- Comercial (Sprint 12): faixas editaveis, pro rata e cancelamento pelo cliente.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(9);

create temp table hoje as select (now() at time zone 'America/Sao_Paulo')::date as d;
grant select on hoje to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000051a0', 'op@com51.com'),
  ('00000000-0000-0000-0000-0000000051a1', 'adm@com51.com');
insert into public.plataforma_admins (usuario_id) values ('00000000-0000-0000-0000-0000000051a0');

create temp table t as select
  public.checkout_criar_empresa('Com 51', 'com-51', '00000000-0000-0000-0000-0000000051a1',
                                'itsm_pro', 'mensal', 3, false, null) as emp;
grant select on t to authenticated;
select public.vincular_gateway((select emp from t), 'asaas', 'cus_51', 'sub_51');
select public.processar_evento_gateway('asaas', 'evt_51', 'pagamento_confirmado', jsonb_build_object(
  'assinatura', 'sub_51', 'fatura', 'pay_51', 'valor_centavos', 35700,
  'vencimento', (select d from hoje), 'metodo', 'pix'));

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- 1 e 2: pro rata so no aumento
select pg_temp.como('00000000-0000-0000-0000-0000000051a1');
select ok((public.pro_rata_troca((select emp from t), 'itsm_pro', 'mensal', 6, false)->>'valor_centavos')::int > 0,
          'Aumento de usuarios gera valor proporcional');
select is((public.pro_rata_troca((select emp from t), 'itsm_pro', 'mensal', 3, false)->>'valor_centavos')::int, 0,
          'Sem aumento, sem cobranca proporcional');

-- 3: proporcional nunca passa da diferenca cheia
select ok((public.pro_rata_troca((select emp from t), 'itsm_pro', 'mensal', 6, false)->>'valor_centavos')::int
          <= (public.pro_rata_troca((select emp from t), 'itsm_pro', 'mensal', 6, false)->>'valor_novo')::int
           - (public.pro_rata_troca((select emp from t), 'itsm_pro', 'mensal', 6, false)->>'valor_atual')::int,
          'Proporcional limitado a diferenca do ciclo');

-- 4: cliente nao edita faixas
select throws_ok($$select public.definir_faixas_preco('[{"ate":10,"desconto_pct":0},{"ate":null,"desconto_pct":10}]')$$,
                 '42501', null, 'Cliente nao edita faixas');

-- 5 e 6: operador edita, com validacao
select pg_temp.como('00000000-0000-0000-0000-0000000051a0');
select throws_ok($$select public.definir_faixas_preco('[{"ate":10,"desconto_pct":0},{"ate":5,"desconto_pct":5},{"ate":null,"desconto_pct":10}]')$$,
                 '22023', null, 'Limites precisam crescer');
select lives_ok($$select public.definir_faixas_preco('[{"ate":10,"desconto_pct":0},{"ate":30,"desconto_pct":10},{"ate":null,"desconto_pct":20}]')$$,
                'Operador grava faixas');
select is((select count(*)::int from public.faixas_preco), 3, 'Tres faixas gravadas');

-- 7 e 8: administrador da empresa cancela, com motivo
select pg_temp.como('00000000-0000-0000-0000-0000000051a1');
select ok((public.agendar_cancelamento((select emp from t), 'Caro demais')->>'encerra_em') is not null,
          'Administrador agenda o cancelamento');
reset role;
select is((select motivo_cancelamento from public.assinaturas where tenant_id = (select emp from t)),
          'Caro demais', 'Motivo registrado');

select * from finish();
rollback;
