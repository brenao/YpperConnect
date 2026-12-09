-- =====================================================================
-- Painel da plataforma: editar nome e CNPJ da empresa.
--
-- O identificador (slug) nao muda: ele e a chave da empresa na sessao
-- de quem esta logado e nos comandos de manutencao.
-- =====================================================================

create function public.atualizar_empresa(p_id uuid, p_nome text, p_cnpj text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_cnpj text := regexp_replace(coalesce(p_cnpj, ''), '[^0-9]', '', 'g');
begin
  perform app.exigir_admin_plataforma();
  if length(trim(coalesce(p_nome, ''))) < 2 then
    raise exception 'Informe o nome da empresa.' using errcode = '22023';
  end if;
  if not app.cnpj_valido(v_cnpj) then
    raise exception 'CNPJ inválido.' using errcode = '22023';
  end if;
  if exists (select 1 from public.tenants
              where cnpj = v_cnpj and excluido_em is null and id <> p_id) then
    raise exception 'Já existe uma empresa com este CNPJ.' using errcode = '23505';
  end if;

  update public.tenants
     set nome = trim(p_nome), cnpj = v_cnpj
   where id = p_id and excluido_em is null;
  if not found then
    raise exception 'Empresa nao encontrada.' using errcode = 'P0002';
  end if;
end $$;

revoke all on function public.atualizar_empresa(uuid, text, text) from public, anon;
grant execute on function public.atualizar_empresa(uuid, text, text) to authenticated;
