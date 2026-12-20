-- =====================================================================
-- Códigos de recuperação da verificação em duas etapas (Sprint 12)
--
-- O Supabase não tem códigos de recuperação. Aqui: 10 códigos de uso
-- único por pessoa, guardados só como hash (SHA-256, calculado no
-- servidor). Usar um código remove o aplicativo autenticador da conta;
-- a pessoa entra e cadastra de novo. Limite: 5 tentativas por hora.
-- =====================================================================

create table public.mfa_recuperacao (
  id          uuid not null default app.uuid_v7(),
  usuario_id  uuid not null references auth.users (id) on delete cascade,
  hash        text not null check (hash ~ '^[0-9a-f]{64}$'),
  usado_em    timestamptz,
  criado_em   timestamptz not null default now(),
  constraint pk_mfa_recuperacao primary key (id)
);
create index ix_mfa_recuperacao_usuario on public.mfa_recuperacao (usuario_id);
alter table public.mfa_recuperacao enable row level security;
-- Sem política: só as funções abaixo leem e gravam.

create table public.mfa_recuperacao_tentativas (
  usuario_id uuid not null references auth.users (id) on delete cascade,
  criado_em  timestamptz not null default now()
);
create index ix_mfa_rec_tent on public.mfa_recuperacao_tentativas (usuario_id, criado_em);
alter table public.mfa_recuperacao_tentativas enable row level security;

-- Gera (substitui) os códigos. Só com a sessão já confirmada no 2FA.
create or replace function public.gerar_codigos_recuperacao(p_hashes text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Entre no sistema.' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'Confirme o código do aplicativo antes de gerar os códigos de recuperação.'
      using errcode = '42501';
  end if;
  if coalesce(array_length(p_hashes, 1), 0) <> 10 then
    raise exception 'São 10 códigos.' using errcode = '22023';
  end if;
  delete from public.mfa_recuperacao where usuario_id = v_uid;
  insert into public.mfa_recuperacao (usuario_id, hash)
  select v_uid, lower(h) from unnest(p_hashes) h;
end $$;
revoke all on function public.gerar_codigos_recuperacao(text[]) from public, anon;
grant execute on function public.gerar_codigos_recuperacao(text[]) to authenticated;

-- Quantos códigos ainda valem.
create or replace function public.codigos_recuperacao_restantes() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.mfa_recuperacao
   where usuario_id = auth.uid() and usado_em is null
$$;
revoke all on function public.codigos_recuperacao_restantes() from public, anon;
grant execute on function public.codigos_recuperacao_restantes() to authenticated;

-- Usa um código (sessão ainda no primeiro nível). true = valeu.
create or replace function public.usar_codigo_recuperacao(p_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Entre no sistema.' using errcode = '42501';
  end if;
  if (select count(*) from public.mfa_recuperacao_tentativas
       where usuario_id = v_uid and criado_em > now() - interval '1 hour') >= 5 then
    raise exception 'Muitas tentativas. Aguarde uma hora e tente de novo.' using errcode = '54000';
  end if;
  select id into v_id from public.mfa_recuperacao
   where usuario_id = v_uid and hash = lower(p_hash) and usado_em is null
   limit 1;
  if v_id is null then
    insert into public.mfa_recuperacao_tentativas (usuario_id) values (v_uid);
    return false;
  end if;
  update public.mfa_recuperacao set usado_em = now() where id = v_id;
  return true;
end $$;
revoke all on function public.usar_codigo_recuperacao(text) from public, anon;
grant execute on function public.usar_codigo_recuperacao(text) to authenticated;
