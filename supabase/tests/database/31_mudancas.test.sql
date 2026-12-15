-- Gestao de mudancas: fluxo, aprovacao (CAB), permissoes e isolamento.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(30);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000031aa', 'ana@alfa31.com'),   -- admin da Alfa
  ('00000000-0000-0000-0000-0000000031bb', 'beto@beta31.com'),  -- admin da Beta
  ('00000000-0000-0000-0000-0000000031cc', 'caio@alfa31.com'),  -- TI da Alfa
  ('00000000-0000-0000-0000-0000000031dd', 'dani@alfa31.com'),  -- gestora, fora da TI
  ('00000000-0000-0000-0000-0000000031ee', 'eva@cliente31.com'); -- cliente externo

create temp table t as
select app.provisionar_tenant('Alfa', 'alfa31', '00000000-0000-0000-0000-0000000031aa') as alfa,
       app.provisionar_tenant('Beta', 'beta31', '00000000-0000-0000-0000-0000000031bb') as beta;
grant select on t to authenticated;

update public.assinaturas a set status = 'teste', teste_ate = current_date + 10
  from t where a.tenant_id in (t.alfa, t.beta);

insert into public.tenant_membros (tenant_id, usuario_id, tipo, departamento_id, equipe_id)
select t.alfa, '00000000-0000-0000-0000-0000000031cc', 'interno',
       (select id from public.departamentos d where d.tenant_id = t.alfa and d.nome = 'TI'),
       (select id from public.equipes e where e.tenant_id = t.alfa and e.nome = 'Infraestrutura')
  from t;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select t.alfa, '00000000-0000-0000-0000-0000000031dd', 'interno' from t;
insert into public.organizacoes (tenant_id, tipo, relacao, nome)
select t.alfa, 'empresa', 'cliente', 'Cliente 31' from t;
insert into public.tenant_membros (tenant_id, usuario_id, tipo, organizacao_id)
select t.alfa, '00000000-0000-0000-0000-0000000031ee', 'cliente',
       (select id from public.organizacoes o where o.tenant_id = t.alfa and o.nome = 'Cliente 31')
  from t;

create temp table m (nome text primary key, id uuid);
grant select, insert on m to authenticated;

-- Incidente para ligar as mudancas (mudanca precisa de um vinculo para ser enviada).
create temp table inc (id uuid);
grant select on inc to authenticated;
with n as (
  insert into public.chamados (tenant_id, prefixo, titulo, descricao, tipo, impacto, urgencia,
                               prioridade, solicitante_id, origem, prazo_sla)
  select t.alfa, 'INC', 'Firewall instavel', 'Quedas', 'incidente', 'medio', 'media', 'P3',
         '00000000-0000-0000-0000-0000000031cc', 'portal', now() + interval '1 day' from t
  returning id)
insert into inc select id from n;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- ------------------------------------------------------------ criacao
select pg_temp.como('00000000-0000-0000-0000-0000000031cc');

-- 1
select lives_ok($$
  with n as (
    insert into public.mudancas (tenant_id, titulo, descricao, sistema_id)
    select t.alfa, 'Atualizar firewall', 'Versao nova corrige falha conhecida',
           (select id from public.sistemas s where s.tenant_id = t.alfa limit 1)
      from t returning id)
  insert into m select 'normal', id from n$$, 'TI cria a mudanca em rascunho');

-- 2
select is((select codigo from public.mudancas where id = (select id from m where nome = 'normal')),
          'MUD-1000', 'Codigo por empresa comeca em MUD-1000');

-- 3
select is((select count(*)::int from public.mudanca_historico
             where mudanca_id = (select id from m where nome = 'normal') and evento = 'criada'),
          1, 'Criacao entra no historico');

-- 4
select throws_ok(format('select public.enviar_mudanca(%L)', (select id from m where nome = 'normal')),
                 'P0001', 'Preencha o plano de implantação e o plano de retorno.',
                 'Sem planos nao envia');

update public.mudancas
   set plano_implantacao = 'Aplicar pacote', plano_retorno = 'Restaurar backup',
       inicio_previsto = now() + interval '1 day', fim_previsto = now() + interval '1 day 2 hours'
 where id = (select id from m where nome = 'normal');

