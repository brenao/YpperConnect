-- Troca de plano pelo administrador da empresa.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000039aa', 'ana@alfa39.com'),  -- admin da Alfa
  ('00000000-0000-0000-0000-0000000039cc', 'caio@alfa39.com'); -- membro comum

-- Empresa que ja estava no plano gratis (como o checkout gratis gravava).
create temp table t as
select public.checkout_criar_empresa('Alfa', 'alfa39', '00000000-0000-0000-0000-0000000039aa',
         'itsm_essencial', 'mensal', 3, false, null, null, '2026-11-01', null, null, '11222333000181') as alfa;
update public.assinaturas set plano_codigo = 'itsm_gratis', usuarios_contratados = 2, status = 'ativa',
       teste_ate = null where tenant_id = (select alfa from t);
grant select on t to authenticated;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select alfa, '00000000-0000-0000-0000-0000000039cc', 'interno' from t;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

select pg_temp.como('00000000-0000-0000-0000-0000000039cc');
-- 1
select throws_ok(format('select public.alterar_plano_cliente(%L, %L, %L, 3, false, null, false)',
                        (select alfa from t), 'itsm_pro', 'mensal'),
                 '42501', 'Só o administrador da empresa muda o plano.', 'Membro comum nao muda o plano');

select pg_temp.como('00000000-0000-0000-0000-0000000039aa');
-- 2
select throws_ok(format('select public.alterar_plano_cliente(%L, %L, %L, 3, false, null, false)',
                        (select alfa from t), 'itsm_gratis', 'mensal'),
                 '22023', 'Plano inválido.', 'Nao volta para o gratis por aqui');
-- 3
select throws_ok(format('select public.alterar_plano_cliente(%L, %L, %L, 2, false, null, false)',
                        (select alfa from t), 'itsm_pro', 'mensal'),
                 '22023', null, 'Minimo de 3 usuarios');

create temp table sim as
select public.alterar_plano_cliente((select alfa from t), 'itsm_pro', 'mensal', 5, false, null, false) as r;
-- 4
select is((select (r->>'vinha_gratis')::boolean from sim), true, 'Sabe que vinha do gratis');
-- 5
select is((select (r->>'valor_ciclo_centavos')::int from sim),
          (select 5 * preco_mensal_centavos from public.planos where codigo = 'itsm_pro'),
          'Valor mensal = usuarios x preco');
-- 6
select is((select r->>'documento' from sim), '11222333000181', 'Usa o documento do cadastro');
-- 7
select is((select plano_codigo from public.assinaturas where tenant_id = (select alfa from t)),
          'itsm_gratis', 'Simulacao nao grava');

select public.alterar_plano_cliente((select alfa from t), 'itsm_pro', 'anual', 5, false, null, true);
-- 8
select is((select plano_codigo || '/' || ciclo || '/' || usuarios_contratados || '/' || status
             from public.assinaturas where tenant_id = (select alfa from t)),
          'itsm_pro/anual/5/ativa', 'Aplicado: plano, ciclo, usuarios e status ativa');
-- 9
select is((select (r->>'valor_ciclo_centavos')::int
             from (select public.alterar_plano_cliente((select alfa from t), 'itsm_pro', 'anual', 5, false, null, false) as r) x),
          (select 5 * 12 * least(preco_anual_centavos, preco_mensal_centavos) from public.planos where codigo = 'itsm_pro'),
          'Anual cobra 12 meses pelo preco anual');
-- 10
select throws_ok(format('select public.alterar_plano_cliente(%L, %L, %L, 5, false, %L, false)',
                        (select alfa from t), 'itsm_pro', 'mensal', '123'),
                 '22023', 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).', 'Documento invalido');

-- IA incluida no plano nao vira add-on cobrado a parte.
select public.alterar_plano_cliente((select alfa from t), 'suite_pro', 'mensal', 5, true, null, true);
-- 11
select is((select addon_ia from public.assinaturas where tenant_id = (select alfa from t)),
          not (select ia_incluida from public.planos where codigo = 'suite_pro'),
          'Add-on de IA so quando o plano nao inclui');

reset role;
update public.assinaturas set encerra_em = current_date + 10 where tenant_id = (select alfa from t);
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000039aa');
-- 12
select throws_ok(format('select public.alterar_plano_cliente(%L, %L, %L, 5, false, null, false)',
                        (select alfa from t), 'itsm_pro', 'mensal'),
                 '22023', null, 'Com cancelamento agendado, nao muda por aqui');

reset role;
update public.assinaturas set encerra_em = null, cortesia = true where tenant_id = (select alfa from t);
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000039aa');
-- 13
select throws_ok(format('select public.alterar_plano_cliente(%L, %L, %L, 5, false, null, false)',
                        (select alfa from t), 'itsm_pro', 'mensal'),
                 '22023', 'Assinatura de cortesia: fale com a equipe BeagleOne para mudar.', 'Cortesia nao muda por aqui');

select * from finish();
rollback;
