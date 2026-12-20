-- =====================================================================
-- Projetos e relatórios (Sprint 12)
--   1. Horas úteis nos relatórios de atendimento (expediente e feriados
--      da localidade padrão), ao lado das horas corridas.
--   2. Apontamento de horas por tarefa, como nas ferramentas do mercado
--      (Artia, Runrun.it, Jira + Tempo): lançamento manual ou pelo
--      cronômetro, custo = horas × custo/hora do recurso no dia do
--      lançamento. Base do custo realizado e da curva S. Plano Pro.
--   3. Métricas de IA: problemas criados por sugestão (origem 'ia').
-- =====================================================================

-- 1. Horas úteis ----------------------------------------------------------
create or replace function app.minutos_uteis_entre(p_tenant uuid, p_ini timestamptz, p_fim timestamptz)
returns integer
language plpgsql stable security definer set search_path = '' as $$
declare
  v_local uuid;
  v_fuso text;
  v_pais char(2);
  v_ini timestamp;
  v_fim timestamp;
  v_dia date;
  v_total integer := 0;
  f record;
  a integer;
  b integer;
begin
  if p_ini is null or p_fim is null or p_fim <= p_ini then return 0; end if;
  select id, coalesce(fuso_horario, 'America/Sao_Paulo'), coalesce(pais, 'BR')
    into v_local, v_fuso, v_pais
    from public.localidades where tenant_id = p_tenant and padrao;
  v_fuso := coalesce(v_fuso, 'America/Sao_Paulo');
  v_ini := p_ini at time zone v_fuso;
  v_fim := p_fim at time zone v_fuso;
  -- Teto de um ano: acima disso, o número já não muda a leitura.
  if v_fim - v_ini > interval '366 days' then v_ini := v_fim - interval '366 days'; end if;

  v_dia := v_ini::date;
  while v_dia <= v_fim::date loop
    if not exists (
         select 1 from public.feriados_plataforma fp
          where fp.ativo and fp.pais = v_pais
            and (fp.data = v_dia or (fp.recorrente and extract(month from fp.data) = extract(month from v_dia)
                                     and extract(day from fp.data) = extract(day from v_dia))))
       and not exists (
         select 1 from public.feriados fe
          where fe.tenant_id = p_tenant and fe.ativo
            and (fe.localidade_id is null or fe.localidade_id = v_local)
            and (fe.data = v_dia or (fe.recorrente and fe.mes = extract(month from v_dia)
                                     and fe.dia = extract(day from v_dia)))) then
      for f in
        select e.minuto_ini, e.minuto_fim from public.expediente e
         where e.tenant_id = p_tenant and e.localidade_id = v_local and e.ativo
           and e.dia_semana = extract(isodow from v_dia)
      loop
        a := f.minuto_ini;
        b := f.minuto_fim;
        if v_dia = v_ini::date then
          a := greatest(a, (extract(hour from v_ini) * 60 + extract(minute from v_ini))::int);
        end if;
        if v_dia = v_fim::date then
          b := least(b, (extract(hour from v_fim) * 60 + extract(minute from v_fim))::int);
        end if;
        if b > a then v_total := v_total + (b - a); end if;
      end loop;
    end if;
    v_dia := v_dia + 1;
  end loop;
  return v_total;
end $$;
revoke all on function app.minutos_uteis_entre(uuid, timestamptz, timestamptz) from public, anon;

-- Tempo médio de resposta e de solução em horas úteis, no total e por prioridade.
create or replace function public.relatorio_horas_uteis(p_tenant uuid, p_dias integer)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_desde timestamptz := now() - make_interval(days => greatest(1, least(p_dias, 730)));
begin
  if not app.eh_interno(p_tenant) then
    raise exception 'Sem permissao para ver relatorios.' using errcode = '42501';
  end if;
  return (
    with r as (
      select c.prioridade,
             app.minutos_uteis_entre(p_tenant, c.criado_em, c.resolvido_em) / 60.0 as h_sol
        from public.chamados c
       where c.tenant_id = p_tenant and c.excluido_em is null and c.tipo <> 'problema'
         and c.resolvido_em >= v_desde
       limit 5000
    ), s as (
      select c.prioridade,
             app.minutos_uteis_entre(p_tenant, c.criado_em, c.respondido_em) / 60.0 as h_resp
        from public.chamados c
       where c.tenant_id = p_tenant and c.excluido_em is null and c.tipo <> 'problema'
         and c.criado_em >= v_desde and c.respondido_em is not null
       limit 5000
    )
    select jsonb_build_object(
      'mttrHorasUteis', (select round(avg(h_sol)::numeric, 1) from r),
      'mttaHorasUteis', (select round(avg(h_resp)::numeric, 1) from s),
      'porPrioridade', coalesce((
        select jsonb_object_agg(p.prioridade, jsonb_build_object(
                 'mttrHorasUteis', (select round(avg(h_sol)::numeric, 1) from r where r.prioridade = p.prioridade),
                 'mttaHorasUteis', (select round(avg(h_resp)::numeric, 1) from s where s.prioridade = p.prioridade)))
          from (values ('P1'), ('P2'), ('P3'), ('P4')) as p(prioridade)), '{}'::jsonb))
  );
end $$;
revoke all on function public.relatorio_horas_uteis(uuid, integer) from public, anon;
grant execute on function public.relatorio_horas_uteis(uuid, integer) to authenticated;