-- 5
select throws_ok(format('select public.enviar_mudanca(%L)', (select id from m where nome = 'normal')),
                 'P0001', 'Escolha pelo menos um aprovador.', 'Normal sem aprovador nao envia');

insert into public.mudanca_aprovadores (tenant_id, mudanca_id, usuario_id)
select t.alfa, m.id, u from t, m,
       unnest(array['00000000-0000-0000-0000-0000000031aa',
                    '00000000-0000-0000-0000-0000000031dd']::uuid[]) as u
 where m.nome = 'normal';
insert into public.mudanca_chamados (tenant_id, mudanca_id, chamado_id)
select t.alfa, m.id, inc.id from t, m, inc where m.nome = 'normal';

-- 6
select is(public.enviar_mudanca((select id from m where nome = 'normal')), 'em_aprovacao',
          'Com planos, janela e aprovadores vai para aprovacao');

-- 7: conteudo travado depois de enviada
update public.mudancas set titulo = 'Outro titulo' where id = (select id from m where nome = 'normal');
select is((select titulo from public.mudancas where id = (select id from m where nome = 'normal')),
          'Atualizar firewall', 'Em aprovacao o conteudo nao muda');

-- 8
select throws_ok(format($$update public.mudancas set status = 'aprovada' where id = %L$$,
                        (select id from m where nome = 'normal')),
                 '42501', null, 'Status so muda pelas funcoes de fluxo');

-- 9
select throws_ok(format('select public.decidir_mudanca(%L, true)', (select id from m where nome = 'normal')),
                 '42501', 'Você não é aprovador pendente desta mudança.',
                 'Quem nao e aprovador nao vota');

-- ------------------------------------------------------------ CAB
select pg_temp.como('00000000-0000-0000-0000-0000000031dd');

-- 10
select is((select count(*)::int from public.mudancas), 1, 'Membro interno fora da TI le as mudancas');

-- 11
select throws_ok(format('select public.decidir_mudanca(%L, false)', (select id from m where nome = 'normal')),
                 'P0001', 'Explique o motivo da rejeição.', 'Rejeitar exige comentario');

-- 12
select is(public.decidir_mudanca((select id from m where nome = 'normal'), true, 'Ok'), 'em_aprovacao',
          'Normal: um voto de dois ainda nao aprova');

-- 13
select throws_ok(format('select public.iniciar_mudanca(%L)', (select id from m where nome = 'normal')),
                 '42501', 'Somente a equipe de TI conduz mudanças.', 'Fora da TI nao conduz a mudanca');

-- 14
select throws_ok($$insert into public.mudancas (tenant_id, titulo, descricao)
                   select alfa, 'Teste', 'Teste' from t$$,
                 '42501', null, 'Fora da TI nao cria mudanca');

select pg_temp.como('00000000-0000-0000-0000-0000000031aa');

-- 15
select is(public.decidir_mudanca((select id from m where nome = 'normal'), true), 'aprovada',
          'Normal: todos aprovaram');

-- ------------------------------------------------------------ execucao
select pg_temp.como('00000000-0000-0000-0000-0000000031cc');

-- 16
select lives_ok(format('select public.iniciar_mudanca(%L)', (select id from m where nome = 'normal')),
                'TI inicia a mudanca aprovada');

-- 17
select throws_ok(format($$select public.concluir_mudanca(%L, true, '  ')$$, (select id from m where nome = 'normal')),
                 'P0001', 'Descreva o resultado (revisão pós-implantação).', 'Concluir exige resultado');

-- 18
select lives_ok(format($$select public.concluir_mudanca(%L, true, 'Sem incidentes')$$,
                       (select id from m where nome = 'normal')), 'TI conclui a mudanca');

-- 19
select ok((select status = 'concluida' and inicio_real is not null and fim_real is not null
             from public.mudancas where id = (select id from m where nome = 'normal')),
          'Concluida com inicio e fim reais');

-- 20
select is((select array_agg(evento order by criado_em, evento)::text from public.mudanca_historico
            where mudanca_id = (select id from m where nome = 'normal')),
          '{aprovada,concluida,criada,enviada,iniciada,voto_aprovado,voto_aprovado}',
          'Historico completo do fluxo');

