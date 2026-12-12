-- =====================================================================
-- Gestao de problemas (Sprint 3)
--
-- O problema continua sendo um chamado do tipo 'problema' (fila, SLA,
-- historico e vinculo de incidentes ja existiam). Esta migracao acrescenta
-- o que faltava para o ciclo ITIL:
--   - analise: causa raiz, solucao de contorno e solucao definitiva;
--   - fase: investigacao -> erro conhecido -> resolvido;
--   - erro conhecido publicado como artigo da base de conhecimento;
--   - resolucao do problema resolve (opcionalmente) os incidentes ligados.
--
-- Escrita so pela TI com a permissao chamado.problema. Leitura: qualquer
-- membro da empresa (o contorno ajuda quem atende o incidente).
-- =====================================================================

create table public.problema_analises (
  tenant_id           uuid not null references public.tenants (id) on delete cascade,
  chamado_id          uuid not null,
  fase                text not null default 'investigacao'
                      check (fase in ('investigacao', 'erro_conhecido', 'resolvido')),
  causa_raiz          text check (char_length(causa_raiz) <= 20000),
  solucao_contorno    text check (char_length(solucao_contorno) <= 20000),
  solucao_definitiva  text check (char_length(solucao_definitiva) <= 20000),
  artigo_id           uuid,
  erro_conhecido_em   timestamptz,
  resolvido_em        timestamptz,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  atualizado_por      uuid,
  constraint pk_problema_analises primary key (tenant_id, chamado_id),
  constraint fk_problema_analises_chamado foreign key (tenant_id, chamado_id)
    references public.chamados (tenant_id, id) on delete cascade,
  constraint fk_problema_analises_artigo foreign key (tenant_id, artigo_id)
    references public.artigos (tenant_id, id)
);
create index ix_problema_analises_fase on public.problema_analises (tenant_id, fase);

create trigger tg_problema_analises_atualizado before update on public.problema_analises
  for each row execute function app.tocar_atualizado_em();
create trigger tg_problema_analises_auditoria after insert or update on public.problema_analises
  for each row execute function app.auditar();

-- So chamado do tipo problema tem analise.
create or replace function app.tg_problema_analise_tipo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.chamados c
                  where c.tenant_id = new.tenant_id and c.id = new.chamado_id
                    and c.tipo = 'problema') then
    raise exception 'Analise de causa raiz so existe em chamado do tipo problema.'
      using errcode = '23514';
  end if;
  return new;
end $$;
create trigger tg_problema_analises_tipo before insert or update of chamado_id
  on public.problema_analises for each row execute function app.tg_problema_analise_tipo();

