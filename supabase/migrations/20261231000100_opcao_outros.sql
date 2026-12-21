-- =====================================================================
-- Opção "Outros" em Serviço do catálogo e Sistema afetado
--
-- Quem abre o chamado nem sempre acha o serviço ou o sistema certo. Cada
-- empresa passa a ter um serviço e um sistema "Outros" (cadastros de
-- verdade: entram no SLA, na fila do Service Desk e nos relatórios). A TI
-- reclassifica o chamado depois, se precisar. A empresa pode desativar.
-- =====================================================================

create or replace function app.garantir_outros(p_tenant uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_equipe uuid := (select id from public.equipes
                     where tenant_id = p_tenant and nome = 'Service Desk' limit 1);
begin
  if not exists (select 1 from public.servicos
                  where tenant_id = p_tenant and lower(nome) = 'outros') then
    insert into public.servicos (tenant_id, nome, descricao, tipo_padrao, sla_horas, equipe_id)
    values (p_tenant, 'Outros',
            'Quando nenhum outro serviço se aplica. A TI reclassifica o chamado se precisar.',
            'incidente', 24, v_equipe);
  end if;
  if not exists (select 1 from public.sistemas
                  where tenant_id = p_tenant and lower(nome) = 'outros') then
    insert into public.sistemas (tenant_id, nome, descricao, tipo, equipe_id, criticidade)
    values (p_tenant, 'Outros',
            'Quando o sistema afetado não está na lista. A TI reclassifica o chamado se precisar.',
            'aplicacao', v_equipe, 'baixa');
  end if;
end $$;
revoke all on function app.garantir_outros(uuid) from public, anon, authenticated;

create or replace function app.criar_catalogo_inicial(p_tenant uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.servicos where tenant_id = p_tenant)
     or exists (select 1 from public.sistemas where tenant_id = p_tenant) then
    perform app.garantir_outros(p_tenant);
    return;
  end if;

  insert into public.servicos
    (tenant_id, nome, categoria_id, descricao, tipo_padrao, sla_horas, equipe_id)
  select p_tenant, v.nome,
         (select id from public.categorias
           where tenant_id = p_tenant and escopo = 'servico' and nome = v.categoria),
         v.descricao, v.tipo, v.sla,
         (select id from public.equipes where tenant_id = p_tenant and nome = v.equipe)
    from (values
      ('Acesso a sistemas', 'Acessos',
       'Criação, alteração e revogação de acessos a sistemas corporativos.',
       'requisicao', 24, 'Service Desk'),
      ('Estação de trabalho', 'Infraestrutura',
       'Instalação, configuração e manutenção de computadores e periféricos.',
       'requisicao', 24, 'Service Desk'),
      ('Rede e conectividade', 'Infraestrutura',
       'Links, switches, Wi-Fi e conectividade entre unidades.',
       'incidente', 8, 'Infraestrutura'),
      ('Sistemas corporativos', 'Sistemas',
       'Suporte funcional e técnico aos sistemas de negócio.',
       'incidente', 4, 'Sistemas'),
      ('E-mail e colaboração', 'Sistemas',
       'Caixas postais, listas de distribuição e ferramentas de colaboração.',
       'requisicao', 24, 'Service Desk'),
      ('Relatórios e indicadores', 'Sistemas',
       'Extrações, painéis e relatórios gerenciais.',
       'melhoria', 72, 'Sistemas')
    ) as v(nome, categoria, descricao, tipo, sla, equipe);

  insert into public.sistemas (tenant_id, nome, tipo, categoria_id, equipe_id, criticidade)
  select p_tenant, v.nome, v.tipo,
         (select id from public.categorias
           where tenant_id = p_tenant and escopo = 'sistema' and nome = v.categoria),
         (select id from public.equipes where tenant_id = p_tenant and nome = v.equipe),
         v.criticidade
    from (values
      ('ERP', 'aplicacao', 'Aplicações', 'Sistemas', 'alta'),
      ('Portal do Colaborador', 'aplicacao', 'Aplicações', 'Service Desk', 'media'),
      ('Active Directory', 'infraestrutura', 'Infraestrutura', 'Infraestrutura', 'alta'),
      ('E-mail corporativo', 'infraestrutura', 'Infraestrutura', 'Service Desk', 'alta'),
      ('Rede e Wi-Fi', 'infraestrutura', 'Infraestrutura', 'Infraestrutura', 'alta')
    ) as v(nome, tipo, categoria, equipe, criticidade)
  on conflict do nothing;

  perform app.garantir_outros(p_tenant);
end $$;
revoke all on function app.criar_catalogo_inicial(uuid) from public, anon, authenticated;

-- Empresas que já existem.
do $$
declare t uuid;
begin
  for t in select id from public.tenants loop
    perform app.garantir_outros(t);
  end loop;
end $$;
