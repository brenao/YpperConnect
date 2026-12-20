-- =====================================================================
-- Plano Pro reforçado no banco (Sprint 11)
--
-- A tela já esconde as funções do Pro no Essencial; aqui o banco recusa
-- a gravação mesmo vinda direto da API do Supabase ou de uma função.
-- Gatilho (e não política) porque várias gravações passam por funções
-- security definer, que não passam pela RLS.
--
-- Vale só para quem entra como usuário (role authenticated). O servidor
-- (service_role), as rotinas e os operadores da plataforma passam.
-- Exclusões continuam liberadas: quem desce para o Essencial consegue
-- limpar vínculos, chaves e webhooks.
--
--   ITSM Pro:     problemas, mudanças, ativos (CMDB), API e webhooks
--   Projetos Pro: backlog (projeto em status backlog) e ausências dos
--                 recursos (capacidade). O cadastro de recursos segue
--                 livre: o Essencial precisa dele para ter responsáveis.
-- =====================================================================

create or replace function app.exigir_pro() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
begin
  if v_role <> 'authenticated' then
    return new;
  end if;
  if app.eh_admin_plataforma() or app.empresa_pro(new.tenant_id) then
    return new;
  end if;
  raise exception 'Este recurso é do plano Pro. Para usar, mude de plano em Administração › Assinatura.'
    using errcode = '42501';
end $$;
revoke all on function app.exigir_pro() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'mudancas', 'mudanca_anexos', 'mudanca_aprovadores', 'mudanca_ativos', 'mudanca_chamados',
    'mudanca_projetos', 'mudanca_sistemas',
    'ativos', 'chamado_ativos',
    'problema_analises',
    'api_chaves', 'webhooks',
    'recurso_ausencias']
  loop
    execute format('drop trigger if exists tg_%s_pro on public.%I', t, t);
    execute format('create trigger tg_%s_pro before insert or update on public.%I
                    for each row execute function app.exigir_pro()', t, t);
  end loop;
end $$;

-- Problema: só ao criar ou ao transformar um chamado em problema.
drop trigger if exists tg_chamados_problema_pro on public.chamados;
create trigger tg_chamados_problema_pro before insert or update of tipo on public.chamados
  for each row when (new.tipo = 'problema') execute function app.exigir_pro();

-- Backlog: projeto que entra (ou volta) para o backlog.
drop trigger if exists tg_projetos_backlog_pro on public.projetos;
create trigger tg_projetos_backlog_pro before insert or update of status on public.projetos
  for each row when (new.status = 'backlog') execute function app.exigir_pro();
