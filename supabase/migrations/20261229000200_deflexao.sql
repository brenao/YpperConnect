-- =====================================================================
-- Deflexão: quando a pessoa resolve sozinha com um artigo da base de
-- conhecimento e desiste de abrir o chamado. Alimenta a métrica de
-- deflexão (chamados evitados) da Sprint 10.
-- =====================================================================

create table public.chamados_deflexao (
  id          uuid not null default app.uuid_v7(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  usuario_id  uuid references auth.users (id) on delete set null,
  artigo_id   uuid,
  origem      text not null check (origem in ('novo_chamado', 'assistente')),
  criado_em   timestamptz not null default now(),
  constraint pk_chamados_deflexao primary key (id)
);
create index ix_deflexao_tenant on public.chamados_deflexao (tenant_id, criado_em);
alter table public.chamados_deflexao enable row level security;
-- Sem política: escrita e leitura só pelas funções.

create function public.registrar_deflexao(p_tenant uuid, p_artigo uuid, p_origem text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.membro_ativo(p_tenant) then
    raise exception 'Sem acesso a esta empresa.' using errcode = '42501';
  end if;
  insert into public.chamados_deflexao (tenant_id, usuario_id, artigo_id, origem)
  values (p_tenant, auth.uid(), p_artigo, coalesce(p_origem, 'novo_chamado'));
end $$;
revoke all on function public.registrar_deflexao(uuid, uuid, text) from public, anon;
grant execute on function public.registrar_deflexao(uuid, uuid, text) to authenticated;

-- Chamados evitados no período (administradores da empresa e operadores).
create function public.resumo_deflexao(p_tenant uuid, p_desde date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.tem_permissao(p_tenant, 'cadastro.gerenciar') or app.eh_admin_plataforma()) then
    raise exception 'Somente administradores.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'evitados', (select count(*) from public.chamados_deflexao d
                  where d.tenant_id = p_tenant and d.criado_em >= p_desde),
    'abertos', (select count(*) from public.chamados c
                 where c.tenant_id = p_tenant and c.criado_em >= p_desde));
end $$;
revoke all on function public.resumo_deflexao(uuid, date) from public, anon;
grant execute on function public.resumo_deflexao(uuid, date) to authenticated;