-- Quem pode tratar problemas: TI com a permissao chamado.problema.
create or replace function app.pode_tratar_problema(p_tenant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.eh_ti(p_tenant) and app.tem_feature(p_tenant, 'chamado.problema')
$$;
grant execute on function app.pode_tratar_problema(uuid) to authenticated;

revoke all on public.problema_analises from anon;
alter table public.problema_analises enable row level security;
grant select, insert, update on public.problema_analises to authenticated;

create policy problema_analises_ler on public.problema_analises for select to authenticated
  using (tenant_id in (select app.tenants_do_usuario()));
create policy problema_analises_incluir on public.problema_analises for insert to authenticated
  with check (app.pode_tratar_problema(tenant_id));
create policy problema_analises_alterar on public.problema_analises for update to authenticated
  using (app.pode_tratar_problema(tenant_id))
  with check (app.pode_tratar_problema(tenant_id));

-- ---------------------------------------------------------------------
-- Apoio: problema da empresa atual, travado para a transacao
-- ---------------------------------------------------------------------
create or replace function app.problema_para_tratar(p_chamado uuid)
returns public.chamados
language plpgsql security invoker set search_path = '' as $$
declare c public.chamados;
begin
  select * into c from public.chamados
   where id = p_chamado and excluido_em is null
   for update;
  if c.id is null then
    raise exception 'Problema nao encontrado.' using errcode = 'P0002';
  end if;
  if c.tipo <> 'problema' then
    raise exception 'Este chamado nao e um problema.' using errcode = '22023';
  end if;
  if not app.pode_tratar_problema(c.tenant_id) then
    raise exception 'Sem permissao para tratar problemas.' using errcode = '42501';
  end if;
  return c;
end $$;

-- Linha de analise (cria na primeira vez).
create or replace function app.analise_do_problema(p_tenant uuid, p_chamado uuid)
returns public.problema_analises
language plpgsql security invoker set search_path = '' as $$
declare a public.problema_analises;
begin
  insert into public.problema_analises (tenant_id, chamado_id, atualizado_por)
  values (p_tenant, p_chamado, auth.uid())
  on conflict (tenant_id, chamado_id) do nothing;
  select * into a from public.problema_analises
   where tenant_id = p_tenant and chamado_id = p_chamado for update;
  return a;
end $$;

-- ---------------------------------------------------------------------
-- 1. Salvar a analise (os tres textos). Cada campo alterado vira uma
--    linha no historico do chamado.
-- ---------------------------------------------------------------------
create or replace function public.salvar_analise_problema(
  p_chamado uuid, p_causa text, p_contorno text, p_definitiva text)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  c public.chamados;
  a public.problema_analises;
  v_causa text := nullif(btrim(coalesce(p_causa, '')), '');
  v_contorno text := nullif(btrim(coalesce(p_contorno, '')), '');
  v_definitiva text := nullif(btrim(coalesce(p_definitiva, '')), '');
begin
  c := app.problema_para_tratar(p_chamado);
  a := app.analise_do_problema(c.tenant_id, c.id);

  insert into public.chamado_historico (tenant_id, chamado_id, autor_id, campo, valor_anterior, valor_novo)
  select c.tenant_id, c.id, auth.uid(), x.campo, x.de, x.para
    from (values ('causaRaiz', a.causa_raiz, v_causa),
                 ('solucaoContorno', a.solucao_contorno, v_contorno),
                 ('solucaoDefinitiva', a.solucao_definitiva, v_definitiva)) as x(campo, de, para)
   where x.de is distinct from x.para;

  update public.problema_analises
     set causa_raiz = v_causa,
         solucao_contorno = v_contorno,
         solucao_definitiva = v_definitiva,
         atualizado_por = auth.uid()
   where tenant_id = c.tenant_id and chamado_id = c.id;

  -- Investigando: o problema sai de "novo".
  if c.status in ('novo', 'triagem') and (v_causa is not null or v_contorno is not null) then
    update public.chamados set status = 'em_andamento',
           respondido_em = coalesce(respondido_em, now())
     where id = c.id;
    insert into public.chamado_historico (tenant_id, chamado_id, autor_id, campo, valor_anterior, valor_novo)
    values (c.tenant_id, c.id, auth.uid(), 'status', c.status, 'em_andamento');
  end if;
end $$;

-- Texto do artigo do erro conhecido (texto simples: a base mostra assim).
create or replace function app.texto_erro_conhecido(c public.chamados, a public.problema_analises)
returns text
language sql immutable set search_path = '' as $$
  select concat_ws(E'\n\n',
    'Sintoma' || E'\n' || c.descricao,
    'Causa raiz' || E'\n' || coalesce(a.causa_raiz, 'Em investigação.'),
    'Solução de contorno' || E'\n' || coalesce(a.solucao_contorno, '—'),
    case when a.solucao_definitiva is not null and a.fase = 'resolvido'
         then 'Solução definitiva' || E'\n' || a.solucao_definitiva end,
    'Referência: problema ' || c.codigo || '.')
$$;

-- ---------------------------------------------------------------------
-- 2. Registrar erro conhecido: exige causa raiz e contorno. Opcionalmente
--    publica (ou atualiza) o artigo na base de conhecimento.
-- ---------------------------------------------------------------------
create or replace function public.registrar_erro_conhecido(p_chamado uuid, p_publicar boolean)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  c public.chamados;
  a public.problema_analises;
  v_artigo uuid;
begin
  c := app.problema_para_tratar(p_chamado);
  a := app.analise_do_problema(c.tenant_id, c.id);

  if a.fase = 'resolvido' then
    raise exception 'O problema ja foi resolvido.' using errcode = '22023';
  end if;
  if a.causa_raiz is null or a.solucao_contorno is null then
    raise exception 'Preencha a causa raiz e a solucao de contorno antes de registrar o erro conhecido.'
      using errcode = '22023';
  end if;

  if a.fase <> 'erro_conhecido' then
    update public.problema_analises
       set fase = 'erro_conhecido', erro_conhecido_em = now(), atualizado_por = auth.uid()
     where tenant_id = c.tenant_id and chamado_id = c.id
    returning * into a;
    insert into public.chamado_historico (tenant_id, chamado_id, autor_id, campo, valor_anterior, valor_novo)
    values (c.tenant_id, c.id, auth.uid(), 'faseProblema', 'investigacao', 'erro_conhecido');
  end if;

  v_artigo := a.artigo_id;
  if p_publicar then
    if v_artigo is null then
      insert into public.artigos (tenant_id, titulo, categoria_id, resumo, conteudo, status, autor_id)
      values (c.tenant_id, left('Erro conhecido: ' || c.titulo, 300), c.categoria_id,
              left(a.solucao_contorno, 300), app.texto_erro_conhecido(c, a), 'publicado', auth.uid())
      returning id into v_artigo;
      update public.problema_analises set artigo_id = v_artigo
       where tenant_id = c.tenant_id and chamado_id = c.id;
      insert into public.chamado_historico (tenant_id, chamado_id, autor_id, campo, valor_anterior, valor_novo)
      values (c.tenant_id, c.id, auth.uid(), 'artigoErroConhecido', null, v_artigo::text);
    else
      update public.artigos
         set conteudo = app.texto_erro_conhecido(c, a), resumo = left(a.solucao_contorno, 300),
             status = 'publicado'
       where tenant_id = c.tenant_id and id = v_artigo;
    end if;
  end if;

  if c.status in ('novo', 'triagem') then
    update public.chamados set status = 'em_andamento',
           respondido_em = coalesce(respondido_em, now())
     where id = c.id;
    insert into public.chamado_historico (tenant_id, chamado_id, autor_id, campo, valor_anterior, valor_novo)
    values (c.tenant_id, c.id, auth.uid(), 'status', c.status, 'em_andamento');
  end if;

  return v_artigo;
end $$;

-- ---------------------------------------------------------------------
-- 3. Resolver o problema: exige solucao definitiva. Resolve o chamado do
--    problema e, se pedido, os incidentes ligados que estao em aberto
--    (o solicitante confirma, como em qualquer resolucao). Devolve os
--    incidentes resolvidos, para a aplicacao avisar cada solicitante.
-- ---------------------------------------------------------------------
create or replace function public.resolver_problema(p_chamado uuid, p_resolver_incidentes boolean)
returns uuid[]
language plpgsql security invoker set search_path = '' as $$
declare
  c public.chamados;
  a public.problema_analises;
  v_texto text;
  v_ids uuid[] := '{}';
begin
  c := app.problema_para_tratar(p_chamado);
  a := app.analise_do_problema(c.tenant_id, c.id);

  if a.fase = 'resolvido' then
    raise exception 'O problema ja foi resolvido.' using errcode = '22023';
  end if;
  if a.causa_raiz is null or a.solucao_definitiva is null then
    raise exception 'Preencha a causa raiz e a solucao definitiva antes de resolver o problema.'
      using errcode = '22023';
  end if;

  update public.problema_analises
     set fase = 'resolvido', resolvido_em = now(), atualizado_por = auth.uid()
   where tenant_id = c.tenant_id and chamado_id = c.id
  returning * into a;
  insert into public.chamado_historico (tenant_id, chamado_id, autor_id, campo, valor_anterior, valor_novo)
  values (c.tenant_id, c.id, auth.uid(), 'faseProblema', null, 'resolvido');

  -- O artigo do erro conhecido ganha a solucao definitiva.
  if a.artigo_id is not null then
    update public.artigos set conteudo = app.texto_erro_conhecido(c, a)
     where tenant_id = c.tenant_id and id = a.artigo_id;
  end if;

  if c.status not in ('resolvido', 'fechado') then
    update public.chamados
       set status = 'resolvido', resolvido_em = now(),
           respondido_em = coalesce(respondido_em, now()),
           descricao_encerramento = left(a.solucao_definitiva, 5000)
     where id = c.id;
    insert into public.chamado_historico (tenant_id, chamado_id, autor_id, campo, valor_anterior, valor_novo)
    values (c.tenant_id, c.id, auth.uid(), 'status', c.status, 'resolvido');
  end if;

  if p_resolver_incidentes then
    v_texto := left('Resolvido pela solução do problema ' || c.codigo || ': ' || a.solucao_definitiva, 5000);

    with alvo as (
      select i.id, i.status from public.chamados i
       where i.tenant_id = c.tenant_id and i.problema_vinculado_id = c.id
         and i.excluido_em is null and i.status not in ('resolvido', 'fechado')
       for update
    ), feito as (
      update public.chamados i
         set status = 'resolvido', resolvido_em = now(),
             respondido_em = coalesce(i.respondido_em, now()),
             descricao_encerramento = v_texto
        from alvo where i.id = alvo.id
      returning i.id, alvo.status as de
    ), hist as (
      insert into public.chamado_historico (tenant_id, chamado_id, autor_id, campo, valor_anterior, valor_novo)
      select c.tenant_id, f.id, auth.uid(), 'status', f.de, 'resolvido' from feito f
      returning chamado_id
    )
    select coalesce(array_agg(chamado_id), '{}') into v_ids from hist;
  end if;

  return v_ids;
end $$;

revoke all on function public.salvar_analise_problema(uuid, text, text, text) from public, anon;
revoke all on function public.registrar_erro_conhecido(uuid, boolean) from public, anon;
revoke all on function public.resolver_problema(uuid, boolean) from public, anon;
grant execute on function public.salvar_analise_problema(uuid, text, text, text) to authenticated;
grant execute on function public.registrar_erro_conhecido(uuid, boolean) to authenticated;
grant execute on function public.resolver_problema(uuid, boolean) to authenticated;
revoke all on function app.problema_para_tratar(uuid) from public, anon;
revoke all on function app.analise_do_problema(uuid, uuid) from public, anon;
grant execute on function app.problema_para_tratar(uuid) to authenticated;
grant execute on function app.analise_do_problema(uuid, uuid) to authenticated;
grant execute on function app.texto_erro_conhecido(public.chamados, public.problema_analises) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Menu: quem ve Mudancas passa a ver Problemas
-- ---------------------------------------------------------------------
insert into public.perfil_modulos (tenant_id, perfil_id, modulo_key)
select pm.tenant_id, pm.perfil_id, '/problemas'
  from public.perfil_modulos pm
 where pm.modulo_key = '/mudancas'
on conflict do nothing;

-- Empresas novas: perfis padrao com /problemas ao lado de /mudancas.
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
             '/diretoria','/governanca','/mudancas','/problemas','/administracao','/permissoes'],
       array['chamado.criar','chamado.editar','chamado.problema','conhecimento.editar',
             'catalogo.editar','projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar',
             'admin.usuarios','admin.sistemas','admin.permissoes','projetos.coach','projetos.area']),
      ('Analista de TI', 'analista', 'ti',
       'Atende chamados, gerencia problemas, projetos e a base de conhecimento.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz','/recursos',
             '/governanca','/mudancas','/problemas'],
       array['chamado.criar','chamado.editar','chamado.problema','conhecimento.editar',
             'projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar','projetos.coach']),
      ('Gerente de Projetos de TI', 'gerente_projetos', 'ti',
       'Conduz os projetos de TI: cronograma, recursos e acompanhamento dos chamados.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz','/recursos',
             '/governanca','/mudancas','/problemas'],
       array['chamado.criar','chamado.editar','projeto.criar','projeto.editar','recurso.editar','recurso.ausencia_propria','calendario.editar',
             'projetos.portfolio','projetos.area','projetos.coach']),
      ('Gerente de Projetos', 'gerente_projetos', 'negocio',
       'Cria e gerencia os projetos da própria área e abre chamados.',
       array['/','/chamados','/catalogo','/conhecimento','/assistente','/projetos','/backlog','/paralisados','/matriz'],
       array['chamado.criar','projeto.criar','projeto.editar','projetos.coach',
             'recurso.ausencia_propria']),
      ('Gestor / Diretoria', 'diretoria', null,
       'Visualiza indicadores executivos de projetos e atendimento.',
       array['/','/chamados','/conhecimento','/projetos','/backlog','/paralisados','/matriz','/recursos','/diretoria','/governanca','/mudancas','/problemas'],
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
