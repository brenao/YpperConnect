-- =====================================================================
-- Gestao de mudancas (ITIL 4: habilitacao de mudancas)
--
-- Regras de produto:
--   - tipos: padrao (pre-aprovada, risco baixo, nao passa por CAB),
--     normal (todos os aprovadores aprovam) e emergencial (basta um);
--   - fluxo: rascunho -> em_aprovacao -> aprovada | rejeitada
--            aprovada -> em_execucao -> concluida | falhou
--            rascunho, em_aprovacao, aprovada, rejeitada -> cancelada
--     rejeitada volta a ser editada e reenviada;
--   - para enviar: plano de implantacao, plano de retorno e janela
--     (inicio e fim previstos); normal e emergencial pedem aprovadores;
--   - o conteudo so muda em rascunho ou rejeitada. Depois disso, so as
--     funcoes de fluxo mudam o status (com historico imutavel);
--   - quem cria e edita: a TI (administrador ou membro de equipe).
--     Quem le: os membros internos. Cliente externo nao ve mudancas;
--   - aprovador e qualquer membro interno escolhido; so ele decide o
--     proprio voto, e rejeitar exige comentario;
--   - mudanca liga-se a chamados (incidentes, problemas, requisicoes).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Numeracao por empresa (MUD-1000, MUD-1001...)
-- ---------------------------------------------------------------------
create table public.mudanca_numeracao (
  tenant_id  uuid primary key references public.tenants (id) on delete cascade,
  proximo    bigint not null default 1000
);
revoke all on public.mudanca_numeracao from anon, authenticated;
alter table public.mudanca_numeracao enable row level security;

