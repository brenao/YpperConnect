-- =====================================================================
-- CNPJ da empresa: obrigatorio no cadastro pelo painel e unico.
--
-- Regras de produto:
--   - toda empresa criada pelo painel da plataforma informa o CNPJ;
--   - um CNPJ so pode ter uma empresa ativa no BeagleOne;
--   - no checkout, quem contrata com CNPJ tem esse CNPJ gravado na
--     empresa (na mesma transacao: CNPJ repetido desfaz a contratacao).
--     Contratacao com CPF nao preenche o CNPJ;
--   - empresas antigas ficam sem CNPJ ate alguem informar.
-- =====================================================================

create or replace function app.cnpj_valido(p text) returns boolean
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

alter table public.tenants
  add column cnpj text constraint ck_tenants_cnpj check (cnpj is null or app.cnpj_valido(cnpj));

create unique index ux_tenants_cnpj on public.tenants (cnpj)
  where cnpj is not null and excluido_em is null;

-- ---------------------------------------------------------------------
-- Painel da plataforma: criar empresa passa a exigir o CNPJ.
-- ---------------------------------------------------------------------
drop function public.criar_empresa(text, text, uuid);

create function public.criar_empresa(p_nome text, p_slug text, p_admin uuid, p_cnpj text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_cnpj text := regexp_replace(coalesce(p_cnpj, ''), '[^0-9]', '', 'g');
  v_tenant uuid;
begin
  perform app.exigir_admin_plataforma();
  if not app.cnpj_valido(v_cnpj) then
    raise exception 'CNPJ inválido.' using errcode = '22023';
  end if;
  if exists (select 1 from public.tenants where cnpj = v_cnpj and excluido_em is null) then
    raise exception 'Já existe uma empresa com este CNPJ.' using errcode = '23505';
  end if;
  if exists (select 1 from public.tenants where slug = lower(p_slug) and excluido_em is null) then
    raise exception 'Já existe uma empresa com o identificador "%".', p_slug using errcode = '23505';
  end if;
  v_tenant := app.provisionar_tenant(trim(p_nome), lower(trim(p_slug)), p_admin);
  update public.tenants set cnpj = v_cnpj where id = v_tenant;
  return v_tenant;
end $$;

revoke all on function public.criar_empresa(text, text, uuid, text) from public, anon;
grant execute on function public.criar_empresa(text, text, uuid, text) to authenticated;

-- Lista do painel com o CNPJ.
drop function public.listar_empresas();

create function public.listar_empresas()
returns table (id uuid, nome text, slug text, cnpj text, criado_em timestamptz,
               usuarios bigint, chamados bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.exigir_admin_plataforma();
  return query
    select t.id, t.nome, t.slug, t.cnpj, t.criado_em,
           (select count(*) from public.tenant_membros m where m.tenant_id = t.id and m.ativo),
           (select count(*) from public.chamados c where c.tenant_id = t.id and c.excluido_em is null)
      from public.tenants t
     where t.excluido_em is null
     order by t.nome;
end $$;

revoke all on function public.listar_empresas() from public, anon;
grant execute on function public.listar_empresas() to authenticated;

-- ---------------------------------------------------------------------
-- Checkout: contratou com CNPJ, a empresa fica com esse CNPJ.
-- ---------------------------------------------------------------------
create or replace function app.cnpj_da_assinatura() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.documento_cliente ~ '^[0-9]{14}$' then
    -- Repetido: ux_tenants_cnpj recusa e a contratacao inteira desfaz.
    update public.tenants set cnpj = new.documento_cliente
     where id = new.tenant_id and cnpj is distinct from new.documento_cliente;
  end if;
  return new;
end $$;

create trigger tg_assinaturas_cnpj
  after insert or update of documento_cliente on public.assinaturas
  for each row execute function app.cnpj_da_assinatura();