-- 21
select throws_ok(format($$select public.cancelar_mudanca(%L, 'x')$$, (select id from m where nome = 'normal')),
                 'P0001', 'Esta mudança não pode mais ser cancelada.', 'Concluida nao cancela');

-- ------------------------------------------------------------ emergencial e rejeicao
with n as (
  insert into public.mudancas (tenant_id, titulo, descricao, tipo, risco, plano_implantacao,
                               plano_retorno, inicio_previsto, fim_previsto)
  select t.alfa, 'Corrigir certificado', 'Certificado vencido', 'emergencial', 'alto', 'Trocar',
         'Voltar o antigo', now(), now() + interval '1 hour' from t returning id)
insert into m select 'emergencial', id from n;
insert into public.mudanca_aprovadores (tenant_id, mudanca_id, usuario_id)
select t.alfa, m.id, u from t, m,
       unnest(array['00000000-0000-0000-0000-0000000031aa',
                    '00000000-0000-0000-0000-0000000031dd']::uuid[]) as u
 where m.nome = 'emergencial';
insert into public.mudanca_chamados (tenant_id, mudanca_id, chamado_id)
select t.alfa, m.id, inc.id from t, m, inc where m.nome = 'emergencial';
select public.enviar_mudanca((select id from m where nome = 'emergencial'));

select pg_temp.como('00000000-0000-0000-0000-0000000031dd');

-- 22
select is(public.decidir_mudanca((select id from m where nome = 'emergencial'), false, 'Janela ruim'),
          'rejeitada', 'Uma rejeicao rejeita a mudanca');

select pg_temp.como('00000000-0000-0000-0000-0000000031cc');

-- 23: rejeitada volta a ser editada
update public.mudancas set inicio_previsto = now() + interval '2 hours',
                           fim_previsto = now() + interval '3 hours'
 where id = (select id from m where nome = 'emergencial');
select is((select status from public.mudancas where id = (select id from m where nome = 'emergencial')),
          'rejeitada', 'Rejeitada continua editavel');

-- 24
select is(public.enviar_mudanca((select id from m where nome = 'emergencial')), 'em_aprovacao',
          'Reenvio volta para aprovacao');

-- 25
select is((select count(*)::int from public.mudanca_aprovadores
            where mudanca_id = (select id from m where nome = 'emergencial') and decisao = 'pendente'),
          2, 'Reenvio zera os votos');

select pg_temp.como('00000000-0000-0000-0000-0000000031aa');

-- 26
select is(public.decidir_mudanca((select id from m where nome = 'emergencial'), true), 'aprovada',
          'Emergencial: basta um aprovador');

-- ------------------------------------------------------------ padrao
select pg_temp.como('00000000-0000-0000-0000-0000000031cc');

-- 27
select throws_ok($$insert into public.mudancas (tenant_id, titulo, descricao, tipo, risco)
                   select alfa, 'Troca de toner', 'Rotina', 'padrao', 'medio' from t$$,
                 '23514', null, 'Mudanca padrao exige risco baixo');

with n as (
  insert into public.mudancas (tenant_id, titulo, descricao, tipo, risco, plano_implantacao,
                               plano_retorno, inicio_previsto, fim_previsto)
  select t.alfa, 'Reiniciar servidor de impressao', 'Rotina mensal', 'padrao', 'baixo', 'Reiniciar',
         'Nao se aplica', now(), now() + interval '10 minutes' from t returning id)
insert into m select 'padrao', id from n;
insert into public.mudanca_chamados (tenant_id, mudanca_id, chamado_id)
select t.alfa, m.id, inc.id from t, m, inc where m.nome = 'padrao';

-- 28
select is(public.enviar_mudanca((select id from m where nome = 'padrao')), 'aprovada',
          'Mudanca padrao e pre-aprovada');

-- ------------------------------------------------------------ isolamento
select pg_temp.como('00000000-0000-0000-0000-0000000031ee');

-- 29
select is((select count(*)::int from public.mudancas), 0, 'Cliente externo nao ve mudancas');

select pg_temp.como('00000000-0000-0000-0000-0000000031bb');

-- 30
select is((select count(*)::int from public.mudancas), 0, 'Outra empresa nao ve as mudancas da Alfa');

select * from finish();
rollback;
