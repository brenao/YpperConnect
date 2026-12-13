-- Preco por faixa de usuarios (desconto progressivo por degrau).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(10);

-- 1: faixas cadastradas
select is((select string_agg(coalesce(ate::text, '+') || ':' || desconto_pct::int, ',' order by ordem)
             from public.faixas_preco),
          '10:0,25:8,50:15,+:22', 'Faixas 1-10, 11-25, 26-50 e 51+ com 0/8/15/22%');

-- 2 a 5: total por degrau (R$ 100 por usuario)
select is(app.total_por_faixas(10, 10000), 100000, '10 usuarios: preco cheio');
select is(app.total_por_faixas(11, 10000), 109200, '11o usuario com 8%');
select is(app.total_por_faixas(30, 10000), 280500, '30 usuarios: 10 cheios, 15 com 8%, 5 com 15%');
select is(app.total_por_faixas(60, 10000), 528500, '60 usuarios: as quatro faixas');

-- 6: quem contrata mais nunca paga menos
select is((select bool_and(app.total_por_faixas(n + 1, 8900) > app.total_por_faixas(n, 8900))
             from generate_series(3, 120) n), true, 'Total sempre cresce com mais usuarios');

-- 7 e 8: plano real, mensal e anual (ITSM Pro: 89 mensal, 74 anual)
select is(app.valor_mensal_calculado('itsm_pro', 'mensal', 30, false, 0), 249645,
          'ITSM Pro mensal, 30 usuarios');
select is(app.valor_mensal_calculado('itsm_pro', 'anual', 30, false, 0), 207570,
          'ITSM Pro anual, 30 usuarios');

-- 9: assinatura gravada usa a mesma conta
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000041a1', 'dono@faixa41.com');
create temp table t as
select public.checkout_criar_empresa('Faixa 41', 'faixa-41', '00000000-0000-0000-0000-0000000041a1',
         'itsm_pro', 'mensal', 30, false, null, null, '2026-11-02', null, null, '52998224725') as tid;
select is((select public.valor_mensal_assinatura(a.id) from public.assinaturas a, t where a.tenant_id = t.tid),
          249645, 'Assinatura de 30 usuarios cobra pelas faixas');

-- 10: a tabela de faixas e publica (pagina de contratacao)
set local role anon;
select is((select count(*)::int from public.faixas_preco), 4, 'Faixas visiveis sem login');

select * from finish();
rollback;
