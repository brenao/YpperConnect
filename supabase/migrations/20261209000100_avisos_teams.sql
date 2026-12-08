-- =====================================================================
-- Avisos de chamados em canais do Microsoft Teams
--
-- Regras de produto:
--   - o administrador cola o link de webhook do app Workflows do Teams
--     ("Enviar alertas de webhook para um canal") e escolhe os eventos;
--   - canal sem equipe = canal geral da empresa (recebe de todos os
--     chamados); canal com equipe = so os chamados daquela equipe;
--   - um canal por equipe e um canal geral por empresa;
--   - filtro opcional por prioridade (ex.: so P1 e P2 no canal geral);
--   - o link e um segredo: so o administrador le e altera. O envio e
--     feito pelo servidor com a chave de servico;
--   - so links do Workflows (Power Automate / Logic Apps) sao aceitos.
--     Impede que o servidor seja usado para chamar enderecos internos.
-- =====================================================================

create table public.canais_teams (
  id               uuid not null default app.uuid_v7(),
  tenant_id        uuid not null default app.tenant_corrente()
                   references public.tenants (id) on delete cascade,
  equipe_id        uuid,
  nome             text not null check (length(trim(nome)) between 2 and 80),
  webhook_url      text not null check (
                     length(webhook_url) <= 2048
                     and webhook_url ~* '^https://[a-z0-9.-]+\.(logic\.azure\.com|powerplatform\.com|powerautomate\.com)(:443)?/'),
  eventos          text[] not null default array['aberto', 'atribuido', 'resolvido', 'reaberto']
                   check (cardinality(eventos) > 0
                          and eventos <@ array['aberto', 'atribuido', 'atividade', 'resolvido', 'reaberto']),
  -- null = todas as prioridades
  prioridades      text[] check (prioridades is null
                                 or (cardinality(prioridades) > 0
                                     and prioridades <@ array['P1', 'P2', 'P3', 'P4'])),
  ativo            boolean not null default true,
  ultimo_envio_em  timestamptz,
  ultimo_erro      text,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  constraint pk_canais_teams primary key (id),
  constraint fk_canais_teams_equipe foreign key (tenant_id, equipe_id)
    references public.equipes (tenant_id, id) on delete cascade
);

-- Um canal geral por empresa e um por equipe.
create unique index ux_canais_teams_equipe
  on public.canais_teams (tenant_id, coalesce(equipe_id, '00000000-0000-0000-0000-000000000000'::uuid));

create trigger tg_canais_teams_atualizado before update on public.canais_teams
  for each row execute function app.tocar_atualizado_em();

revoke all on public.canais_teams from anon;
alter table public.canais_teams enable row level security;

-- Leitura tambem so do administrador: o link da acesso de escrita ao canal.
create policy canais_teams_ler on public.canais_teams for select to authenticated
  using (app.tem_permissao(tenant_id, 'cadastro.gerenciar'));
create policy canais_teams_incluir on public.canais_teams for insert to authenticated
  with check (app.tem_permissao(tenant_id, 'cadastro.gerenciar'));
create policy canais_teams_alterar on public.canais_teams for update to authenticated
  using (app.tem_permissao(tenant_id, 'cadastro.gerenciar'))
  with check (app.tem_permissao(tenant_id, 'cadastro.gerenciar'));
create policy canais_teams_excluir on public.canais_teams for delete to authenticated
  using (app.tem_permissao(tenant_id, 'cadastro.gerenciar'));

-- As mesmas restritivas das outras tabelas da empresa (adaptador e plano).
create policy canais_teams_empresa_da_sessao on public.canais_teams
  as restrictive for all to authenticated
  using (app.tenant_corrente() is null or tenant_id = app.tenant_corrente())
  with check (app.tenant_corrente() is null or tenant_id = app.tenant_corrente());
create policy canais_teams_plano_incluir on public.canais_teams
  as restrictive for insert to authenticated with check (app.escrita_liberada(tenant_id));
create policy canais_teams_plano_alterar on public.canais_teams
  as restrictive for update to authenticated using (app.escrita_liberada(tenant_id));

-- Resultado do ultimo envio: gravado pelo servidor (chave de servico),
-- nunca pela tela.
revoke update on public.canais_teams from authenticated;
grant update (equipe_id, nome, webhook_url, eventos, prioridades, ativo)
  on public.canais_teams to authenticated;
