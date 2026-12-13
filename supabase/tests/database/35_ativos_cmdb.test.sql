-- Ativos / CMDB: cadastro, permissoes, vinculos, exclusao logica,
-- isolamento e avisos de vencimento.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(19);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000035aa', 'ana@alfa35.com'),  -- admin da Alfa
  ('00000000-0000-0000-0000-0000000035bb', 'beto@beta35.com'), -- admin da Beta
  ('00000000-0000-0000-0000-0000000035cc', 'caio@alfa35.com'), -- Analista de TI
  ('00000000-0000-0000-0000-0000000035dd', 'rui@alfa35.com');  -- Usuario final

create temp table t as
select app.provisionar_tenant('Alfa', 'alfa35', '00000000-0000-0000-0000-0000000035aa') as alfa,
       app.provisionar_tenant('Beta', 'beta35', '00000000-0000-0000-0000-0000000035bb') as beta;
grant select on t to authenticated;
update public.assinaturas a set status = 'teste', teste_ate = current_date + 10
  from t where a.tenant_id in (t.alfa, t.beta);

insert into public.tenant_membros (tenant_id, usuario_id, tipo, equipe_id, perfil_id)
select t.alfa, '00000000-0000-0000-0000-0000000035cc', 'interno',
       (select id from public.equipes e where e.tenant_id = t.alfa and e.nome = 'Infraestrutura'),
       (select id from public.perfis_acesso p where p.tenant_id = t.alfa and p.nome = 'Analista de TI')
  from t;
insert into public.tenant_membros (tenant_id, usuario_id, tipo, perfil_id)
select t.alfa, '00000000-0000-0000-0000-0000000035dd', 'interno',
       (select id from public.perfis_acesso p where p.tenant_id = t.alfa and p.nome = 'Usuário final')
  from t;

-- Um incidente da Alfa para vincular.
create temp table c as
with n as (
  insert into public.chamados (tenant_id, prefixo, titulo, descricao, tipo, impacto, urgencia,
                               prioridade, solicitante_id, origem, prazo_sla)
  select t.alfa, 'INC', 'Notebook nao liga', 'Nao liga', 'incidente', 'medio', 'media', 'P3',
         '00000000-0000-0000-0000-0000000035dd', 'portal', now() + interval '1 day' from t
  returning id)
select id from n;
grant select on c to authenticated;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- ------------------------------------------------------------ cadastro
select pg_temp.como('00000000-0000-0000-0000-0000000035cc');
-- 1
select lives_ok($$insert into public.ativos (tenant_id, nome, tipo, categoria, patrimonio, numero_serie,
                                             garantia_ate, responsavel_id)
                  select alfa, 'Notebook Dell Latitude', 'hardware', 'Notebook', 'PAT-001', 'SN123',
                         (now() at time zone 'America/Sao_Paulo')::date + 30, '00000000-0000-0000-0000-0000000035dd' from t$$,
                'Analista de TI cadastra ativo');
-- 2
select is((select codigo from public.ativos where patrimonio = 'PAT-001'), 'ATV-1000',
          'Ativo recebe codigo sequencial da empresa');
-- 3
select throws_ok($$insert into public.ativos (tenant_id, nome, tipo, patrimonio)
                   select alfa, 'Outro notebook', 'hardware', 'pat-001' from t$$,
                 '23505', null, 'Patrimonio nao se repete (sem diferenciar maiusculas)');
-- 4
select throws_ok($$insert into public.ativos (tenant_id, nome, tipo) select alfa, 'X', 'carro' from t$$,
                 '23514', null, 'Tipo fora da lista e recusado');
-- 5
select lives_ok($$insert into public.ativos (tenant_id, nome, tipo, vencimento, quantidade_licencas)
                  select alfa, 'Microsoft 365 Business', 'licenca', (now() at time zone 'America/Sao_Paulo')::date + 7, 25 from t$$,
                'Licenca com quantidade e vencimento');
-- 6
select throws_ok($$update public.ativos set numero = 1 where patrimonio = 'PAT-001'$$,
                 '42501', null, 'Numero nao se altera');

-- ------------------------------------------------------------ vinculos
-- 7
select lives_ok($$insert into public.chamado_ativos (tenant_id, chamado_id, ativo_id)
                  select t.alfa, c.id, a.id from t, c, public.ativos a where a.patrimonio = 'PAT-001'$$,
                'TI liga o ativo ao chamado');

-- ------------------------------------------------------------ permissoes
select pg_temp.como('00000000-0000-0000-0000-0000000035dd');
-- 8
select is((select count(*)::int from public.ativos), 2, 'Membro interno le os ativos');
-- 9
select throws_ok($$insert into public.ativos (tenant_id, nome, tipo) select alfa, 'Mouse', 'hardware' from t$$,
                 '42501', null, 'Usuario final nao cadastra ativo');
-- 10
select is_empty($$update public.ativos set nome = 'Hackeado' returning 1$$,
                'Usuario final nao altera ativo');
-- 11
select throws_ok(format('select public.excluir_ativo(%L)',
                        (select id from public.ativos where patrimonio = 'PAT-001')),
                 '42501', 'Sem permissao para excluir ativos.', 'Usuario final nao exclui');

select pg_temp.como('00000000-0000-0000-0000-0000000035bb');
-- 12
select is((select count(*)::int from public.ativos), 0, 'Outra empresa nao ve os ativos');
-- 13
select throws_ok($$insert into public.chamado_ativos (tenant_id, chamado_id, ativo_id)
                   select t.alfa, c.id, (select id from public.ativos limit 1) from t, c$$,
                 '42501', null, 'Outra empresa nao cria vinculo');

-- ------------------------------------------------------------ vencimentos
reset role;
-- 14
select is((select count(*)::int from public.ativos_a_vencer() v join t on v.tenant_id = t.alfa), 2,
          'Garantia em 30 dias e licenca em 7 dias entram nos avisos');
-- 15
select is((select destinatario_email from public.ativos_a_vencer() v
            where v.codigo = 'ATV-1000'), 'rui@alfa35.com',
          'Aviso vai para o responsavel do ativo');
-- 16
select is((select destinatario_email from public.ativos_a_vencer() v
            where v.codigo = 'ATV-1001'), 'ana@alfa35.com',
          'Sem responsavel, aviso vai para o administrador');
insert into public.notificacoes (tenant_id, tipo, destinatario_id, destinatario_email, assunto,
                                 referencia_tipo, referencia_id)
select tenant_id, 'ativo_vencimento', destinatario_id, destinatario_email, 'x', 'ativo', ativo_id
  from public.ativos_a_vencer() where codigo = 'ATV-1000';
-- 17
select is((select count(*)::int from public.ativos_a_vencer() where codigo = 'ATV-1000'), 0,
          'Quem ja foi avisado hoje nao recebe de novo');

-- ------------------------------------------------------------ exclusao
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000035cc');
select public.excluir_ativo((select id from public.ativos where patrimonio = 'PAT-001'));
-- 18
select is((select count(*)::int from public.ativos), 1, 'Ativo excluido sai da lista');
-- 19
select lives_ok($$insert into public.ativos (tenant_id, nome, tipo, patrimonio)
                  select alfa, 'Notebook novo', 'hardware', 'PAT-001' from t$$,
                'Patrimonio de ativo excluido pode ser reaproveitado');

select * from finish();
rollback;
