-- Melhorias da versao Rosset: termino fixado, relogio da tarefa,
-- telas novas nos perfis, ausencia propria e calendario por permissao.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000033aa', 'ana@alfa33.com'),
  ('00000000-0000-0000-0000-0000000033bb', 'gil@alfa33.com'),
  ('00000000-0000-0000-0000-0000000033cc', 'rui@alfa33.com');

create temp table t as
select app.provisionar_tenant('Alfa', 'alfa33', '00000000-0000-0000-0000-0000000033aa') as alfa;
grant select on t to authenticated;
update public.assinaturas a set status = 'teste', teste_ate = current_date + 10
  from t where a.tenant_id = t.alfa;

-- Gil: Gerente de Projetos (negocio). Rui: Usuario final.
insert into public.tenant_membros (tenant_id, usuario_id, tipo, perfil_id)
select t.alfa, '00000000-0000-0000-0000-0000000033bb', 'interno',
       (select id from public.perfis_acesso p where p.tenant_id = t.alfa and p.nome = 'Gerente de Projetos')
  from t;
insert into public.tenant_membros (tenant_id, usuario_id, tipo, perfil_id)
select t.alfa, '00000000-0000-0000-0000-0000000033cc', 'interno',
       (select id from public.perfis_acesso p where p.tenant_id = t.alfa and p.nome = 'Usuário final')
  from t;

insert into public.recursos (tenant_id, nome, usuario_id)
select t.alfa, 'Gil', '00000000-0000-0000-0000-0000000033bb' from t;
insert into public.recursos (tenant_id, nome, usuario_id)
select t.alfa, 'Rui', '00000000-0000-0000-0000-0000000033cc' from t;

-- 1 a 3: perfis padrao de empresa nova
select ok((select bool_and(exists (select 1 from public.perfil_modulos pm, t
                                   join public.perfis_acesso p on p.tenant_id = t.alfa
                                  where pm.perfil_id = p.id and p.nome = 'Administrador de TI'
                                    and pm.modulo_key = m))
             from unnest(array['/backlog','/paralisados','/matriz']) m),
          'Administrador de TI ve Backlog, Paralisados e Matriz');
select ok(exists (select 1 from public.perfil_features pf, t
                   join public.perfis_acesso p on p.tenant_id = t.alfa
                  where pf.perfil_id = p.id and p.nome = 'Gestor / Diretoria'
                    and pf.feature_key = 'projetos.area'),
          'Diretoria ve os projetos da area');
select ok(exists (select 1 from public.perfil_features pf, t
                   join public.perfis_acesso p on p.tenant_id = t.alfa
                  where pf.perfil_id = p.id and p.nome = 'Analista de TI'
                    and pf.feature_key = 'calendario.editar'),
          'Quem gere recursos ganha o calendario');

-- 4 a 6: tarefa com termino fixado e relogio de atualizacao
insert into public.projetos (tenant_id, nome, gerente_id, inicio, fim, status)
select t.alfa, 'Projeto 33', '00000000-0000-0000-0000-0000000033bb', current_date, current_date + 30, 'execucao' from t;
insert into public.projeto_tarefas (tenant_id, projeto_id, nome, inicio, fim, ordem)
select t.alfa, p.id, 'Tarefa 33', current_date, current_date + 2, 1
  from t join public.projetos p on p.tenant_id = t.alfa and p.nome = 'Projeto 33';

select is((select fim_fixado from public.projeto_tarefas where nome = 'Tarefa 33'), false,
          'Termino nasce livre');
update public.projeto_tarefas set atualizado_em = now() - interval '10 days' where nome = 'Tarefa 33';
select ok((select atualizado_em < now() - interval '9 days' from public.projeto_tarefas where nome = 'Tarefa 33'),
          'Relogio pode ser retroagido sem mexer no conteudo');
update public.projeto_tarefas set progresso = 50 where nome = 'Tarefa 33';
select ok((select atualizado_em > now() - interval '1 minute' from public.projeto_tarefas where nome = 'Tarefa 33'),
          'Mexer no progresso atualiza o relogio da tarefa');

set local role authenticated;

-- 7 a 9: Gil registra a propria ausencia, nao a de outro
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000033bb","role":"authenticated"}', true);
select lives_ok($$insert into public.recurso_ausencias (tenant_id, recurso_id, tipo, inicio, fim)
                  select alfa, (select id from public.recursos where nome = 'Gil'), 'ferias',
                         current_date + 40, current_date + 45 from t$$,
                'Ausencia propria registrada');
select throws_ok($$insert into public.recurso_ausencias (tenant_id, recurso_id, tipo, inicio, fim)
                   select alfa, (select id from public.recursos where nome = 'Rui'), 'ferias',
                          current_date + 40, current_date + 45 from t$$,
                 '42501', null, 'Ausencia de outra pessoa recusada');

-- Rui (usuario final) nao tem a permissao
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000033cc","role":"authenticated"}', true);
select throws_ok($$insert into public.recurso_ausencias (tenant_id, recurso_id, tipo, inicio, fim)
                   select alfa, (select id from public.recursos where nome = 'Rui'), 'ferias',
                          current_date + 40, current_date + 45 from t$$,
                 '42501', null, 'Sem a permissao, nem a propria ausencia');

-- 10 a 12: calendario
select throws_ok($$insert into public.feriados (tenant_id, data, descricao, tipo)
                   select alfa, current_date + 60, 'Feriado 33', 'empresa' from t$$,
                 '42501', null, 'Usuario final nao cadastra feriado');

reset role;
-- Gil passa a ter calendario.editar
insert into public.perfil_features (tenant_id, perfil_id, feature_key)
select t.alfa, p.id, 'calendario.editar' from t
  join public.perfis_acesso p on p.tenant_id = t.alfa and p.nome = 'Gerente de Projetos';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000033bb","role":"authenticated"}', true);
select lives_ok($$insert into public.feriados (tenant_id, data, descricao, tipo)
                  select alfa, current_date + 60, 'Feriado 33', 'empresa' from t$$,
                'Com calendario.editar, cadastra feriado');
select is((select count(*)::int from public.feriados where descricao = 'Feriado 33'), 1,
          'Feriado gravado');

select * from finish();
rollback;
