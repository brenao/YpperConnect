-- =====================================================================
-- Ativos de TI / CMDB (Sprint 4)
--
-- Inventario de hardware, software, licencas, contratos e servicos de
-- nuvem, com dono, local, sistema que sustentam e fornecedor. Cada ativo
-- se liga a chamados e a mudancas: na mudanca, os ativos afetados mostram
-- o impacto; no chamado, o que quebrou.
--
-- Leitura: membros internos da empresa. Escrita: TI. Vencimentos de
-- garantia, licenca e contrato viram aviso por e-mail (rotina diaria).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Numeracao por empresa (ATV-1000, ATV-1001...)
-- ---------------------------------------------------------------------
create table public.ativo_numeracao (
  tenant_id  uuid primary key references public.tenants (id) on delete cascade,
  proximo    bigint not null default 1000
);
revoke all on public.ativo_numeracao from anon, authenticated;
alter table public.ativo_numeracao enable row level security;

create or replace function app.proximo_numero_ativo(p_tenant uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_numero bigint;
begin
  insert into public.ativo_numeracao (tenant_id) values (p_tenant)
  on conflict (tenant_id) do nothing;
  update public.ativo_numeracao set proximo = proximo + 1
   where tenant_id = p_tenant
  returning proximo - 1 into v_numero;
  return v_numero;
end $$;
revoke all on function app.proximo_numero_ativo(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Ativos
-- ---------------------------------------------------------------------
create table public.ativos (
  id                   uuid not null default app.uuid_v7(),
  tenant_id            uuid not null default app.tenant_corrente()
                       references public.tenants (id) on delete cascade,
  numero               bigint not null,
  codigo               text generated always as ('ATV-' || numero::text) stored,
  nome                 text not null check (length(trim(nome)) between 2 and 200),
  tipo                 text not null check (tipo in
                         ('hardware', 'software', 'licenca', 'contrato', 'nuvem', 'rede', 'outro')),
  categoria            text check (char_length(categoria) <= 80),
  status               text not null default 'em_uso'
                       check (status in ('em_uso', 'estoque', 'manutencao', 'descartado')),
  fabricante           text check (char_length(fabricante) <= 120),
  modelo               text check (char_length(modelo) <= 120),
  numero_serie         text check (char_length(numero_serie) <= 120),
  patrimonio           text check (char_length(patrimonio) <= 60),
  responsavel_id       uuid,
  departamento_id      uuid,
  localidade_id        uuid,
  sistema_id           uuid,
  fornecedor_id        uuid,
  data_aquisicao       date,
  valor_aquisicao      numeric(14,2) check (valor_aquisicao is null or valor_aquisicao >= 0),
  garantia_ate         date,
  vencimento           date,
  quantidade_licencas  integer check (quantidade_licencas is null or quantidade_licencas > 0),
  observacoes          text check (char_length(observacoes) <= 5000),
  criado_por           uuid default auth.uid(),
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now(),
  excluido_em          timestamptz,
  excluido_por         uuid,
  constraint pk_ativos primary key (id),
  constraint uq_ativos_tenant_id unique (tenant_id, id),
  constraint uq_ativos_numero unique (tenant_id, numero),
  constraint fk_ativos_responsavel foreign key (tenant_id, responsavel_id)
    references public.tenant_membros (tenant_id, usuario_id),
  constraint fk_ativos_departamento foreign key (tenant_id, departamento_id)
    references public.departamentos (tenant_id, id),
  constraint fk_ativos_localidade foreign key (tenant_id, localidade_id)
    references public.localidades (tenant_id, id),
  constraint fk_ativos_sistema foreign key (tenant_id, sistema_id)
    references public.sistemas (tenant_id, id),
  constraint fk_ativos_fornecedor foreign key (tenant_id, fornecedor_id)
    references public.fornecedores (tenant_id, id)
);
-- Patrimonio e numero de serie nao se repetem entre ativos vivos.
create unique index ux_ativos_patrimonio on public.ativos (tenant_id, lower(patrimonio))
  where patrimonio is not null and excluido_em is null;
create unique index ux_ativos_serie on public.ativos (tenant_id, lower(numero_serie))
  where numero_serie is not null and excluido_em is null;
create index ix_ativos_sistema on public.ativos (tenant_id, sistema_id) where excluido_em is null;
create index ix_ativos_vencimentos on public.ativos (tenant_id, garantia_ate, vencimento)
  where excluido_em is null;

create or replace function app.numerar_ativo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.numero := app.proximo_numero_ativo(new.tenant_id);
  return new;
end $$;

create trigger tg_ativos_numerar before insert on public.ativos
  for each row execute function app.numerar_ativo();
create trigger tg_ativos_atualizado before update on public.ativos
  for each row execute function app.tocar_atualizado_em();
create trigger tg_ativos_auditoria after insert or update on public.ativos
  for each row execute function app.auditar();
create trigger tg_ativos_sem_exclusao_fisica before delete on public.ativos
  for each row execute function app.bloquear_exclusao_fisica();

-- ---------------------------------------------------------------------
-- 3. Ativos ligados a chamados e a mudancas
-- ---------------------------------------------------------------------
create table public.chamado_ativos (
  tenant_id   uuid not null,
  chamado_id  uuid not null,
  ativo_id    uuid not null,
  criado_por  uuid default auth.uid(),
  criado_em   timestamptz not null default now(),
  constraint pk_chamado_ativos primary key (chamado_id, ativo_id),
  constraint fk_chamado_ativos_chamado foreign key (tenant_id, chamado_id)
    references public.chamados (tenant_id, id),
  constraint fk_chamado_ativos_ativo foreign key (tenant_id, ativo_id)
    references public.ativos (tenant_id, id)
);
create index ix_chamado_ativos_ativo on public.chamado_ativos (tenant_id, ativo_id);

create table public.mudanca_ativos (
  tenant_id   uuid not null,
  mudanca_id  uuid not null,
  ativo_id    uuid not null,
  criado_por  uuid default auth.uid(),
  criado_em   timestamptz not null default now(),
  constraint pk_mudanca_ativos primary key (mudanca_id, ativo_id),
  constraint fk_mudanca_ativos_mudanca foreign key (tenant_id, mudanca_id)
    references public.mudancas (tenant_id, id) on delete cascade,
  constraint fk_mudanca_ativos_ativo foreign key (tenant_id, ativo_id)
    references public.ativos (tenant_id, id)
);
create index ix_mudanca_ativos_ativo on public.mudanca_ativos (tenant_id, ativo_id);

-- ---------------------------------------------------------------------
-- 4. Seguranca
-- ---------------------------------------------------------------------
revoke all on public.ativos, public.chamado_ativos, public.mudanca_ativos from anon;
alter table public.ativos         enable row level security;
alter table public.chamado_ativos enable row level security;
alter table public.mudanca_ativos enable row level security;

-- Numero, autoria e exclusao nao se alteram por update comum.
revoke update on public.ativos from authenticated;
grant select, insert on public.ativos to authenticated;
grant update (nome, tipo, categoria, status, fabricante, modelo, numero_serie, patrimonio,
              responsavel_id, departamento_id, localidade_id, sistema_id, fornecedor_id,
              data_aquisicao, valor_aquisicao, garantia_ate, vencimento,
              quantidade_licencas, observacoes)
  on public.ativos to authenticated;
grant select, insert, delete on public.chamado_ativos, public.mudanca_ativos to authenticated;

create policy ativos_ler on public.ativos for select to authenticated
  using (app.eh_interno(tenant_id) and excluido_em is null);
create policy ativos_incluir on public.ativos for insert to authenticated
  with check (app.eh_ti(tenant_id));
create policy ativos_alterar on public.ativos for update to authenticated
  using (app.eh_ti(tenant_id) and excluido_em is null)
  with check (app.eh_ti(tenant_id));

create policy chamado_ativos_ler on public.chamado_ativos for select to authenticated
  using (app.eh_interno(tenant_id));
create policy chamado_ativos_incluir on public.chamado_ativos for insert to authenticated
  with check (app.eh_ti(tenant_id));
create policy chamado_ativos_excluir on public.chamado_ativos for delete to authenticated
  using (app.eh_ti(tenant_id));

create policy mudanca_ativos_ler on public.mudanca_ativos for select to authenticated
  using (app.eh_interno(tenant_id));
create policy mudanca_ativos_incluir on public.mudanca_ativos for insert to authenticated
  with check (app.eh_ti(tenant_id));
create policy mudanca_ativos_excluir on public.mudanca_ativos for delete to authenticated
  using (app.eh_ti(tenant_id));

-- As mesmas restritivas das outras tabelas da empresa (adaptador e plano).
do $$
declare t text;
begin
  foreach t in array array['ativos', 'chamado_ativos', 'mudanca_ativos'] loop
    execute format($f$create policy %1$s_empresa_da_sessao on public.%1$I
      as restrictive for all to authenticated
      using (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())
      with check (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())$f$, t);
    execute format($f$create policy %1$s_plano_incluir on public.%1$I
      as restrictive for insert to authenticated with check (app.escrita_liberada(tenant_id))$f$, t);
  end loop;
end $$;

-- Exclusao logica: so a TI. O ativo sai das listas, mas os vinculos com
-- chamados e mudancas antigos continuam no historico.
create or replace function public.excluir_ativo(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid;
begin
  select tenant_id into v_tenant from public.ativos where id = p_id and excluido_em is null;
  if v_tenant is null or not app.eh_interno(v_tenant) then
    raise exception 'Ativo nao encontrado.' using errcode = 'P0002';
  end if;
  if not app.eh_ti(v_tenant) or not app.escrita_liberada(v_tenant)
     or (app.tenant_corrente() is not null and app.tenant_corrente() <> v_tenant) then
    raise exception 'Sem permissao para excluir ativos.' using errcode = '42501';
  end if;
  update public.ativos set excluido_em = now(), excluido_por = auth.uid() where id = p_id;
end $$;
revoke all on function public.excluir_ativo(uuid) from public, anon;
grant execute on function public.excluir_ativo(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Avisos de vencimento (rotina diaria, chave de servico)
--
-- Garantia, licenca e contrato que vencem em 30, 7 ou 0 dias. Quem recebe:
-- o responsavel do ativo; sem responsavel, os administradores. Quem ja
-- recebeu o aviso do ativo hoje nao recebe de novo (rodar duas vezes nao
-- duplica e-mail).
-- ---------------------------------------------------------------------
alter table public.notificacoes drop constraint notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'chamado_criado', 'chamado_aberto_confirmacao', 'chamado_atribuido', 'chamado_atividade',
  'chamado_resolvido', 'chamado_reaberto', 'chamado_status', 'projeto_lembrete',
  'acesso_solicitado', 'acesso_decidido', 'boas_vindas',
  'mudanca_aprovacao', 'mudanca_decidida', 'ativo_vencimento'));

alter table public.notificacoes drop constraint notificacoes_referencia_tipo_check;
alter table public.notificacoes add constraint notificacoes_referencia_tipo_check
  check (referencia_tipo in ('chamado', 'projeto', 'solicitacao_acesso', 'mudanca', 'ativo'));

create or replace function public.ativos_a_vencer()
returns table (
  tenant_id uuid, ativo_id uuid, codigo text, nome text, campo text, data date, dias integer,
  destinatario_id uuid, destinatario_email text, destinatario_nome text, empresa text)
language sql stable security definer set search_path = '' as $$
  with prazos as (
    select a.tenant_id, a.id, a.codigo, a.nome, a.responsavel_id, x.campo, x.data,
           (x.data - (now() at time zone coalesce(t.fuso_horario, 'America/Sao_Paulo'))::date) as dias,
           t.nome as empresa
      from public.ativos a
      join public.tenants t on t.id = a.tenant_id and t.ativo and t.excluido_em is null
      cross join lateral (values ('garantia', a.garantia_ate), ('vencimento', a.vencimento)) x(campo, data)
     where a.excluido_em is null and a.status <> 'descartado' and x.data is not null
  ), alvo as (
    select p.* from prazos p where p.dias in (30, 7, 0)
  ), quem as (
    -- Responsavel ativo; sem ele, os administradores ativos.
    select al.*, m.usuario_id
      from alvo al
      join public.tenant_membros m on m.tenant_id = al.tenant_id and m.ativo
       and ((al.responsavel_id is not null and m.usuario_id = al.responsavel_id)
            or (al.responsavel_id is null and m.admin)
            or (al.responsavel_id is not null and m.admin and not exists (
                  select 1 from public.tenant_membros r
                   where r.tenant_id = al.tenant_id and r.usuario_id = al.responsavel_id
                     and r.ativo)))
  )
  select q.tenant_id, q.id, q.codigo, q.nome, q.campo, q.data, q.dias,
         q.usuario_id, coalesce(us.email, u.email)::text,
         coalesce(nullif(us.nome, ''), split_part(u.email::text, '@', 1)),
         q.empresa
    from quem q
    join auth.users u on u.id = q.usuario_id
    left join public.usuarios us on us.id = q.usuario_id
   where coalesce(us.email, u.email) is not null
     and not exists (
     select 1 from public.notificacoes n
      where n.tenant_id = q.tenant_id and n.tipo = 'ativo_vencimento'
        and n.referencia_id = q.id and n.destinatario_id = q.usuario_id
        and n.criado_em >= now() - interval '20 hours')
   order by q.tenant_id, q.dias, q.codigo
$$;
revoke all on function public.ativos_a_vencer() from public, anon, authenticated;
grant execute on function public.ativos_a_vencer() to service_role;

-- ---------------------------------------------------------------------
-- 6. Menu: quem ve Mudancas passa a ver Ativos
-- ---------------------------------------------------------------------
insert into public.perfil_modulos (tenant_id, perfil_id, modulo_key)
select pm.tenant_id, pm.perfil_id, '/ativos'
  from public.perfil_modulos pm
 where pm.modulo_key = '/mudancas'
on conflict do nothing;

-- Empresas novas: perfis padrao com /ativos ao lado de /problemas.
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
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz','/recursos',
             '/diretoria','/governanca','/mudancas','/problemas','/ativos','/administracao','/permissoes'],
       array['chamado.criar','chamado.editar','chamado.problema','conhecimento.editar',
             'catalogo.editar','projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar',
             'admin.usuarios','admin.sistemas','admin.permissoes','projetos.coach','projetos.area']),
      ('Analista de TI', 'analista', 'ti',
       'Atende chamados, gerencia problemas, projetos e a base de conhecimento.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz','/recursos',
             '/governanca','/mudancas','/problemas','/ativos'],
       array['chamado.criar','chamado.editar','chamado.problema','conhecimento.editar',
             'projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar','projetos.coach']),
      ('Gerente de Projetos de TI', 'gerente_projetos', 'ti',
       'Conduz os projetos de TI: cronograma, recursos e acompanhamento dos chamados.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz','/recursos',
             '/governanca','/mudancas','/problemas','/ativos'],
       array['chamado.criar','chamado.editar','projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar',
             'projetos.portfolio','projetos.area','projetos.coach']),
      ('Gerente de Projetos', 'gerente_projetos', 'negocio',
       'Cria e gerencia os projetos da própria área e abre chamados.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz'],
       array['chamado.criar','projeto.criar','projeto.editar','projetos.coach',
             'recurso.ausencia_propria']),
      ('Gestor / Diretoria', 'diretoria', null,
       'Visualiza indicadores executivos de projetos e atendimento.',
       array['/','/chamados','/conhecimento','/projetos','/backlog','/paralisados','/matriz','/recursos','/diretoria','/governanca','/mudancas','/problemas','/ativos'],
       array['chamado.criar','projetos.coach','projetos.area']),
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