-- 2. Apontamento de horas -----------------------------------------------
create table public.projeto_apontamentos (
  id          uuid not null default app.uuid_v7(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  projeto_id  uuid not null,
  tarefa_id   uuid not null,
  usuario_id  uuid not null default auth.uid(),
  recurso_id  uuid,
  data        date not null,
  minutos     integer not null check (minutos between 1 and 1440),
  descricao   text check (char_length(descricao) <= 1000),
  custo_hora  numeric(12,2),
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint pk_projeto_apontamentos primary key (id),
  constraint fk_apontamento_projeto foreign key (tenant_id, projeto_id)
    references public.projetos (tenant_id, id),
  constraint fk_apontamento_tarefa foreign key (tenant_id, tarefa_id)
    references public.projeto_tarefas (tenant_id, id) on delete cascade,
  constraint fk_apontamento_usuario foreign key (tenant_id, usuario_id)
    references public.tenant_membros (tenant_id, usuario_id)
);
create index ix_apontamentos_projeto on public.projeto_apontamentos (tenant_id, projeto_id, data);
create index ix_apontamentos_usuario on public.projeto_apontamentos (tenant_id, usuario_id, data);

-- Tarefa do projeto, recurso da pessoa e custo/hora congelado no lançamento.
create or replace function app.preparar_apontamento() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_projeto uuid;
begin
  select projeto_id into v_projeto from public.projeto_tarefas
   where id = new.tarefa_id and tenant_id = new.tenant_id;
  if v_projeto is null or v_projeto <> new.projeto_id then
    raise exception 'A tarefa não é deste projeto.' using errcode = '22023';
  end if;
  if new.data > (now() at time zone 'America/Sao_Paulo')::date + 1 then
    raise exception 'Não dá para apontar horas no futuro.' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' or new.usuario_id <> old.usuario_id then
    select r.id, coalesce(r.custo_hora, f.custo_hora_padrao)
      into new.recurso_id, new.custo_hora
      from public.recursos r
      left join public.fornecedores f on f.id = r.fornecedor_id
     where r.tenant_id = new.tenant_id and r.usuario_id = new.usuario_id;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
create trigger tg_apontamento_preparar before insert or update on public.projeto_apontamentos
  for each row execute function app.preparar_apontamento();
create trigger tg_projeto_apontamentos_pro before insert or update on public.projeto_apontamentos
  for each row execute function app.exigir_pro();

alter table public.projeto_apontamentos enable row level security;
grant select, insert, delete on public.projeto_apontamentos to authenticated;
grant update (tarefa_id, data, minutos, descricao) on public.projeto_apontamentos to authenticated;
create policy apontamentos_ler on public.projeto_apontamentos for select to authenticated
  using (app.eh_interno(tenant_id));
create policy apontamentos_incluir on public.projeto_apontamentos for insert to authenticated
  with check (app.eh_interno(tenant_id) and usuario_id = auth.uid());
create policy apontamentos_alterar on public.projeto_apontamentos for update to authenticated
  using (usuario_id = auth.uid() or app.tem_permissao(tenant_id, 'cadastro.gerenciar'))
  with check (app.eh_interno(tenant_id));
create policy apontamentos_excluir on public.projeto_apontamentos for delete to authenticated
  using (usuario_id = auth.uid() or app.tem_permissao(tenant_id, 'cadastro.gerenciar'));
create policy apontamentos_empresa_da_sessao on public.projeto_apontamentos
  as restrictive for all to authenticated
  using (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())
  with check (app.tenant_corrente() is null or tenant_id = app.tenant_corrente());
create policy apontamentos_plano_incluir on public.projeto_apontamentos
  as restrictive for insert to authenticated with check (app.escrita_liberada(tenant_id));

-- 3. Métricas de IA ---------------------------------------------------------
create or replace function public.metricas_ia(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_desde timestamptz := app.inicio_mes_sp();
  v_30 timestamptz := now() - interval '30 days';
begin
  if not (app.tem_permissao(p_tenant, 'cadastro.gerenciar') or app.eh_admin_plataforma()) then
    raise exception 'Somente administradores.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'usos', (select count(*) from public.ia_uso u
              where u.tenant_id = p_tenant and u.criado_em >= v_desde),
    'tokens_entrada', (select coalesce(sum(u.tokens_entrada), 0) from public.ia_uso u
                        where u.tenant_id = p_tenant and u.criado_em >= v_desde),
    'tokens_saida', (select coalesce(sum(u.tokens_saida), 0) from public.ia_uso u
                      where u.tenant_id = p_tenant and u.criado_em >= v_desde),
    'por_recurso', coalesce((select jsonb_object_agg(r.recurso, r.total) from (
                      select u.recurso, count(*) as total from public.ia_uso u
                       where u.tenant_id = p_tenant and u.criado_em >= v_desde
                       group by u.recurso) r), '{}'::jsonb),
    'evitados_30d', (select count(*) from public.chamados_deflexao d
                      where d.tenant_id = p_tenant and d.criado_em >= v_30),
    'abertos_30d', (select count(*) from public.chamados c
                     where c.tenant_id = p_tenant and c.criado_em >= v_30),
    'problemas_sugeridos_30d', (select count(*) from public.chamados c
                     where c.tenant_id = p_tenant and c.tipo = 'problema' and c.origem = 'ia'
                       and c.criado_em >= v_30 and c.excluido_em is null));
end $$;