create or replace function app.proximo_numero_mudanca(p_tenant uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_numero bigint;
begin
  insert into public.mudanca_numeracao (tenant_id) values (p_tenant)
  on conflict (tenant_id) do nothing;
  update public.mudanca_numeracao
     set proximo = proximo + 1
   where tenant_id = p_tenant
  returning proximo - 1 into v_numero;
  return v_numero;
end $$;
revoke all on function app.proximo_numero_mudanca(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Mudancas
-- ---------------------------------------------------------------------
create table public.mudancas (
  id                 uuid not null default app.uuid_v7(),
  tenant_id          uuid not null default app.tenant_corrente()
                     references public.tenants (id) on delete cascade,
  numero             bigint not null,
  codigo             text generated always as ('MUD-' || numero::text) stored,
  titulo             text not null check (length(trim(titulo)) between 3 and 200),
  descricao          text not null check (length(trim(descricao)) between 3 and 10000),
  tipo               text not null default 'normal'
                     check (tipo in ('padrao', 'normal', 'emergencial')),
  risco              text not null default 'medio' check (risco in ('baixo', 'medio', 'alto')),
  impacto            text not null default 'medio' check (impacto in ('alto', 'medio', 'baixo')),
  sistema_id         uuid,
  servico_id         uuid,
  solicitante_id     uuid not null default auth.uid(),
  responsavel_id     uuid,
  equipe_id          uuid,
  plano_implantacao  text check (length(plano_implantacao) <= 20000),
  plano_retorno      text check (length(plano_retorno) <= 20000),
  plano_teste        text check (length(plano_teste) <= 20000),
  inicio_previsto    timestamptz,
  fim_previsto       timestamptz,
  inicio_real        timestamptz,
  fim_real           timestamptz,
  status             text not null default 'rascunho'
                     check (status in ('rascunho', 'em_aprovacao', 'aprovada', 'rejeitada',
                                       'em_execucao', 'concluida', 'falhou', 'cancelada')),
  resultado          text check (length(resultado) <= 10000),
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  excluido_em        timestamptz,
  excluido_por       uuid,
  constraint pk_mudancas primary key (id),
  constraint uq_mudancas_tenant_id unique (tenant_id, id),
  constraint uq_mudancas_numero unique (tenant_id, numero),
  constraint ck_mudancas_janela check (fim_previsto is null or inicio_previsto is null
                                       or fim_previsto > inicio_previsto),
  constraint ck_mudancas_padrao check (tipo <> 'padrao' or risco = 'baixo'),
  constraint fk_mudancas_sistema foreign key (tenant_id, sistema_id)
    references public.sistemas (tenant_id, id),
  constraint fk_mudancas_servico foreign key (tenant_id, servico_id)
    references public.servicos (tenant_id, id),
  constraint fk_mudancas_solicitante foreign key (tenant_id, solicitante_id)
    references public.tenant_membros (tenant_id, usuario_id),
  constraint fk_mudancas_responsavel foreign key (tenant_id, responsavel_id)
    references public.tenant_membros (tenant_id, usuario_id),
  constraint fk_mudancas_equipe foreign key (tenant_id, equipe_id)
    references public.equipes (tenant_id, id)
);

create index ix_mudancas_status on public.mudancas (tenant_id, status, inicio_previsto);
create index ix_mudancas_sistema on public.mudancas (tenant_id, sistema_id, inicio_previsto);

create or replace function app.numerar_mudanca() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.numero := app.proximo_numero_mudanca(new.tenant_id);
  return new;
end $$;

create trigger tg_mudancas_numerar before insert on public.mudancas
  for each row execute function app.numerar_mudanca();
create trigger tg_mudancas_atualizado before update on public.mudancas
  for each row execute function app.tocar_atualizado_em();
create trigger tg_mudancas_auditoria after insert or update on public.mudancas
  for each row execute function app.auditar();
create trigger tg_mudancas_sem_exclusao_fisica before delete on public.mudancas
  for each row execute function app.bloquear_exclusao_fisica();

-- ---------------------------------------------------------------------
-- 3. Aprovadores, chamados ligados e historico
-- ---------------------------------------------------------------------
create table public.mudanca_aprovadores (
  tenant_id    uuid not null,
  mudanca_id   uuid not null,
  usuario_id   uuid not null,
  decisao      text not null default 'pendente'
               check (decisao in ('pendente', 'aprovada', 'rejeitada')),
  comentario   text check (length(comentario) <= 2000),
  decidido_em  timestamptz,
  criado_em    timestamptz not null default now(),
  constraint pk_mudanca_aprovadores primary key (mudanca_id, usuario_id),
  constraint fk_aprovadores_mudanca foreign key (tenant_id, mudanca_id)
    references public.mudancas (tenant_id, id) on delete cascade,
  constraint fk_aprovadores_usuario foreign key (tenant_id, usuario_id)
    references public.tenant_membros (tenant_id, usuario_id)
);
create index ix_aprovadores_usuario on public.mudanca_aprovadores (tenant_id, usuario_id, decisao);

create table public.mudanca_chamados (
  tenant_id   uuid not null,
  mudanca_id  uuid not null,
  chamado_id  uuid not null,
  criado_em   timestamptz not null default now(),
  constraint pk_mudanca_chamados primary key (mudanca_id, chamado_id),
  constraint fk_mudanca_chamados_mudanca foreign key (tenant_id, mudanca_id)
    references public.mudancas (tenant_id, id) on delete cascade,
  constraint fk_mudanca_chamados_chamado foreign key (tenant_id, chamado_id)
    references public.chamados (tenant_id, id)
);
create index ix_mudanca_chamados_chamado on public.mudanca_chamados (tenant_id, chamado_id);

create table public.mudanca_historico (
  id          uuid not null default app.uuid_v7(),
  tenant_id   uuid not null,
  mudanca_id  uuid not null,
  autor_id    uuid,
  evento      text not null,
  detalhe     text,
  criado_em   timestamptz not null default now(),
  constraint pk_mudanca_historico primary key (id),
  constraint fk_mudanca_historico_mudanca foreign key (tenant_id, mudanca_id)
    references public.mudancas (tenant_id, id)
);
create index ix_mudanca_historico on public.mudanca_historico (tenant_id, mudanca_id, criado_em);

create trigger tg_mudanca_historico_imutavel before update or delete on public.mudanca_historico
  for each row execute function app.bloquear_alteracao();

-- Criacao entra no historico.
create or replace function app.historico_mudanca_criada() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.mudanca_historico (tenant_id, mudanca_id, autor_id, evento)
  values (new.tenant_id, new.id, auth.uid(), 'criada');
  return new;
end $$;
create trigger tg_mudancas_historico_criacao after insert on public.mudancas
  for each row execute function app.historico_mudanca_criada();

-- ---------------------------------------------------------------------
-- 4. Seguranca
-- ---------------------------------------------------------------------
revoke all on public.mudancas, public.mudanca_aprovadores, public.mudanca_chamados,
  public.mudanca_historico from anon;
alter table public.mudancas            enable row level security;
alter table public.mudanca_aprovadores enable row level security;
alter table public.mudanca_chamados    enable row level security;
alter table public.mudanca_historico   enable row level security;

-- Status, numero e datas reais so pelas funcoes de fluxo.
revoke update on public.mudancas from authenticated;
grant update (titulo, descricao, tipo, risco, impacto, sistema_id, servico_id, responsavel_id,
              equipe_id, plano_implantacao, plano_retorno, plano_teste, inicio_previsto,
              fim_previsto)
  on public.mudancas to authenticated;
revoke update on public.mudanca_aprovadores, public.mudanca_chamados from authenticated;
revoke insert, update, delete on public.mudanca_historico from authenticated;

create policy mudancas_ler on public.mudancas for select to authenticated
  using (app.eh_interno(tenant_id) and excluido_em is null);
create policy mudancas_incluir on public.mudancas for insert to authenticated
  with check (app.eh_ti(tenant_id) and solicitante_id = (select auth.uid())
              and status = 'rascunho');
create policy mudancas_alterar on public.mudancas for update to authenticated
  using (app.eh_ti(tenant_id) and status in ('rascunho', 'rejeitada') and excluido_em is null)
  with check (app.eh_ti(tenant_id));

create policy aprovadores_ler on public.mudanca_aprovadores for select to authenticated
  using (app.eh_interno(tenant_id));
create policy aprovadores_incluir on public.mudanca_aprovadores for insert to authenticated
  with check (app.eh_ti(tenant_id) and decisao = 'pendente' and exists (
    select 1 from public.mudancas m
     where m.id = mudanca_id and m.tenant_id = mudanca_aprovadores.tenant_id
       and m.status in ('rascunho', 'rejeitada')));
create policy aprovadores_excluir on public.mudanca_aprovadores for delete to authenticated
  using (app.eh_ti(tenant_id) and exists (
    select 1 from public.mudancas m
     where m.id = mudanca_id and m.status in ('rascunho', 'rejeitada')));

create policy mudanca_chamados_ler on public.mudanca_chamados for select to authenticated
  using (app.eh_interno(tenant_id));
create policy mudanca_chamados_incluir on public.mudanca_chamados for insert to authenticated
  with check (app.eh_ti(tenant_id));
create policy mudanca_chamados_excluir on public.mudanca_chamados for delete to authenticated
  using (app.eh_ti(tenant_id));

create policy mudanca_historico_ler on public.mudanca_historico for select to authenticated
  using (app.eh_interno(tenant_id));

-- As mesmas restritivas das outras tabelas da empresa (adaptador e plano).
do $$
declare t text;
begin
  foreach t in array array['mudancas', 'mudanca_aprovadores', 'mudanca_chamados',
                           'mudanca_historico'] loop
    execute format($f$create policy %1$s_empresa_da_sessao on public.%1$I
      as restrictive for all to authenticated
      using (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())
      with check (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())$f$, t);
    execute format($f$create policy %1$s_plano_incluir on public.%1$I
      as restrictive for insert to authenticated with check (app.escrita_liberada(tenant_id))$f$, t);
    execute format($f$create policy %1$s_plano_alterar on public.%1$I
      as restrictive for update to authenticated using (app.escrita_liberada(tenant_id))$f$, t);
    execute format($f$create policy %1$s_plano_excluir on public.%1$I
      as restrictive for delete to authenticated using (app.escrita_liberada(tenant_id))$f$, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 5. Fluxo
-- ---------------------------------------------------------------------

-- Mudanca bloqueada para a pessoa atual (TI da empresa, escrita liberada).
create or replace function app.mudanca_para_fluxo(p_id uuid, p_exigir_ti boolean default true)
returns public.mudancas
language plpgsql security definer set search_path = '' as $$
declare v public.mudancas;
begin
  select * into v from public.mudancas where id = p_id and excluido_em is null for update;
  if v.id is null or not app.eh_interno(v.tenant_id)
     or (app.tenant_corrente() is not null and v.tenant_id <> app.tenant_corrente()) then
    raise exception 'Mudança não encontrada.' using errcode = '42501';
  end if;
  if p_exigir_ti and not app.eh_ti(v.tenant_id) then
    raise exception 'Somente a equipe de TI conduz mudanças.' using errcode = '42501';
  end if;
  if not app.escrita_liberada(v.tenant_id) then
    raise exception 'A assinatura desta empresa não permite alterações.' using errcode = '42501';
  end if;
  return v;
end $$;
revoke all on function app.mudanca_para_fluxo(uuid, boolean) from public, anon, authenticated;

create or replace function app.registrar_mudanca(p_mudanca public.mudancas, p_evento text,
                                                 p_detalhe text default null)
returns void
language sql security definer set search_path = '' as $$
  insert into public.mudanca_historico (tenant_id, mudanca_id, autor_id, evento, detalhe)
  values (p_mudanca.tenant_id, p_mudanca.id, auth.uid(), p_evento, nullif(trim(p_detalhe), ''));
$$;
revoke all on function app.registrar_mudanca(public.mudancas, text, text) from public, anon, authenticated;

-- Envia para aprovacao. Padrao (pre-aprovada) ja sai aprovada.
create or replace function public.enviar_mudanca(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.mudancas := app.mudanca_para_fluxo(p_id);
  v_aprovadores int;
begin
  if v.status not in ('rascunho', 'rejeitada') then
    raise exception 'Só um rascunho ou uma mudança rejeitada pode ser enviada.' using errcode = 'P0001';
  end if;
  if coalesce(trim(v.plano_implantacao), '') = '' or coalesce(trim(v.plano_retorno), '') = '' then
    raise exception 'Preencha o plano de implantação e o plano de retorno.' using errcode = 'P0001';
  end if;
  if v.inicio_previsto is null or v.fim_previsto is null then
    raise exception 'Informe a janela: início e fim previstos.' using errcode = 'P0001';
  end if;

  if v.tipo = 'padrao' then
    update public.mudancas set status = 'aprovada' where id = v.id;
    perform app.registrar_mudanca(v, 'aprovada', 'Mudança padrão: pré-aprovada.');
    return 'aprovada';
  end if;

  select count(*) into v_aprovadores from public.mudanca_aprovadores where mudanca_id = v.id;
  if v_aprovadores = 0 then
    raise exception 'Escolha pelo menos um aprovador.' using errcode = 'P0001';
  end if;

  -- Reenvio depois de rejeitada: todos votam de novo.
  update public.mudanca_aprovadores
     set decisao = 'pendente', comentario = null, decidido_em = null
   where mudanca_id = v.id;
  update public.mudancas set status = 'em_aprovacao' where id = v.id;
  perform app.registrar_mudanca(v, 'enviada');
  return 'em_aprovacao';
end $$;

-- Voto do aprovador. Normal: todos aprovam. Emergencial: basta um.
-- Qualquer rejeicao rejeita a mudanca.
create or replace function public.decidir_mudanca(p_id uuid, p_aprovar boolean,
                                                  p_comentario text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.mudancas := app.mudanca_para_fluxo(p_id, false);
  v_pendentes int;
  v_status text;
begin
  if v.status <> 'em_aprovacao' then
    raise exception 'Esta mudança não está aguardando aprovação.' using errcode = 'P0001';
  end if;
  if not p_aprovar and coalesce(trim(p_comentario), '') = '' then
    raise exception 'Explique o motivo da rejeição.' using errcode = 'P0001';
  end if;

  update public.mudanca_aprovadores
     set decisao = case when p_aprovar then 'aprovada' else 'rejeitada' end,
         comentario = nullif(trim(p_comentario), ''),
         decidido_em = now()
   where mudanca_id = v.id and usuario_id = auth.uid() and decisao = 'pendente';
  if not found then
    raise exception 'Você não é aprovador pendente desta mudança.' using errcode = '42501';
  end if;
  perform app.registrar_mudanca(v, case when p_aprovar then 'voto_aprovado' else 'voto_rejeitado' end,
                                p_comentario);

  select count(*) filter (where decisao = 'pendente') into v_pendentes
    from public.mudanca_aprovadores where mudanca_id = v.id;

  v_status := case
    when not p_aprovar then 'rejeitada'
    when v.tipo = 'emergencial' or v_pendentes = 0 then 'aprovada'
    else 'em_aprovacao' end;

  if v_status <> 'em_aprovacao' then
    update public.mudancas set status = v_status where id = v.id;
    perform app.registrar_mudanca(v, v_status);
  end if;
  return v_status;
end $$;

create or replace function public.iniciar_mudanca(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.mudancas := app.mudanca_para_fluxo(p_id);
begin
  if v.status <> 'aprovada' then
    raise exception 'Só uma mudança aprovada pode ser iniciada.' using errcode = 'P0001';
  end if;
  update public.mudancas set status = 'em_execucao', inicio_real = now() where id = v.id;
  perform app.registrar_mudanca(v, 'iniciada');
end $$;

create or replace function public.concluir_mudanca(p_id uuid, p_sucesso boolean, p_resultado text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v public.mudancas := app.mudanca_para_fluxo(p_id);
begin
  if v.status <> 'em_execucao' then
    raise exception 'Só uma mudança em execução pode ser concluída.' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_resultado), '') = '' then
    raise exception 'Descreva o resultado (revisão pós-implantação).' using errcode = 'P0001';
  end if;
  update public.mudancas
     set status = case when p_sucesso then 'concluida' else 'falhou' end,
         fim_real = now(),
         resultado = trim(p_resultado)
   where id = v.id;
  perform app.registrar_mudanca(v, case when p_sucesso then 'concluida' else 'falhou' end,
                                p_resultado);
end $$;

create or replace function public.cancelar_mudanca(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.mudancas := app.mudanca_para_fluxo(p_id);
begin
  if v.status not in ('rascunho', 'em_aprovacao', 'aprovada', 'rejeitada') then
    raise exception 'Esta mudança não pode mais ser cancelada.' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do cancelamento.' using errcode = 'P0001';
  end if;
  update public.mudancas set status = 'cancelada' where id = v.id;
  perform app.registrar_mudanca(v, 'cancelada', p_motivo);
end $$;

revoke all on function public.enviar_mudanca(uuid), public.decidir_mudanca(uuid, boolean, text),
  public.iniciar_mudanca(uuid), public.concluir_mudanca(uuid, boolean, text),
  public.cancelar_mudanca(uuid, text) from public, anon;
grant execute on function public.enviar_mudanca(uuid), public.decidir_mudanca(uuid, boolean, text),
  public.iniciar_mudanca(uuid), public.concluir_mudanca(uuid, boolean, text),
  public.cancelar_mudanca(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Avisos por e-mail
-- ---------------------------------------------------------------------
alter table public.notificacoes drop constraint notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'chamado_criado', 'chamado_aberto_confirmacao', 'chamado_atribuido', 'chamado_atividade',
  'chamado_resolvido', 'chamado_reaberto', 'chamado_status', 'projeto_lembrete',
  'acesso_solicitado', 'acesso_decidido', 'boas_vindas',
  'mudanca_aprovacao', 'mudanca_decidida'));

alter table public.notificacoes drop constraint notificacoes_referencia_tipo_check;
alter table public.notificacoes add constraint notificacoes_referencia_tipo_check
  check (referencia_tipo in ('chamado', 'projeto', 'solicitacao_acesso', 'mudanca'));

-- ---------------------------------------------------------------------
-- 7. Menu: quem ve a Governanca ITIL passa a ver Mudancas
-- ---------------------------------------------------------------------
insert into public.perfil_modulos (tenant_id, perfil_id, modulo_key)
select pm.tenant_id, pm.perfil_id, '/mudancas'
  from public.perfil_modulos pm
 where pm.modulo_key = '/governanca'
on conflict do nothing;

-- Empresas novas: mesmos perfis padrao, com /mudancas ao lado de /governanca.
create or replace function app.criar_perfis_padrao(p_tenant uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_perfil uuid;
begin
  for r in
    select * from (values
      ('Administrador de TI', 'administrador', 'ti',
       'Acesso total ao sistema, incluindo cadastros administrativos e perfis de acesso.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/recursos',
             '/diretoria','/governanca','/mudancas','/administracao','/permissoes'],
       array['chamado.criar','chamado.editar','chamado.problema','conhecimento.editar',
             'catalogo.editar','projeto.criar','projeto.editar','recurso.editar',
             'admin.usuarios','admin.sistemas','admin.permissoes','projetos.coach']),
      ('Analista de TI', 'analista', 'ti',
       'Atende chamados, gerencia problemas, projetos e a base de conhecimento.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/recursos',
             '/governanca','/mudancas'],
       array['chamado.criar','chamado.editar','chamado.problema','conhecimento.editar',
             'projeto.criar','projeto.editar','recurso.editar','projetos.coach']),
      ('Gerente de Projetos de TI', 'gerente_projetos', 'ti',
       'Conduz os projetos de TI: cronograma, recursos e acompanhamento dos chamados.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/recursos',
             '/governanca','/mudancas'],
       array['chamado.criar','chamado.editar','projeto.criar','projeto.editar','recurso.editar',
             'projetos.portfolio','projetos.coach']),
      ('Gerente de Projetos', 'gerente_projetos', 'negocio',
       'Cria e gerencia os projetos da própria área e abre chamados.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos'],
       array['chamado.criar','projeto.criar','projeto.editar','projetos.coach']),
      ('Gestor / Diretoria', 'diretoria', null,
       'Visualiza indicadores executivos de projetos e atendimento.',
       array['/','/chamados','/conhecimento','/projetos','/recursos','/diretoria','/governanca','/mudancas'],
       array['chamado.criar','projetos.coach']),
      ('Usuário final', 'analista', 'negocio',
       'Abre chamados pelo catálogo e consulta a base de conhecimento. Não cria problemas.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente'],
       array['chamado.criar','projetos.coach'])
    ) as v(nome, cargo, area, descricao, modulos, features)
  loop
    insert into public.perfis_acesso (tenant_id, nome, descricao, sistema, cargo, area)
    values (p_tenant, r.nome, r.descricao, true, r.cargo, r.area)
    on conflict (tenant_id, nome) do nothing
    returning id into v_perfil;

    if v_perfil is null then
      -- Ja existia: so marca cargo e area (as permissoes sao da empresa).
      update public.perfis_acesso
         set cargo = r.cargo, area = r.area
       where tenant_id = p_tenant and nome = r.nome and sistema and cargo is null;
      continue;
    end if;

    insert into public.perfil_modulos (tenant_id, perfil_id, modulo_key)
    select p_tenant, v_perfil, m from unnest(r.modulos) as m;

    insert into public.perfil_features (tenant_id, perfil_id, feature_key)
    select p_tenant, v_perfil, f from unnest(r.features) as f;
  end loop;
end $$;
revoke all on function app.criar_perfis_padrao(uuid) from public, anon, authenticated;
