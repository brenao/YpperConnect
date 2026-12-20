-- =====================================================================
-- CMDB (Sprint 12)
--   1. Relações entre ativos (depende de, hospeda, conecta a...) para o
--      mapa de impacto.
--   2. Licenças em uso × compradas: cada licença/software é alocada a
--      uma pessoa ou a um equipamento.
-- Mesmas regras dos ativos: leitura dos internos, escrita da TI, plano Pro.
-- =====================================================================

create table public.ativo_relacoes (
  id          uuid not null default app.uuid_v7(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  origem_id   uuid not null,
  destino_id  uuid not null,
  tipo        text not null check (tipo in ('depende_de', 'hospeda', 'conecta_a', 'usa', 'faz_parte_de')),
  criado_por  uuid default auth.uid(),
  criado_em   timestamptz not null default now(),
  constraint pk_ativo_relacoes primary key (id),
  constraint ck_ativo_relacoes_distintos check (origem_id <> destino_id),
  constraint uq_ativo_relacoes unique (tenant_id, origem_id, destino_id, tipo),
  constraint fk_ativo_relacoes_origem foreign key (tenant_id, origem_id)
    references public.ativos (tenant_id, id) on delete cascade,
  constraint fk_ativo_relacoes_destino foreign key (tenant_id, destino_id)
    references public.ativos (tenant_id, id) on delete cascade
);
create index ix_ativo_relacoes_destino on public.ativo_relacoes (tenant_id, destino_id);

create table public.ativo_licenca_alocacoes (
  id          uuid not null default app.uuid_v7(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  licenca_id  uuid not null,
  usuario_id  uuid,
  ativo_id    uuid,
  criado_por  uuid default auth.uid(),
  criado_em   timestamptz not null default now(),
  constraint pk_ativo_licenca_alocacoes primary key (id),
  constraint ck_alocacao_alvo check ((usuario_id is null) <> (ativo_id is null)),
  constraint fk_alocacao_licenca foreign key (tenant_id, licenca_id)
    references public.ativos (tenant_id, id) on delete cascade,
  constraint fk_alocacao_ativo foreign key (tenant_id, ativo_id)
    references public.ativos (tenant_id, id) on delete cascade,
  constraint fk_alocacao_usuario foreign key (tenant_id, usuario_id)
    references public.tenant_membros (tenant_id, usuario_id) on delete cascade
);
create unique index ux_alocacao_usuario on public.ativo_licenca_alocacoes (licenca_id, usuario_id)
  where usuario_id is not null;
create unique index ux_alocacao_ativo on public.ativo_licenca_alocacoes (licenca_id, ativo_id)
  where ativo_id is not null;

-- Só licença ou software recebe alocação, e sem passar do comprado.
create or replace function app.conferir_alocacao_licenca() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  a public.ativos;
  v_usadas integer;
begin
  select * into a from public.ativos where id = new.licenca_id and tenant_id = new.tenant_id;
  if a.tipo not in ('licenca', 'software') then
    raise exception 'Só licenças e softwares recebem alocação.' using errcode = '22023';
  end if;
  if a.quantidade_licencas is not null then
    select count(*) into v_usadas from public.ativo_licenca_alocacoes where licenca_id = new.licenca_id;
    if v_usadas >= a.quantidade_licencas then
      raise exception 'Todas as % licenças compradas já estão em uso.', a.quantidade_licencas
        using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
create trigger tg_alocacao_conferir before insert on public.ativo_licenca_alocacoes
  for each row execute function app.conferir_alocacao_licenca();

alter table public.ativo_relacoes enable row level security;
alter table public.ativo_licenca_alocacoes enable row level security;
grant select, insert, delete on public.ativo_relacoes, public.ativo_licenca_alocacoes to authenticated;

do $$
declare t text;
begin
  foreach t in array array['ativo_relacoes', 'ativo_licenca_alocacoes'] loop
    execute format('create policy %1$s_ler on public.%1$I for select to authenticated
                    using (app.eh_interno(tenant_id))', t);
    execute format('create policy %1$s_incluir on public.%1$I for insert to authenticated
                    with check (app.eh_ti(tenant_id))', t);
    execute format('create policy %1$s_excluir on public.%1$I for delete to authenticated
                    using (app.eh_ti(tenant_id))', t);
    execute format($f$create policy %1$s_empresa_da_sessao on public.%1$I
      as restrictive for all to authenticated
      using (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())
      with check (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())$f$, t);
    execute format($f$create policy %1$s_plano_incluir on public.%1$I
      as restrictive for insert to authenticated with check (app.escrita_liberada(tenant_id))$f$, t);
    execute format('create trigger tg_%1$s_pro before insert or update on public.%1$I
                    for each row execute function app.exigir_pro()', t);
  end loop;
end $$;
