-- =====================================================================
-- Sprint 7: confianca
--
--   - verificacao em duas etapas: a empresa pode exigir de todos; o
--     administrador ve quem ja ativou. O cadastro e a conferencia do
--     codigo sao do Supabase Auth (TOTP, auth.mfa_factors);
--   - pagina de status: incidentes publicados pelo operador da plataforma;
--   - limite de requisicoes por chave da API publica.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Verificacao em duas etapas
-- ---------------------------------------------------------------------
alter table public.tenants add column exigir_2fa boolean not null default false;

-- A empresa exige duas etapas? (qualquer membro ativo pode perguntar)
create or replace function public.empresa_exige_2fa(p_tenant uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select t.exigir_2fa from public.tenants t
                    where t.id = p_tenant
                      and exists (select 1 from public.tenant_membros m
                                   where m.tenant_id = t.id and m.usuario_id = auth.uid()
                                     and m.ativo)), false)
$$;
revoke all on function public.empresa_exige_2fa(uuid) from public, anon;
grant execute on function public.empresa_exige_2fa(uuid) to authenticated;

-- Liga e desliga a exigencia: so administrador da empresa.
create or replace function public.definir_exigir_2fa(p_tenant uuid, p_exigir boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.tem_permissao(p_tenant, 'cadastro.gerenciar') then
    raise exception 'Sem permissao.' using errcode = '42501';
  end if;
  update public.tenants set exigir_2fa = p_exigir where id = p_tenant;
end $$;
revoke all on function public.definir_exigir_2fa(uuid, boolean) from public, anon;
grant execute on function public.definir_exigir_2fa(uuid, boolean) to authenticated;

-- Quem da empresa ja ativou (so administrador ve).
create or replace function public.situacao_2fa_membros(p_tenant uuid)
returns table (usuario_id uuid, nome text, email text, ativo_2fa boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.tem_permissao(p_tenant, 'cadastro.gerenciar') then
    raise exception 'Sem permissao.' using errcode = '42501';
  end if;
  return query
  select m.usuario_id, u.nome, u.email,
         exists (select 1 from auth.mfa_factors f
                  where f.user_id = m.usuario_id and f.status::text = 'verified')
    from public.tenant_membros m
    join public.usuarios u on u.id = m.usuario_id
   where m.tenant_id = p_tenant and m.ativo
   order by u.nome;
end $$;
revoke all on function public.situacao_2fa_membros(uuid) from public, anon;
grant execute on function public.situacao_2fa_membros(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Pagina de status: incidentes da plataforma
-- ---------------------------------------------------------------------
create table public.status_incidentes (
  id           uuid not null default app.uuid_v7(),
  titulo       text not null check (length(trim(titulo)) between 3 and 200),
  descricao    text check (char_length(descricao) <= 5000),
  severidade   text not null check (severidade in ('manutencao', 'degradado', 'indisponivel')),
  componentes  text[] not null default '{}'
               check (componentes <@ array['aplicacao', 'banco', 'login', 'email', 'api']::text[]),
  inicio       timestamptz not null default now(),
  fim          timestamptz,
  criado_por   uuid default auth.uid(),
  criado_em    timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint pk_status_incidentes primary key (id),
  constraint ck_status_periodo check (fim is null or fim >= inicio)
);
create index ix_status_incidentes_inicio on public.status_incidentes (inicio desc);
create trigger tg_status_incidentes_atualizado before update on public.status_incidentes
  for each row execute function app.tocar_atualizado_em();

revoke all on public.status_incidentes from anon, authenticated;
grant select, insert, update, delete on public.status_incidentes to authenticated;
alter table public.status_incidentes enable row level security;
-- A pagina publica le pela chave de servico; aqui, so o operador da plataforma.
create policy status_incidentes_operador on public.status_incidentes for all to authenticated
  using (app.eh_admin_plataforma()) with check (app.eh_admin_plataforma());

-- ---------------------------------------------------------------------
-- 3. Limite de requisicoes da API: contagem por chave e por minuto
-- ---------------------------------------------------------------------
create table public.api_uso (
  chave_id  uuid not null references public.api_chaves (id) on delete cascade,
  minuto    timestamptz not null,
  contagem  integer not null default 0,
  constraint pk_api_uso primary key (chave_id, minuto)
);
revoke all on public.api_uso from anon, authenticated;
alter table public.api_uso enable row level security;

-- Soma uma chamada e devolve quantas a chave ja fez neste minuto.
create or replace function public.contar_uso_api(p_chave uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_minuto timestamptz := date_trunc('minute', now());
  v_total integer;
begin
  insert into public.api_uso (chave_id, minuto, contagem) values (p_chave, v_minuto, 1)
  on conflict (chave_id, minuto) do update set contagem = public.api_uso.contagem + 1
  returning contagem into v_total;
  -- Faxina barata: so o que passou de um dia, de vez em quando.
  if v_total = 1 and random() < 0.02 then
    delete from public.api_uso where minuto < now() - interval '1 day';
  end if;
  return v_total;
end $$;
revoke all on function public.contar_uso_api(uuid) from public, anon, authenticated;
grant execute on function public.contar_uso_api(uuid) to service_role;
