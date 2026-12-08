-- Tabela de precos nova e plano gratis (ITSM Essencial, ate 2 analistas).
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

create temp table t as
select public.checkout_criar_empresa_gratis('Gratis 29', 'gratis-29', '00000000-0000-0000-0000-0000000029a1',
         '2026-11-02', '203.0.113.9', 'teste', '529.982.247-25') as tid;

-- 4 a 6: conta gratis ativa, sem teste, 2 analistas e sem valor
select is((select plano_codigo || '|' || status || '|' || usuarios_contratados || '|' || coalesce(teste_ate::text, '-')
             from public.assinaturas a, t where a.tenant_id = t.tid),
          'itsm_gratis|ativa|2|-', 'Conta gratis: ativa, sem teste, 2 analistas');
select is((select public.valor_mensal_assinatura(a.id) from public.assinaturas a, t where a.tenant_id = t.tid), 0,
          'Plano gratis nao gera cobranca');
select is((select count(*)::int from public.aceites_termos a, t where a.tenant_id = t.tid), 1,
          'Aceite dos termos registrado tambem no plano gratis');

-- 7: a situacao mostra o limite do plano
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

-- 11: um plano gratis por CPF/CNPJ
select throws_ok($$select public.checkout_criar_empresa_gratis('Outra', 'outra-gratis-29',
                     '00000000-0000-0000-0000-0000000029a4', '2026-11-02', null, null, '52998224725')$$,
                 '22023', 'Já existe uma conta grátis para este CPF/CNPJ.',
                 'Um plano gratis por CPF/CNPJ');

select * from finish();
rollback;
