-- =====================================================================
-- Troca de plano pelo proprio cliente (administrador da empresa)
--
-- Do gratis para um plano pago, ou entre planos pagos: plano, ciclo,
-- quantidade de usuarios e add-on de IA. Duas fases, para o gateway
-- nunca ficar diferente do banco:
--   1. p_aplicar = false: confere tudo e devolve o valor e os dados de
--      cobranca, sem gravar;
--   2. a aplicacao acerta o gateway (cria ou atualiza a assinatura);
--   3. p_aplicar = true: grava.
-- Voltar para o gratis nao e por aqui (e cancelamento, no fim do periodo).
-- =====================================================================

-- Mesmo calculo de valor_mensal_assinatura, para um plano ainda nao gravado.
create or replace function app.valor_mensal_calculado(
  p_plano text, p_ciclo text, p_qtd integer, p_addon boolean, p_cupom numeric)
returns integer
language sql stable security definer set search_path = '' as $$
  with x as (
    select p.preco_mensal_centavos
             + case when p_addon and not p.ia_incluida
                    then (select preco_mensal_centavos from public.planos_addons where codigo = 'ia')
                    else 0 end as mensal,
           p.preco_anual_centavos
             + case when p_addon and not p.ia_incluida
                    then (select preco_anual_centavos from public.planos_addons where codigo = 'ia')
                    else 0 end as anual
      from public.planos p where p.codigo = p_plano
  )
  select case
           when p_ciclo = 'anual' and p_qtd * mensal * (100 - p_cupom) / 100 >= p_qtd * anual
             then p_qtd * anual
           else round(p_qtd * mensal * (100 - p_cupom) / 100)::int
         end
    from x
$$;
revoke all on function app.valor_mensal_calculado(text, text, integer, boolean, numeric)
  from public, anon, authenticated;

create or replace function public.alterar_plano_cliente(
  p_tenant uuid, p_plano text, p_ciclo text, p_usuarios integer, p_addon_ia boolean,
  p_documento text, p_aplicar boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.assinaturas;
  p public.planos;
  v_atual public.planos;
  v_pagantes integer;
  v_minimo integer;
  v_doc text := nullif(regexp_replace(coalesce(p_documento, ''), '\D', '', 'g'), '');
  v_cupom numeric := 0;
  v_valor integer;
  v_empresa text;
begin
  if not app.tem_permissao(p_tenant, 'cadastro.gerenciar') then
    raise exception 'Só o administrador da empresa muda o plano.' using errcode = '42501';
  end if;

  select * into a from public.assinaturas
   where tenant_id = p_tenant and status <> 'cancelada'
   for update;
  if a.id is null then
    raise exception 'Empresa sem assinatura vigente.' using errcode = 'P0002';
  end if;
  if a.cortesia then
    raise exception 'Assinatura de cortesia: fale com a equipe BeagleOne para mudar.' using errcode = '22023';
  end if;
  if a.encerra_em is not null then
    raise exception 'Há um cancelamento agendado. Fale com a equipe BeagleOne para desfazer e mudar de plano.'
      using errcode = '22023';
  end if;

  select * into p from public.planos where codigo = p_plano and ativo;
  if p.codigo is null or p.preco_mensal_centavos <= 0 then
    raise exception 'Plano inválido.' using errcode = '22023';
  end if;
  if p_ciclo not in ('mensal', 'anual') then
    raise exception 'Ciclo inválido.' using errcode = '22023';
  end if;

  v_pagantes := public.usuarios_pagantes(p_tenant);
  v_minimo := greatest(3, v_pagantes);
  if p_usuarios is null or p_usuarios < v_minimo or p_usuarios > 9999 then
    raise exception 'Contrate pelo menos % usuários (a empresa já tem % pagantes).', v_minimo, v_pagantes
      using errcode = '22023';
  end if;

  if v_doc is not null and length(v_doc) not in (11, 14) then
    raise exception 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).' using errcode = '22023';
  end if;
  v_doc := coalesce(v_doc, a.documento_cliente);
  if v_doc is null then
    raise exception 'Informe o CPF ou CNPJ para a cobrança.' using errcode = '22023';
  end if;

  select * into v_atual from public.planos where codigo = a.plano_codigo;
  if a.desconto_pct > 0
     and (a.desconto_ate is null or (now() at time zone 'America/Sao_Paulo')::date < a.desconto_ate) then
    v_cupom := a.desconto_pct;
  end if;
  v_valor := app.valor_mensal_calculado(p.codigo, p_ciclo, p_usuarios, p_addon_ia, v_cupom)
             * case p_ciclo when 'anual' then 12 else 1 end;
  select nome into v_empresa from public.tenants where id = p_tenant;

  if p_aplicar then
    update public.assinaturas set
      plano_codigo = p.codigo,
      ciclo = p_ciclo,
      usuarios_contratados = p_usuarios,
      addon_ia = p_addon_ia and not p.ia_incluida,
      documento_cliente = v_doc,
      -- Do gratis para o pago: passa a valer na hora; a primeira cobrança
      -- confirma o período (como em qualquer pagamento).
      status = case when v_atual.preco_mensal_centavos = 0 then 'ativa' else a.status end,
      periodo_inicio = case when v_atual.preco_mensal_centavos = 0 then null else a.periodo_inicio end,
      periodo_fim = case when v_atual.preco_mensal_centavos = 0 then null else a.periodo_fim end
     where id = a.id;
  end if;

  return jsonb_build_object(
    'assinatura_id', a.id,
    'plano_nome', p.nome,
    'valor_ciclo_centavos', v_valor,
    'ciclo', p_ciclo,
    'ciclo_mudou', a.ciclo <> p_ciclo,
    'vinha_gratis', v_atual.preco_mensal_centavos = 0,
    'status', a.status,
    'teste_ate', a.teste_ate,
    'periodo_fim', a.periodo_fim,
    'gateway_cliente_id', a.gateway_cliente_id,
    'gateway_assinatura_id', a.gateway_assinatura_id,
    'documento', v_doc,
    'empresa', v_empresa,
    'minimo_usuarios', v_minimo,
    'desconto_pct', v_cupom
  );
end $$;
revoke all on function public.alterar_plano_cliente(uuid, text, text, integer, boolean, text, boolean)
  from public, anon;
grant execute on function public.alterar_plano_cliente(uuid, text, text, integer, boolean, text, boolean)
  to authenticated;
