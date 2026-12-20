-- =====================================================================
-- Usuários e documento (Sprint 12)
--   1. CPF no lugar do CNPJ: consultor sem empresa aberta também pode
--      pedir acesso e ter a sua "empresa" no BeagleOne. O campo continua
--      se chamando cnpj; app.cnpj_valido passa a aceitar os dois.
--   2. Operador da plataforma altera administrador e perfil de acesso de
--      um usuário, com registro na auditoria.
-- =====================================================================

-- 1. CPF ----------------------------------------------------------------
create or replace function app.cpf_valido(p text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  d int[];
  s int;
  dv int;
begin
  if p is null or p !~ '^[0-9]{11}$' or p ~ '^(.)\1{10}$' then
    return false;
  end if;
  select array_agg(substr(p, i, 1)::int order by i) into d from generate_series(1, 11) i;
  s := 0;
  for i in 1..9 loop s := s + d[i] * (11 - i); end loop;
  dv := (s * 10) % 11; if dv = 10 then dv := 0; end if;
  if dv <> d[10] then return false; end if;
  s := 0;
  for i in 1..10 loop s := s + d[i] * (12 - i); end loop;
  dv := (s * 10) % 11; if dv = 10 then dv := 0; end if;
  return dv = d[11];
end $$;

create or replace function app.cnpj_puro_valido(p text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  d int[];
  pesos1 int[] := array[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  pesos2 int[] := array[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  s int;
  dv int;
begin
  if p is null or p !~ '^[0-9]{14}$' or p ~ '^(.)\1{13}$' then
    return false;
  end if;
  select array_agg(substr(p, i, 1)::int order by i) into d from generate_series(1, 14) i;
  s := 0;
  for i in 1..12 loop s := s + d[i] * pesos1[i]; end loop;
  dv := case when s % 11 < 2 then 0 else 11 - s % 11 end;
  if dv <> d[13] then return false; end if;
  s := 0;
  for i in 1..13 loop s := s + d[i] * pesos2[i]; end loop;
  dv := case when s % 11 < 2 then 0 else 11 - s % 11 end;
  return dv = d[14];
end $$;

-- Documento da empresa: CNPJ ou CPF. Vale para tenants, solicitações,
-- criar e editar empresa (todos já chamam esta função).
create or replace function app.cnpj_valido(p text) returns boolean
language sql immutable set search_path = '' as $$
  select app.cnpj_puro_valido(p) or app.cpf_valido(p)
$$;

-- 2. Operador altera acesso ---------------------------------------------
create or replace function public.perfis_empresa_plataforma(p_tenant uuid)
returns table (id uuid, nome text, cargo text, area text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.exigir_admin_plataforma();
  return query
    select pa.id, pa.nome, pa.cargo, pa.area
      from public.perfis_acesso pa
     where pa.tenant_id = p_tenant
     order by pa.nome;
end $$;
revoke all on function public.perfis_empresa_plataforma(uuid) from public, anon;
grant execute on function public.perfis_empresa_plataforma(uuid) to authenticated;

create or replace function public.plataforma_definir_acesso(
  p_tenant uuid, p_usuario uuid, p_admin boolean, p_perfil uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.tenant_membros;
  v_depois public.tenant_membros;
begin
  perform app.exigir_admin_plataforma();
  select * into m from public.tenant_membros where tenant_id = p_tenant and usuario_id = p_usuario;
  if m.usuario_id is null then
    raise exception 'Usuário não pertence a esta empresa.' using errcode = 'P0002';
  end if;
  if p_perfil is not null and not exists (
       select 1 from public.perfis_acesso where id = p_perfil and tenant_id = p_tenant) then
    raise exception 'Perfil não é desta empresa.' using errcode = '22023';
  end if;
  if m.admin and not coalesce(p_admin, false) and not exists (
       select 1 from public.tenant_membros
        where tenant_id = p_tenant and admin and ativo and usuario_id <> p_usuario) then
    raise exception 'A empresa precisa de pelo menos um administrador ativo.' using errcode = '22023';
  end if;

  update public.tenant_membros
     set admin = coalesce(p_admin, false), perfil_id = p_perfil
   where tenant_id = p_tenant and usuario_id = p_usuario
  returning * into v_depois;

  insert into public.auditoria (tenant_id, tabela, registro_id, operacao, usuario_id, antes, depois)
  values (p_tenant, 'tenant_membros', p_usuario::text, 'PLATAFORMA_ACESSO', auth.uid(),
          jsonb_build_object('admin', m.admin, 'perfil_id', m.perfil_id),
          jsonb_build_object('admin', v_depois.admin, 'perfil_id', v_depois.perfil_id));
end $$;
revoke all on function public.plataforma_definir_acesso(uuid, uuid, boolean, uuid) from public, anon;
grant execute on function public.plataforma_definir_acesso(uuid, uuid, boolean, uuid) to authenticated;

-- Lista de usuários da plataforma passa a devolver o perfil_id.
drop function if exists public.usuarios_empresa_plataforma(uuid);
create function public.usuarios_empresa_plataforma(p_tenant uuid)
returns table (usuario_id uuid, nome text, email text, admin boolean, ativo boolean,
               ultimo_acesso timestamptz, convite_pendente boolean,
               perfil text, cargo text, area text, departamento text, equipe text,
               cadastrado_em timestamptz, perfil_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.exigir_admin_plataforma();
  return query
    select m.usuario_id, p.nome, coalesce(p.email, u.email::text), m.admin, m.ativo,
           u.last_sign_in_at,
           (u.last_sign_in_at is null and coalesce(u.encrypted_password, '') = ''),
           pa.nome, pa.cargo, pa.area, coalesce(d.nome, m.departamento), e.nome,
           m.criado_em, m.perfil_id
      from public.tenant_membros m
      join auth.users u on u.id = m.usuario_id
      left join public.usuarios p on p.id = m.usuario_id
      left join public.perfis_acesso pa on pa.id = m.perfil_id
      left join public.departamentos d on d.id = m.departamento_id
      left join public.equipes e on e.id = m.equipe_id
     where m.tenant_id = p_tenant
     order by m.ativo desc, p.nome;
end $$;
revoke all on function public.usuarios_empresa_plataforma(uuid) from public, anon;
grant execute on function public.usuarios_empresa_plataforma(uuid) to authenticated;
