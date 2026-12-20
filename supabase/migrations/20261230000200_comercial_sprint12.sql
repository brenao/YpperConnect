-- =====================================================================
-- Comercial (Sprint 12)
--   1. faixas de preço editáveis pelo operador;
--   2. cobrança proporcional (pro rata) no aumento de plano/usuários:
--      cobra só os dias que faltam do período já pago; redução vale no
--      próximo ciclo, sem devolução;
--   3. cancelamento pelo próprio administrador da empresa, com motivo.
-- =====================================================================

-- 1. Faixas -----------------------------------------------------------
create or replace function public.definir_faixas_preco(p_faixas jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_qtd integer := jsonb_array_length(coalesce(p_faixas, '[]'::jsonb));
  v_ant integer := 0;
  v_i integer;
  f jsonb;
begin
  perform app.exigir_admin_plataforma();
  if v_qtd < 1 or v_qtd > 8 then
    raise exception 'Informe de 1 a 8 faixas.' using errcode = '22023';
  end if;
  for v_i in 0 .. v_qtd - 1 loop
    f := p_faixas -> v_i;
    if (f ->> 'desconto_pct') is null or (f ->> 'desconto_pct')::numeric < 0
       or (f ->> 'desconto_pct')::numeric >= 100 then
      raise exception 'Desconto da faixa % deve ficar entre 0 e 99,99%%.', v_i + 1 using errcode = '22023';
    end if;
    if v_i < v_qtd - 1 then
      if (f ->> 'ate') is null or (f ->> 'ate')::int <= v_ant then
        raise exception 'O limite da faixa % deve ser maior que o da anterior.', v_i + 1 using errcode = '22023';
      end if;
      v_ant := (f ->> 'ate')::int;
    elsif (f ->> 'ate') is not null then
      raise exception 'A última faixa não tem limite (vale do último usuário em diante).' using errcode = '22023';
    end if;
  end loop;

  delete from public.faixas_preco where true;
  insert into public.faixas_preco (ordem, ate, desconto_pct)
  select (o - 1)::smallint + 1, nullif(x ->> 'ate', '')::int, (x ->> 'desconto_pct')::numeric
    from jsonb_array_elements(p_faixas) with ordinality as e(x, o);
end $$;
revoke all on function public.definir_faixas_preco(jsonb) from public, anon;
grant execute on function public.definir_faixas_preco(jsonb) to authenticated;

-- 2. Pro rata ---------------------------------------------------------
create table public.cobrancas_avulsas (
  id            uuid not null default app.uuid_v7(),
  tenant_id     uuid not null references public.tenants (id) on delete cascade,
  assinatura_id uuid not null references public.assinaturas (id),
  motivo        text not null check (motivo in ('pro_rata')),
  valor_centavos integer not null check (valor_centavos > 0),
  descricao     text not null,
  gateway       text,
  gateway_id    text,
  link          text,
  criado_em     timestamptz not null default now(),
  constraint pk_cobrancas_avulsas primary key (id)
);
create index ix_cobrancas_avulsas_tenant on public.cobrancas_avulsas (tenant_id, criado_em desc);
alter table public.cobrancas_avulsas enable row level security;
create policy cobrancas_avulsas_ler on public.cobrancas_avulsas for select to authenticated
  using (app.tem_permissao(tenant_id, 'cadastro.gerenciar') or app.eh_admin_plataforma());
grant select on public.cobrancas_avulsas to authenticated;

-- Valor proporcional de um aumento, sem gravar nada.
create or replace function public.pro_rata_troca(
  p_tenant uuid, p_plano text, p_ciclo text, p_usuarios integer, p_addon_ia boolean)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  a public.assinaturas;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_mult integer := case p_ciclo when 'anual' then 12 else 1 end;
  v_cupom numeric := 0;
  v_atual integer;
  v_novo integer;
  v_ini date;
  v_total integer;
  v_rest integer;
begin
  if not (app.tem_permissao(p_tenant, 'cadastro.gerenciar') or app.eh_admin_plataforma()) then
    raise exception 'Só o administrador da empresa.' using errcode = '42501';
  end if;
  select * into a from public.assinaturas where tenant_id = p_tenant and status <> 'cancelada';
  if a.id is null or a.status <> 'ativa' or a.cortesia or a.gateway_assinatura_id is null
     or a.ciclo <> p_ciclo or a.periodo_fim is null or a.periodo_fim <= v_hoje then
    return jsonb_build_object('valor_centavos', 0);
  end if;
  if a.desconto_pct > 0 and (a.desconto_ate is null or v_hoje < a.desconto_ate) then
    v_cupom := a.desconto_pct;
  end if;
  v_atual := app.valor_mensal_calculado(a.plano_codigo, a.ciclo, a.usuarios_contratados, a.addon_ia, v_cupom) * v_mult;
  v_novo := app.valor_mensal_calculado(p_plano, p_ciclo, p_usuarios, p_addon_ia, v_cupom) * v_mult;
  if v_novo is null or v_novo <= v_atual then
    return jsonb_build_object('valor_centavos', 0, 'valor_atual', v_atual, 'valor_novo', v_novo);
  end if;
  v_ini := coalesce(a.periodo_inicio, a.periodo_fim - case p_ciclo when 'anual' then 365 else 30 end);
  v_total := greatest(a.periodo_fim - v_ini, 1);
  v_rest := least(a.periodo_fim - v_hoje, v_total);
  return jsonb_build_object(
    'valor_centavos', round((v_novo - v_atual) * v_rest::numeric / v_total)::int,
    'dias_restantes', v_rest,
    'dias_ciclo', v_total,
    'valor_atual', v_atual,
    'valor_novo', v_novo,
    'periodo_fim', a.periodo_fim);
end $$;
revoke all on function public.pro_rata_troca(uuid, text, text, integer, boolean) from public, anon;
grant execute on function public.pro_rata_troca(uuid, text, text, integer, boolean) to authenticated;

-- 3. Cancelamento pelo cliente ----------------------------------------
alter table public.assinaturas add column if not exists motivo_cancelamento text
  check (char_length(motivo_cancelamento) <= 1000);

drop function if exists public.agendar_cancelamento(uuid);
create function public.agendar_cancelamento(p_tenant uuid, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.assinaturas;
  v_operador boolean := app.eh_admin_plataforma();
begin
  if not (v_operador or app.tem_permissao(p_tenant, 'cadastro.gerenciar')) then
    raise exception 'Só o administrador da empresa pode cancelar.' using errcode = '42501';
  end if;

  select * into a from public.assinaturas where tenant_id = p_tenant and status <> 'cancelada';
  if a.id is null then
    raise exception 'Empresa sem assinatura vigente.' using errcode = 'P0002';
  end if;
  if a.cortesia and not v_operador then
    raise exception 'Assinatura de cortesia: fale com a equipe BeagleOne.' using errcode = '22023';
  end if;

  if a.encerra_em is null then
    update public.assinaturas
       set encerra_em = app.fim_do_acesso(a), cancelada_em = now(),
           motivo_cancelamento = nullif(trim(left(coalesce(p_motivo, ''), 1000)), '')
     where id = a.id
    returning * into a;
  end if;

  return jsonb_build_object('encerra_em', a.encerra_em, 'gateway', a.gateway,
                            'gateway_assinatura_id', a.gateway_assinatura_id);
end $$;
revoke all on function public.agendar_cancelamento(uuid, text) from public, anon;
grant execute on function public.agendar_cancelamento(uuid, text) to authenticated;
