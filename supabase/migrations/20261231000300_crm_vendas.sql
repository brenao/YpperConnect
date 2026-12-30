-- =====================================================================
-- CRM de vendas da plataforma: lead, contato, cliente, oportunidade,
-- pedido e pós-venda.
--
-- Quem usa:
--   - operador da plataforma: vê e edita tudo, de todos os afiliados;
--   - afiliado (portal): vê e edita só o que é dele. Não escolhe o
--     afiliado do registro (o banco grava o dele) e não vincula empresa
--     ou assinatura do sistema (isso é do operador).
--
-- A solicitação de acesso vira lead sozinha; o cupom informado decide o
-- afiliado. Daí em diante o funil é manual.
-- =====================================================================

-- Afiliado da pessoa logada (null para quem não é afiliado).
create or replace function app.meu_afiliado_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.afiliados where usuario_id = auth.uid() and ativo
$$;
revoke all on function app.meu_afiliado_id() from public, anon;
grant execute on function app.meu_afiliado_id() to authenticated;

-- ---------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------
create table public.crm_clientes (
  id           uuid primary key default app.uuid_v7(),
  afiliado_id  uuid references public.afiliados (id),
  nome         text not null check (length(trim(nome)) between 2 and 160),
  documento    text check (documento ~ '^[0-9]{11}$|^[0-9]{14}$'),
  segmento     text check (char_length(segmento) <= 80),
  cidade       text check (char_length(cidade) <= 80),
  uf           text check (uf ~ '^[A-Z]{2}$'),
  tenant_id    uuid references public.tenants (id) on delete set null,
  observacao   text check (char_length(observacao) <= 2000),
  ativo        boolean not null default true,
  criado_por   uuid default auth.uid(),
  criado_em    timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.crm_leads (
  id                 uuid primary key default app.uuid_v7(),
  afiliado_id        uuid references public.afiliados (id),
  empresa            text not null check (length(trim(empresa)) between 2 and 160),
  documento          text check (documento ~ '^[0-9]{11}$|^[0-9]{14}$'),
  nome_contato       text check (char_length(nome_contato) <= 120),
  email              text check (char_length(email) <= 200),
  telefone           text check (char_length(telefone) <= 30),
  origem             text not null default 'prospeccao'
                     check (origem in ('solicitacao','indicacao','evento','site','prospeccao','outro')),
  etapa              text not null default 'novo'
                     check (etapa in ('novo','em_contato','qualificado','convertido','perdido')),
  usuarios_estimados integer check (usuarios_estimados between 1 and 100000),
  interesse          text check (interesse in ('itsm','projetos','suite','nao_sei')),
  motivo_perda       text check (char_length(motivo_perda) <= 500),
  observacao         text check (char_length(observacao) <= 2000),
  solicitacao_id     uuid unique references public.solicitacoes_acesso (id) on delete set null,
  cliente_id         uuid references public.crm_clientes (id),
  convertido_em      timestamptz,
  ativo              boolean not null default true,
  criado_por         uuid default auth.uid(),
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now()
);

create table public.crm_contatos (
  id                 uuid primary key default app.uuid_v7(),
  afiliado_id        uuid references public.afiliados (id),
  cliente_id         uuid references public.crm_clientes (id),
  lead_id            uuid references public.crm_leads (id),
  nome               text not null check (length(trim(nome)) between 2 and 120),
  cargo              text check (char_length(cargo) <= 80),
  email              text check (char_length(email) <= 200),
  telefone           text check (char_length(telefone) <= 30),
  decisor            boolean not null default false,
  aceita_comunicacao boolean not null default false,
  observacao         text check (char_length(observacao) <= 2000),
  ativo              boolean not null default true,
  criado_por         uuid default auth.uid(),
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now()
);

create table public.crm_oportunidades (
  id                    uuid primary key default app.uuid_v7(),
  afiliado_id           uuid references public.afiliados (id),
  cliente_id            uuid not null references public.crm_clientes (id),
  titulo                text not null check (length(trim(titulo)) between 2 and 160),
  plano_codigo          text references public.planos (codigo),
  usuarios              integer check (usuarios between 1 and 100000),
  valor_mensal_centavos integer not null default 0 check (valor_mensal_centavos >= 0),
  etapa                 text not null default 'descoberta'
                        check (etapa in ('descoberta','demonstracao','teste','proposta','negociacao','ganha','perdida')),
  previsao_fechamento   date,
  motivo_perda          text check (char_length(motivo_perda) <= 500),
  observacao            text check (char_length(observacao) <= 2000),
  fechada_em            timestamptz,
  ativo                 boolean not null default true,
  criado_por            uuid default auth.uid(),
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now()
);

create table public.crm_pedidos (
  id                    uuid primary key default app.uuid_v7(),
  afiliado_id           uuid references public.afiliados (id),
  cliente_id            uuid not null references public.crm_clientes (id),
  oportunidade_id       uuid references public.crm_oportunidades (id),
  plano_codigo          text references public.planos (codigo),
  usuarios              integer check (usuarios between 1 and 100000),
  ciclo                 text not null default 'mensal' check (ciclo in ('mensal','anual')),
  valor_mensal_centavos integer not null default 0 check (valor_mensal_centavos >= 0),
  situacao              text not null default 'aguardando'
                        check (situacao in ('aguardando','ativo','cancelado')),
  data_pedido           date not null default current_date,
  ativado_em            date,
  cancelado_em          date,
  assinatura_id         uuid references public.assinaturas (id) on delete set null,
  observacao            text check (char_length(observacao) <= 2000),
  ativo                 boolean not null default true,
  criado_por            uuid default auth.uid(),
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now()
);

create table public.crm_posvenda (
  id            uuid primary key default app.uuid_v7(),
  afiliado_id   uuid references public.afiliados (id),
  cliente_id    uuid not null references public.crm_clientes (id),
  pedido_id     uuid references public.crm_pedidos (id),
  tipo          text not null default 'duvida'
                check (tipo in ('reclamacao','duvida','melhoria','risco_cancelamento','treinamento')),
  titulo        text not null check (length(trim(titulo)) between 2 and 160),
  descricao     text check (char_length(descricao) <= 4000),
  prioridade    text not null default 'media' check (prioridade in ('baixa','media','alta')),
  situacao      text not null default 'aberto' check (situacao in ('aberto','em_andamento','resolvido')),
  prazo         date,
  resolvido_em  timestamptz,
  ativo         boolean not null default true,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index ix_crm_leads_afiliado on public.crm_leads (afiliado_id, etapa);
create index ix_crm_clientes_afiliado on public.crm_clientes (afiliado_id);
create index ix_crm_contatos_cliente on public.crm_contatos (cliente_id);
create index ix_crm_oportunidades_cliente on public.crm_oportunidades (cliente_id);
create index ix_crm_oportunidades_afiliado on public.crm_oportunidades (afiliado_id, etapa);
create index ix_crm_pedidos_cliente on public.crm_pedidos (cliente_id);
create index ix_crm_pedidos_afiliado on public.crm_pedidos (afiliado_id, situacao);
create index ix_crm_posvenda_cliente on public.crm_posvenda (cliente_id);

-- ---------------------------------------------------------------------
-- 2. Regras de gravação
-- ---------------------------------------------------------------------
-- Afiliado do registro: o afiliado logado grava sempre o dele; filho de
-- cliente herda o afiliado do cliente (o funil de um cliente é de um só).
-- Vínculos com o sistema (empresa, assinatura, solicitação) só o operador.
create or replace function app.crm_antes_gravar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  -- Sem login (migração, rotina do servidor) conta como operador; a
  -- função roda como dona da tabela, então current_user não serve aqui.
  v_operador boolean := app.eh_admin_plataforma() or coalesce(auth.role(), '') = 'service_role'
                        or auth.uid() is null;
  v_meu uuid := app.meu_afiliado_id();
  v_dono uuid;
  j jsonb := to_jsonb(new);
begin
  if not v_operador then
    if v_meu is null then
      raise exception 'Sem permissão para o CRM.' using errcode = '42501';
    end if;
    new.afiliado_id := v_meu;
    if tg_table_name = 'crm_clientes' then
      new.tenant_id := case when tg_op = 'UPDATE' then old.tenant_id end;
    elsif tg_table_name = 'crm_pedidos' then
      new.assinatura_id := case when tg_op = 'UPDATE' then old.assinatura_id end;
    elsif tg_table_name = 'crm_leads' then
      new.solicitacao_id := case when tg_op = 'UPDATE' then old.solicitacao_id end;
    end if;
  end if;

  if j ? 'cliente_id' and (j ->> 'cliente_id') is not null then
    select afiliado_id into v_dono from public.crm_clientes where id = (j ->> 'cliente_id')::uuid;
    if not found then
      raise exception 'Cliente não encontrado.' using errcode = '23503';
    end if;
    if tg_table_name <> 'crm_leads' then
      if not v_operador and v_dono is distinct from v_meu then
        raise exception 'Cliente de outro afiliado.' using errcode = '42501';
      end if;
      new.afiliado_id := v_dono;
    end if;
  end if;
  return new;
end $$;

-- Datas que acompanham a etapa: quem marca "ganha" não precisa lembrar
-- de preencher quando fechou.
create or replace function app.crm_datas_etapa() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'crm_oportunidades' then
    if new.etapa in ('ganha','perdida') then
      new.fechada_em := coalesce(case when tg_op = 'UPDATE' and old.etapa = new.etapa then old.fechada_em end, now());
    else
      new.fechada_em := null;
    end if;
  elsif tg_table_name = 'crm_pedidos' then
    if new.situacao = 'ativo' and new.ativado_em is null then new.ativado_em := current_date; end if;
    if new.situacao = 'cancelado' and new.cancelado_em is null then new.cancelado_em := current_date; end if;
    if new.situacao <> 'cancelado' then new.cancelado_em := null; end if;
  elsif tg_table_name = 'crm_posvenda' then
    if new.situacao = 'resolvido' then
      new.resolvido_em := coalesce(new.resolvido_em, now());
    else
      new.resolvido_em := null;
    end if;
  elsif tg_table_name = 'crm_leads' then
    if new.etapa = 'convertido' then
      new.convertido_em := coalesce(new.convertido_em, now());
    else
      new.convertido_em := null;
    end if;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['crm_clientes','crm_leads','crm_contatos','crm_oportunidades','crm_pedidos','crm_posvenda'] loop
    execute format('create trigger tg_%1$s_regras before insert or update on public.%1$s
                    for each row execute function app.crm_antes_gravar()', t);
    execute format('create trigger tg_%1$s_atualizado before update on public.%1$s
                    for each row execute function app.tocar_atualizado_em()', t);
    execute format('revoke all on public.%1$s from anon, authenticated', t);
    execute format('grant select, insert, update on public.%1$s to authenticated', t);
    execute format('alter table public.%1$s enable row level security', t);
    execute format('create policy %1$s_acesso on public.%1$s for all to authenticated
                    using (app.eh_admin_plataforma() or (afiliado_id is not null and afiliado_id = app.meu_afiliado_id()))
                    with check (app.eh_admin_plataforma() or (afiliado_id is not null and afiliado_id = app.meu_afiliado_id()))', t);
  end loop;
  foreach t in array array['crm_leads','crm_oportunidades','crm_pedidos','crm_posvenda'] loop
    execute format('create trigger tg_%1$s_datas before insert or update on public.%1$s
                    for each row execute function app.crm_datas_etapa()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. Solicitação de acesso vira lead
-- ---------------------------------------------------------------------
create or replace function app.crm_lead_da_solicitacao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.crm_leads (afiliado_id, empresa, documento, nome_contato, email, telefone,
                                origem, interesse, usuarios_estimados, observacao, solicitacao_id, criado_por)
  values (
    (select id from public.afiliados where upper(codigo) = upper(new.cupom) and ativo),
    new.empresa,
    case when new.cnpj ~ '^[0-9]{11}$|^[0-9]{14}$' then new.cnpj end,
    new.nome_contato, new.email, new.telefone,
    'solicitacao', new.modulo,
    case new.faixa_usuarios when '3-10' then 10 when '11-25' then 25 when '26-50' then 50 else 51 end,
    new.mensagem, new.id, null)
  on conflict (solicitacao_id) do nothing;
  return new;
end $$;

create trigger tg_solicitacao_vira_lead after insert on public.solicitacoes_acesso
  for each row execute function app.crm_lead_da_solicitacao();

-- Solicitações que já existem entram no funil.
insert into public.crm_leads (afiliado_id, empresa, documento, nome_contato, email, telefone, origem,
                              etapa, interesse, usuarios_estimados, observacao, solicitacao_id, criado_em, criado_por)
select (select a.id from public.afiliados a where upper(a.codigo) = upper(s.cupom) and a.ativo),
       s.empresa,
       case when s.cnpj ~ '^[0-9]{11}$|^[0-9]{14}$' then s.cnpj end,
       s.nome_contato, s.email, s.telefone, 'solicitacao',
       case s.situacao when 'em_contato' then 'em_contato' when 'liberada' then 'qualificado'
                       when 'recusada' then 'perdido' else 'novo' end,
       s.modulo,
       case s.faixa_usuarios when '3-10' then 10 when '11-25' then 25 when '26-50' then 50 else 51 end,
       s.mensagem, s.id, s.criado_em, null
  from public.solicitacoes_acesso s
on conflict (solicitacao_id) do nothing;

-- ---------------------------------------------------------------------
-- 4. Converter lead: cria o cliente e o contato numa ida só
-- ---------------------------------------------------------------------
create or replace function public.crm_converter_lead(p_lead uuid) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  l public.crm_leads;
  v_cliente uuid;
begin
  select * into l from public.crm_leads where id = p_lead and ativo;
  if not found then
    raise exception 'Lead não encontrado.' using errcode = 'P0002';
  end if;
  if l.cliente_id is not null then
    return l.cliente_id;
  end if;

  insert into public.crm_clientes (afiliado_id, nome, documento)
  values (l.afiliado_id, l.empresa, l.documento)
  returning id into v_cliente;

  if l.nome_contato is not null and length(trim(l.nome_contato)) >= 2 then
    insert into public.crm_contatos (afiliado_id, cliente_id, lead_id, nome, email, telefone, decisor)
    values (l.afiliado_id, v_cliente, l.id, l.nome_contato, l.email, l.telefone, true);
  end if;

  update public.crm_leads set etapa = 'convertido', cliente_id = v_cliente where id = l.id;
  return v_cliente;
end $$;
revoke all on function public.crm_converter_lead(uuid) from public, anon;
grant execute on function public.crm_converter_lead(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Números: resumo do funil e desempenho por afiliado
-- ---------------------------------------------------------------------
-- Resumo das 6 etapas, respeitando o RLS de quem pergunta. O operador
-- pode filtrar um afiliado (p_afiliado) ou a venda direta (p_direta).
create or replace function public.crm_resumo(p_afiliado uuid default null, p_direta boolean default false)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  with f as (select p_afiliado as a, p_direta as d),
  l as (select * from public.crm_leads, f where ativo
          and (f.a is null or afiliado_id = f.a) and (not f.d or afiliado_id is null)),
  c as (select * from public.crm_clientes, f where ativo
          and (f.a is null or afiliado_id = f.a) and (not f.d or afiliado_id is null)),
  ct as (select * from public.crm_contatos, f where ativo
          and (f.a is null or afiliado_id = f.a) and (not f.d or afiliado_id is null)),
  o as (select * from public.crm_oportunidades, f where ativo
          and (f.a is null or afiliado_id = f.a) and (not f.d or afiliado_id is null)),
  p as (select * from public.crm_pedidos, f where ativo
          and (f.a is null or afiliado_id = f.a) and (not f.d or afiliado_id is null)),
  pv as (select * from public.crm_posvenda, f where ativo
          and (f.a is null or afiliado_id = f.a) and (not f.d or afiliado_id is null))
  select jsonb_build_object(
    'leads_abertos',       (select count(*) from l where etapa in ('novo','em_contato','qualificado')),
    'leads_sem_contato',   (select count(*) from l where etapa = 'novo' and criado_em < now() - interval '2 days'),
    'contatos',            (select count(*) from ct),
    'contatos_sem_email',  (select count(*) from ct where coalesce(email, '') = ''),
    'clientes',            (select count(*) from c),
    'clientes_sem_pedido', (select count(*) from c where not exists
                              (select 1 from p where p.cliente_id = c.id and p.situacao = 'ativo')),
    'oportunidades_abertas', (select count(*) from o where etapa not in ('ganha','perdida')),
    'pipeline_centavos',   (select coalesce(sum(valor_mensal_centavos), 0) from o where etapa not in ('ganha','perdida')),
    'oportunidades_atrasadas', (select count(*) from o where etapa not in ('ganha','perdida')
                                  and previsao_fechamento < current_date),
    'pedidos_ativos',      (select count(*) from p where situacao = 'ativo'),
    'pedidos_aguardando',  (select count(*) from p where situacao = 'aguardando'),
    'mrr_centavos',        (select coalesce(sum(valor_mensal_centavos), 0) from p where situacao = 'ativo'),
    'posvenda_abertos',    (select count(*) from pv where situacao <> 'resolvido'),
    'posvenda_atrasados',  (select count(*) from pv where situacao <> 'resolvido' and prazo < current_date)
  )
$$;
revoke all on function public.crm_resumo(uuid, boolean) from public, anon;
grant execute on function public.crm_resumo(uuid, boolean) to authenticated;

-- Desempenho por afiliado. O operador vê todos (e a venda direta, sem
-- afiliado); o afiliado vê só a própria linha.
create or replace function public.crm_desempenho()
returns table (
  afiliado_id uuid, afiliado text, leads bigint, leads_convertidos bigint, leads_perdidos bigint,
  oportunidades_abertas bigint, oportunidades_ganhas bigint, oportunidades_perdidas bigint,
  pipeline_centavos bigint, pedidos_ativos bigint, mrr_centavos bigint,
  comissao_a_pagar_centavos bigint, dias_ate_fechar numeric, posvenda_abertos bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_operador boolean := app.eh_admin_plataforma();
  v_meu uuid := app.meu_afiliado_id();
begin
  if not v_operador and v_meu is null then
    raise exception 'Sem permissão para o CRM.' using errcode = '42501';
  end if;
  return query
  with alvo as (
    select a.id, a.nome::text as nome from public.afiliados a
     where (v_operador or a.id = v_meu)
    union all
    select null::uuid, 'Venda direta'::text where v_operador
  ),
  fech as (
    -- Dias do lead até o primeiro pedido ativado do cliente que ele virou.
    select l.afiliado_id, (min(p.ativado_em) - l.criado_em::date)::numeric as dias
      from public.crm_leads l
      join public.crm_pedidos p on p.cliente_id = l.cliente_id and p.ativado_em is not null and p.ativo
     where l.ativo and l.cliente_id is not null
     group by l.id, l.afiliado_id, l.criado_em
  )
  select al.id, al.nome,
    (select count(*) from public.crm_leads x where x.ativo and x.afiliado_id is not distinct from al.id),
    (select count(*) from public.crm_leads x where x.ativo and x.afiliado_id is not distinct from al.id and x.etapa = 'convertido'),
    (select count(*) from public.crm_leads x where x.ativo and x.afiliado_id is not distinct from al.id and x.etapa = 'perdido'),
    (select count(*) from public.crm_oportunidades x where x.ativo and x.afiliado_id is not distinct from al.id and x.etapa not in ('ganha','perdida')),
    (select count(*) from public.crm_oportunidades x where x.ativo and x.afiliado_id is not distinct from al.id and x.etapa = 'ganha'),
    (select count(*) from public.crm_oportunidades x where x.ativo and x.afiliado_id is not distinct from al.id and x.etapa = 'perdida'),
    (select coalesce(sum(x.valor_mensal_centavos), 0)::bigint from public.crm_oportunidades x
      where x.ativo and x.afiliado_id is not distinct from al.id and x.etapa not in ('ganha','perdida')),
    (select count(*) from public.crm_pedidos x where x.ativo and x.afiliado_id is not distinct from al.id and x.situacao = 'ativo'),
    (select coalesce(sum(x.valor_mensal_centavos), 0)::bigint from public.crm_pedidos x
      where x.ativo and x.afiliado_id is not distinct from al.id and x.situacao = 'ativo'),
    -- Comissão a pagar: a que o sistema já calculou das faturas pagas.
    (select coalesce(sum(x.valor_centavos), 0)::bigint from public.comissoes x
      where al.id is not null and x.afiliado_id = al.id and x.status in ('prevista','liberada')),
    (select round(avg(f.dias), 1) from fech f where f.afiliado_id is not distinct from al.id),
    (select count(*) from public.crm_posvenda x where x.ativo and x.afiliado_id is not distinct from al.id and x.situacao <> 'resolvido')
  from alvo al
  order by 11 desc, 2;
end $$;
revoke all on function public.crm_desempenho() from public, anon;
grant execute on function public.crm_desempenho() to authenticated;

-- Afiliados para o filtro do operador (nome e id).
create or replace function public.crm_afiliados() returns table (id uuid, nome text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.nome::text from public.afiliados a
   where app.eh_admin_plataforma()
   order by a.nome
$$;
revoke all on function public.crm_afiliados() from public, anon;
grant execute on function public.crm_afiliados() to authenticated;
