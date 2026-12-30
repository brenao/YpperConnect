-- =====================================================================
-- Projeto ágil: gestão só pelo kanban, com tamanho em pontos e
-- planning poker.
--
-- O projeto escolhe na criação como será gerido:
--   - cronograma: o de sempre (tarefas com datas, Gantt, baseline);
--   - agil: sem cronograma. O trabalho é uma lista de cards no kanban,
--     cada um com tamanho em pontos (Fibonacci) estimado pelo time no
--     planning poker.
--
-- O card continua sendo uma linha de projeto_tarefas: as datas existem
-- (a coluna é obrigatória) mas não são exibidas nem cobradas no ágil.
-- =====================================================================

alter table public.projetos
  add column metodologia text not null default 'cronograma'
    check (metodologia in ('cronograma', 'agil'));

alter table public.projeto_tarefas
  add column descricao      text check (char_length(descricao) <= 4000),
  add column pontos         smallint check (pontos in (0, 1, 2, 3, 5, 8, 13, 21, 40, 100)),
  add column poker_rodada   integer not null default 1 check (poker_rodada >= 1),
  add column poker_revelado boolean not null default false;

-- Votos do planning poker: um por pessoa, por card e por rodada.
-- "?" = não sei; "cafe" = preciso de uma pausa. Nenhum dos dois conta na média.
create table public.projeto_poker_votos (
  tenant_id  uuid not null default app.tenant_corrente() references public.tenants (id) on delete cascade,
  tarefa_id  uuid not null,
  rodada     integer not null,
  usuario_id uuid not null default auth.uid(),
  valor      text not null check (valor in ('0','1','2','3','5','8','13','21','40','100','?','cafe')),
  votado_em  timestamptz not null default now(),
  constraint pk_projeto_poker_votos primary key (tenant_id, tarefa_id, rodada, usuario_id),
  constraint fk_poker_tarefa foreign key (tenant_id, tarefa_id)
    references public.projeto_tarefas (tenant_id, id) on delete cascade
);

-- O voto vale para a rodada aberta do card e só enquanto ela não foi revelada.
create or replace function app.poker_validar_voto() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t record;
begin
  select poker_rodada, poker_revelado into t
    from public.projeto_tarefas
   where tenant_id = new.tenant_id and id = new.tarefa_id and ativo;
  if not found then
    raise exception 'Card não encontrado.' using errcode = 'P0002';
  end if;
  if new.rodada <> t.poker_rodada then
    raise exception 'Esta rodada já foi encerrada.' using errcode = '22023';
  end if;
  if t.poker_revelado then
    raise exception 'Os votos já foram revelados. Peça uma nova rodada para votar de novo.' using errcode = '22023';
  end if;
  new.votado_em := now();
  return new;
end $$;
create trigger tg_poker_validar before insert or update on public.projeto_poker_votos
  for each row execute function app.poker_validar_voto();

revoke all on public.projeto_poker_votos from anon, authenticated;
grant select, insert, update on public.projeto_poker_votos to authenticated;
alter table public.projeto_poker_votos enable row level security;
-- Cada um lê e grava só o próprio voto: os dos outros só aparecem pela
-- função abaixo, e só depois de revelados (senão o primeiro voto ancora os demais).
create policy poker_votos_proprio on public.projeto_poker_votos for all to authenticated
  using (app.eh_interno(tenant_id) and usuario_id = auth.uid())
  with check (app.eh_interno(tenant_id) and usuario_id = auth.uid());

-- Estado da mesa: quem já votou, e os valores só depois de revelados.
create or replace function public.poker_estado(p_tarefa uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t record;
begin
  select tenant_id, poker_rodada, poker_revelado, pontos into t
    from public.projeto_tarefas where id = p_tarefa and ativo;
  if not found or not app.eh_interno(t.tenant_id) then
    raise exception 'Card não encontrado.' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'rodada',   t.poker_rodada,
    'revelado', t.poker_revelado,
    'pontos',   t.pontos,
    'votos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'usuarioId', v.usuario_id,
               'nome',      coalesce(u.nome, 'Participante'),
               'eu',        v.usuario_id = auth.uid(),
               'valor',     case when t.poker_revelado or v.usuario_id = auth.uid() then v.valor end)
             order by v.votado_em)
        from public.projeto_poker_votos v
        left join public.usuarios u on u.id = v.usuario_id
       where v.tenant_id = t.tenant_id and v.tarefa_id = p_tarefa and v.rodada = t.poker_rodada
    ), '[]'::jsonb));
end $$;
revoke all on function public.poker_estado(uuid) from public, anon;
grant execute on function public.poker_estado(uuid) to authenticated;
