-- =====================================================================
-- Sprint 0 (dez/2026): tabela de precos nova e plano gratis
--
--   - precos mensais novos; o anual e recalculado pela regra de sempre
--     (dias gratis por ano, parametros_comerciais);
--   - plano "ITSM Gratis": ITSM Essencial, sem IA, para ate 2 analistas,
--     sem prazo e sem cobranca. Um por CPF/CNPJ;
--   - limite de analistas: o gatilho que ja existe (usuarios_contratados)
--     recusa o 3o pagante, agora com a mensagem do plano gratis.
--
-- Atencao: assinaturas pagas ja existentes passam a valer pelo preco novo
-- (valor_mensal_assinatura le o catalogo), e a rotina diaria atualiza o
-- valor no gateway.
-- =====================================================================

-- Precos novos (centavos, por usuario/mes no mensal)
update public.planos set preco_mensal_centavos = case codigo
    when 'itsm_essencial'     then 5900
    when 'itsm_pro'           then 8900
    when 'projetos_essencial' then 4900
    when 'projetos_pro'       then 7900
    when 'suite_essencial'    then 8900
    when 'suite_pro'          then 11900
    else preco_mensal_centavos end;
update public.planos_addons set preco_mensal_centavos = 3900 where codigo = 'ia';
select app.recalcular_precos_anuais();

-- Limite de usuarios pagantes por plano (nulo = sem limite)
alter table public.planos add column max_usuarios integer check (max_usuarios > 0);
comment on column public.planos.max_usuarios is
  'Maximo de usuarios pagantes do plano. Nulo = sem limite (planos pagos).';

insert into public.planos (codigo, nome, modulo, nivel, preco_anual_centavos, preco_mensal_centavos,
                           ia_incluida, ordem, max_usuarios)
values ('itsm_gratis', 'ITSM Grátis', 'itsm', 'essencial', 0, 0, false, 0, 2);

-- O minimo de 3 usuarios vale para os planos pagos; o gratis tem 2.
alter table public.assinaturas drop constraint assinaturas_usuarios_contratados_check;
alter table public.assinaturas add constraint assinaturas_usuarios_contratados_check
  check (usuarios_contratados >= 1);

-- ---------------------------------------------------------------------
-- Limite de pagantes: mesma funcao de 20261010000100 (o gatilho ja barra
-- quem passa de usuarios_contratados), com a mensagem do plano gratis.
-- ---------------------------------------------------------------------
create or replace function app.conferir_limite_pagantes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_contratados integer;
  v_max         integer;
  v_outros      integer;
begin
  if not app.eh_pagante(new) then return new; end if;
  if tg_op = 'UPDATE' and app.eh_pagante(old) then return new; end if;

  select a.usuarios_contratados, p.max_usuarios into v_contratados, v_max
    from public.assinaturas a join public.planos p on p.codigo = a.plano_codigo
   where a.tenant_id = new.tenant_id and a.status <> 'cancelada';
  if v_contratados is null then return new; end if;

  select count(*) into v_outros
    from public.tenant_membros m
   where m.tenant_id = new.tenant_id and m.usuario_id <> new.usuario_id and app.eh_pagante(m);

  if v_outros + 1 > v_contratados then
    if v_max is not null then
      raise exception 'O plano grátis permite até % analistas. Para incluir mais, mude de plano.', v_max
        using errcode = 'P0001', hint = 'limite_pagantes';
    end if;
    raise exception 'Limite de usuarios pagantes do plano atingido (% de %).', v_outros, v_contratados
      using errcode = 'P0001', hint = 'limite_pagantes';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Conta gratis: mesma criacao de empresa do checkout (com o aceite dos
-- termos), sem cupom, sem indicacao e sem cobranca.
-- ---------------------------------------------------------------------
create or replace function public.checkout_criar_empresa_gratis(
  p_nome text, p_slug text, p_admin uuid,
  p_versao_termos text default null, p_ip text default null, p_user_agent text default null,
  p_documento text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
  v_doc    text := nullif(regexp_replace(coalesce(p_documento, ''), '\D', '', 'g'), '');
begin
  if v_doc is null then
    raise exception 'Informe o CPF ou CNPJ.' using errcode = '22023';
  end if;
  if exists (select 1 from public.assinaturas
              where plano_codigo = 'itsm_gratis' and documento_cliente = v_doc
                and status <> 'cancelada') then
    raise exception 'Já existe uma conta grátis para este CPF/CNPJ.' using errcode = '22023';
  end if;

  v_tenant := public.checkout_criar_empresa(p_nome, p_slug, p_admin, 'itsm_gratis', 'mensal', 3,
                                            false, null, null, p_versao_termos, p_ip, p_user_agent,
                                            v_doc);
  update public.assinaturas
     set usuarios_contratados = 2, status = 'ativa', teste_ate = null,
         periodo_inicio = (now() at time zone 'America/Sao_Paulo')::date
   where tenant_id = v_tenant;
  return v_tenant;
end $$;

revoke all on function public.checkout_criar_empresa_gratis(text, text, uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.checkout_criar_empresa_gratis(text, text, uuid, text, text, text, text)
  to service_role;

-- ---------------------------------------------------------------------
-- Situacao da assinatura: mesma funcao de 20261102000100, com o limite
-- do plano (a tela de assinatura mostra "x de 2 analistas").
-- ---------------------------------------------------------------------
create or replace function public.situacao_assinatura(p_tenant uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  p record;
begin
  if auth.uid() is not null
     and p_tenant not in (select app.tenants_do_usuario())
     and not app.eh_admin_plataforma() then
    raise exception 'Sem acesso a esta empresa.' using errcode = '42501';
  end if;

  select * into a from public.assinaturas where tenant_id = p_tenant and status <> 'cancelada';
  if a.id is null then
    return jsonb_build_object('status', 'sem_assinatura', 'acesso', 'bloqueado',
                              'modulos', '[]'::jsonb, 'ia', false);
  end if;
  select * into p from public.planos where codigo = a.plano_codigo;

  return jsonb_build_object(
    'status', a.status,
    'plano', a.plano_codigo,
    'nivel', p.nivel,
    'cortesia', a.cortesia,
    'modulos', case p.modulo when 'suite' then '["itsm","projetos"]'::jsonb
                             else jsonb_build_array(p.modulo) end,
    'ia', p.ia_incluida or a.addon_ia,
    'usuarios_contratados', a.usuarios_contratados,
    'usuarios_pagantes', public.usuarios_pagantes(p_tenant),
    'max_usuarios', p.max_usuarios,
    'teste_ate', a.teste_ate,
    'periodo_fim', a.periodo_fim,
    'encerra_em', a.encerra_em,
    'acesso', case
      when a.status = 'teste' and a.teste_ate < (now() at time zone 'America/Sao_Paulo')::date
        then 'bloqueado'
      when a.status in ('teste','ativa') then 'total'
      when a.status = 'inadimplente' then 'total_com_aviso'
      when a.status = 'somente_leitura' then 'somente_leitura'
      else 'bloqueado' end);
end $$;
