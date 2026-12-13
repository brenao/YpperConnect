-- Tabela de precos e plano gratis (encerrado para novas contas em dez/2026).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(11);

-- 1 a 3: precos novos, com o anual pela regra dos dias gratis
select is((select preco_mensal_centavos || '|' || preco_anual_centavos from public.planos where codigo = 'suite_pro'),
          '11900|9900', 'Suite Pro: R$ 119 no mensal e R$ 99 no anual');
select is((select string_agg(codigo || '=' || preco_anual_centavos, ',' order by ordem) from public.planos
            where codigo in ('itsm_essencial','itsm_pro','projetos_essencial','projetos_pro','suite_essencial')),
          'itsm_essencial=4900,itsm_pro=7400,projetos_essencial=4100,projetos_pro=6600,suite_essencial=7400',
          'Anuais da tabela nova');
select is((select preco_mensal_centavos || '|' || preco_anual_centavos from public.planos_addons where codigo = 'ia'),
          '3900|3300', 'IA avulsa: R$ 39 no mensal e R$ 33 no anual');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000029a1', 'dono@gratis29.com'),
  ('00000000-0000-0000-0000-0000000029a2', 'segundo@gratis29.com'),
  ('00000000-0000-0000-0000-0000000029a3', 'terceiro@gratis29.com'),
  ('00000000-0000-0000-0000-0000000029a4', 'outro@gratis29.com');

-- 4: conta gratis nova e recusada (plano encerrado em dez/2026)
select throws_ok($$select public.checkout_criar_empresa_gratis('Gratis 29', 'gratis-29',
                     '00000000-0000-0000-0000-0000000029a1', '2026-11-02', null, null, '52998224725')$$,
                 '22023', 'O plano grátis foi encerrado. Comece pelo teste grátis de um plano pago.',
                 'Plano gratis nao aceita conta nova');

-- Conta que ja estava no gratis antes do encerramento (como o checkout gratis gravava).
create temp table t as
select public.checkout_criar_empresa('Gratis 29', 'gratis-29', '00000000-0000-0000-0000-0000000029a1',
         'itsm_essencial', 'mensal', 3, false, null, null, '2026-11-02', null, null, '52998224725') as tid;
update public.assinaturas set plano_codigo = 'itsm_gratis', usuarios_contratados = 2, status = 'ativa',
       teste_ate = null where tenant_id = (select tid from t);

-- 5 a 7: plano fora do catalogo; a conta antiga segue sem cobranca e com o limite
select is((select ativo from public.planos where codigo = 'itsm_gratis'), false,
          'Plano gratis fora do catalogo');
select is((select public.valor_mensal_assinatura(a.id) from public.assinaturas a, t where a.tenant_id = t.tid), 0,
          'Conta gratis antiga nao gera cobranca');
select is((public.situacao_assinatura((select tid from t))->>'max_usuarios')::int, 2,
          'Situacao informa o limite de 2 analistas');

-- 8: o segundo analista entra
select lives_ok($$insert into public.tenant_membros (tenant_id, usuario_id, tipo, admin)
                  values ((select tid from t), '00000000-0000-0000-0000-0000000029a2', 'interno', true)$$,
                'Segundo analista entra no plano gratis');

-- 9: o terceiro e recusado
select throws_ok($$insert into public.tenant_membros (tenant_id, usuario_id, tipo, admin)
                   values ((select tid from t), '00000000-0000-0000-0000-0000000029a3', 'interno', true)$$,
                 'P0001', 'O plano grátis permite até 2 analistas. Para incluir mais, mude de plano.',
                 'Terceiro analista e recusado');

-- 10: quem so abre chamado continua entrando
select lives_ok($$insert into public.tenant_membros (tenant_id, usuario_id, tipo, admin, ativo)
                  values ((select tid from t), '00000000-0000-0000-0000-0000000029a3', 'interno', false, true)$$,
                'Solicitante entra sem limite');

-- 11: teste gratis padrao para quem entra
select is((select dias_teste from public.parametros_comerciais) > 0, true, 'Teste gratis configurado');

select * from finish();
rollback;
