-- =====================================================================
-- Preco por faixa de usuarios e fim do plano gratis (dez/2026)
--
--   - faixas de usuarios pagantes com desconto progressivo POR DEGRAU:
--     do 1o ao 10o usuario, preco cheio; do 11o ao 25o, -8%; do 26o ao
--     50o, -15%; do 51o em diante, -22%. Quem contrata mais nunca paga
--     menos no total. Vale para o plano e para o add-on de IA, no mensal
--     e no anual;
--   - o preco por usuario de cada faixa e arredondado em centavos;
--   - cupom de parceiro: continua sobre o mensal e nao soma com o anual
--     (vale o menor dos dois, como antes);
--   - plano gratis encerrado para novas contas. Quem ja esta nele segue
--     como esta e pode mudar para um plano pago pela tela Assinatura.
--     Entrada de cliente novo: teste gratis (parametros_comerciais).
-- =====================================================================

create table public.faixas_preco (
  ordem        smallint primary key,
  ate          integer check (ate is null or ate > 0),
  desconto_pct numeric(5,2) not null check (desconto_pct >= 0 and desconto_pct < 100)
);
comment on table public.faixas_preco is
  'Faixas de usuarios pagantes. ate = ultimo usuario da faixa (nulo = sem limite, so a ultima). Desconto por degrau.';

insert into public.faixas_preco (ordem, ate, desconto_pct) values
  (1, 10, 0), (2, 25, 8), (3, 50, 15), (4, null, 22);

alter table public.faixas_preco enable row level security;
create policy faixas_preco_leitura on public.faixas_preco for select to anon, authenticated using (true);
grant select on public.faixas_preco to anon, authenticated;

-- Total de p_qtd usuarios a p_unit centavos cada, com o desconto de cada degrau.
create or replace function app.total_por_faixas(p_qtd integer, p_unit integer) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(
           greatest(0, least(p_qtd, coalesce(f.ate, p_qtd)) - coalesce(f.anterior, 0))
           * round(p_unit * (100 - f.desconto_pct) / 100)
         ), 0)::int
    from (select ate, desconto_pct, lag(ate) over (order by ordem) as anterior
            from public.faixas_preco) f
$$;
revoke all on function app.total_por_faixas(integer, integer) from public, anon, authenticated;

-- Mesmo contrato de 20261219000100, agora com as faixas.
create or replace function app.valor_mensal_calculado(
  p_plano text, p_ciclo text, p_qtd integer, p_addon boolean, p_cupom numeric)
returns integer
language sql stable security definer set search_path = '' as $$
  with u as (
    select p.preco_mensal_centavos
             + case when p_addon and not p.ia_incluida
                    then (select preco_mensal_centavos from public.planos_addons where codigo = 'ia')
                    else 0 end as mensal,
           p.preco_anual_centavos
             + case when p_addon and not p.ia_incluida
                    then (select preco_anual_centavos from public.planos_addons where codigo = 'ia')
                    else 0 end as anual
      from public.planos p where p.codigo = p_plano
  ), x as (
    select app.total_por_faixas(p_qtd, mensal) as mensal, app.total_por_faixas(p_qtd, anual) as anual
      from u
  )
  select case
           when p_ciclo = 'anual' and mensal * (100 - p_cupom) / 100 >= anual then anual
           else round(mensal * (100 - p_cupom) / 100)::int
         end
    from x
$$;
revoke all on function app.valor_mensal_calculado(text, text, integer, boolean, numeric)
  from public, anon, authenticated;

-- Valor da assinatura gravada: a mesma conta, com o cupom ainda vigente.
create or replace function public.valor_mensal_assinatura(p_assinatura uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select app.valor_mensal_calculado(
           a.plano_codigo, a.ciclo, a.usuarios_contratados, a.addon_ia,
           case when a.desconto_pct > 0
                 and (a.desconto_ate is null
                      or (now() at time zone 'America/Sao_Paulo')::date < a.desconto_ate)
                then a.desconto_pct else 0 end)
    from public.assinaturas a
   where a.id = p_assinatura
$$;

-- ---------------------------------------------------------------------
-- Fim do plano gratis para novas contas
-- ---------------------------------------------------------------------
update public.planos set ativo = false where codigo = 'itsm_gratis';

create or replace function public.checkout_criar_empresa_gratis(
  p_nome text, p_slug text, p_admin uuid,
  p_versao_termos text default null, p_ip text default null, p_user_agent text default null,
  p_documento text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'O plano grátis foi encerrado. Comece pelo teste grátis de um plano pago.'
    using errcode = '22023';
end $$;

-- Teste gratis para quem entra: garante o padrao de 14 dias se estiver zerado.
update public.parametros_comerciais set dias_teste = 14 where coalesce(dias_teste, 0) <= 0;
