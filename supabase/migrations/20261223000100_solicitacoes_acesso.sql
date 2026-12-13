-- =====================================================================
-- Solicitacao de acesso (dez/2026)
--
-- O cliente novo nao entra mais direto pela contratacao: ele pede acesso
-- (empresa, CNPJ, faixa de usuarios, integracao, terceiros abrindo
-- chamados) e a equipe BeagleOne entra em contato e libera pelo painel
-- da plataforma, que cria a empresa e envia o e-mail de acesso.
--
--   - registrar_solicitacao_acesso: so o servidor (service_role), com
--     limite por IP (5 por hora) e por CNPJ (3 por dia);
--   - leitura e mudanca de situacao: so o operador da plataforma.
-- =====================================================================

create table public.solicitacoes_acesso (
  id                uuid not null default app.uuid_v7(),
  nome_contato      text not null check (length(trim(nome_contato)) between 2 and 120),
  email             text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 200),
  telefone          text check (char_length(telefone) <= 30),
  empresa           text not null check (length(trim(empresa)) between 2 and 160),
  cnpj              text not null check (app.cnpj_valido(cnpj)),
  faixa_usuarios    text not null check (faixa_usuarios in ('3-10','11-25','26-50','51+')),
  modulo            text check (modulo in ('itsm','projetos','suite','nao_sei')),
  integracao        boolean not null default false,
  integracao_qual   text check (char_length(integracao_qual) <= 500),
  terceiros         boolean not null default false,
  terceiros_qual    text check (char_length(terceiros_qual) <= 500),
  mensagem          text check (char_length(mensagem) <= 2000),
  cupom             text check (char_length(cupom) <= 40),
  situacao          text not null default 'nova'
                    check (situacao in ('nova','em_contato','liberada','recusada')),
  observacao        text check (char_length(observacao) <= 2000),
  ip_hash           text,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  constraint pk_solicitacoes_acesso primary key (id)
);
create index ix_solicitacoes_acesso_criado on public.solicitacoes_acesso (criado_em desc);
create trigger tg_solicitacoes_acesso_atualizado before update on public.solicitacoes_acesso
  for each row execute function app.tocar_atualizado_em();

revoke all on public.solicitacoes_acesso from anon, authenticated;
grant select, update on public.solicitacoes_acesso to authenticated;
alter table public.solicitacoes_acesso enable row level security;
create policy solicitacoes_acesso_operador on public.solicitacoes_acesso for all to authenticated
  using (app.eh_admin_plataforma()) with check (app.eh_admin_plataforma());

-- Registro pela pagina publica (via servidor). Devolve o id, ou null se
-- passou do limite (a tela responde igual, sem dar pista).
create or replace function public.registrar_solicitacao_acesso(
  p_nome text, p_email text, p_telefone text, p_empresa text, p_cnpj text,
  p_faixa text, p_modulo text, p_integracao boolean, p_integracao_qual text,
  p_terceiros boolean, p_terceiros_qual text, p_mensagem text, p_cupom text, p_ip_hash text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_cnpj text := regexp_replace(coalesce(p_cnpj, ''), '[^0-9]', '', 'g');
  v_id uuid;
begin
  if p_ip_hash is not null and (select count(*) from public.solicitacoes_acesso
       where ip_hash = p_ip_hash and criado_em > now() - interval '1 hour') >= 5 then
    return null;
  end if;
  if (select count(*) from public.solicitacoes_acesso
       where cnpj = v_cnpj and criado_em > now() - interval '1 day') >= 3 then
    return null;
  end if;
  insert into public.solicitacoes_acesso (nome_contato, email, telefone, empresa, cnpj, faixa_usuarios,
      modulo, integracao, integracao_qual, terceiros, terceiros_qual, mensagem, cupom, ip_hash)
  values (trim(p_nome), lower(trim(p_email)), nullif(trim(p_telefone), ''), trim(p_empresa), v_cnpj,
      p_faixa, p_modulo, coalesce(p_integracao, false), nullif(trim(p_integracao_qual), ''),
      coalesce(p_terceiros, false), nullif(trim(p_terceiros_qual), ''), nullif(trim(p_mensagem), ''),
      nullif(trim(p_cupom), ''), p_ip_hash)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.registrar_solicitacao_acesso(text,text,text,text,text,text,text,boolean,text,boolean,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.registrar_solicitacao_acesso(text,text,text,text,text,text,text,boolean,text,boolean,text,text,text,text)
  to service_role;

-- E-mails dos operadores da plataforma, para o aviso de nova solicitacao.
create or replace function public.emails_operadores_plataforma() returns setof text
language sql stable security definer set search_path = '' as $$
  select u.email::text from public.plataforma_admins p join auth.users u on u.id = p.usuario_id
   where u.email is not null
$$;
revoke all on function public.emails_operadores_plataforma() from public, anon, authenticated;
grant execute on function public.emails_operadores_plataforma() to service_role;
