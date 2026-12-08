-- Canais do Teams: so o administrador ve e altera, so links do Workflows.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000030aa', 'ana@alfa30.com'),
  ('00000000-0000-0000-0000-0000000030bb', 'beto@beta30.com'),
  ('00000000-0000-0000-0000-0000000030cc', 'caio@alfa30.com');

create temp table t as
select app.provisionar_tenant('Alfa', 'alfa30', '00000000-0000-0000-0000-0000000030aa') as alfa,
       app.provisionar_tenant('Beta', 'beta30', '00000000-0000-0000-0000-0000000030bb') as beta;
grant select on t to authenticated;

create temp table d as
select (select id from public.equipes e, t where e.tenant_id = t.alfa and e.nome = 'Sistemas') as equipe;
grant select on d to authenticated;

-- Caio: membro comum da Alfa, sem administracao
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select t.alfa, '00000000-0000-0000-0000-0000000030cc', 'interno' from t;

-- Empresas com escrita liberada (teste em andamento)
update public.assinaturas a set status = 'teste', teste_ate = current_date + 10
  from t where a.tenant_id in (t.alfa, t.beta);

create temp table urls as
select 'https://prod-12.westus.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke?sig=x'::text as logic,
       'https://default1a2b.3c.environment.api.powerplatform.com:443/powerautomate/automations/direct/workflows/f00/triggers/manual/paths/invoke?sig=y'::text as pp;
grant select on urls to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000030aa","role":"authenticated"}', true);

-- 1
select lives_ok(
  format($$insert into public.canais_teams (tenant_id, nome, webhook_url) values (%L, 'Geral', %L)$$,
         (select alfa from t), (select logic from urls)),
  'Administrador cadastra o canal geral com link do Logic Apps');

-- 2
select throws_ok(
  format($$insert into public.canais_teams (tenant_id, nome, webhook_url) values (%L, 'Outro', %L)$$,
         (select alfa from t), (select pp from urls)),
  '23505', null, 'So um canal geral por empresa');

-- 3
select throws_ok(
  format($$insert into public.canais_teams (tenant_id, equipe_id, nome, webhook_url)
           values (%L, %L, 'Sistemas', 'https://evil.example.com/logic.azure.com/x')$$,
         (select alfa from t), (select equipe from d)),
  '23514', null, 'Link fora do Workflows e recusado');

-- 4
select throws_ok(
  format($$insert into public.canais_teams (tenant_id, equipe_id, nome, webhook_url)
           values (%L, %L, 'Sistemas', 'http://prod-1.westus.logic.azure.com/workflows/x')$$,
         (select alfa from t), (select equipe from d)),
  '23514', null, 'Link sem https e recusado');

-- 5
select throws_ok(
  format($$insert into public.canais_teams (tenant_id, equipe_id, nome, webhook_url, eventos)
           values (%L, %L, 'Sistemas', %L, array['apagado'])$$,
         (select alfa from t), (select equipe from d), (select pp from urls)),
  '23514', null, 'Evento desconhecido e recusado');

-- 6
select lives_ok(
  format($$insert into public.canais_teams (tenant_id, equipe_id, nome, webhook_url, prioridades)
           values (%L, %L, 'Sistemas', %L, array['P1','P2'])$$,
         (select alfa from t), (select equipe from d), (select pp from urls)),
  'Canal da equipe com link do Power Platform e filtro de prioridade');

-- 7
select is((select count(*)::int from public.canais_teams), 2, 'Administrador ve os dois canais');

-- 8: resultado do envio so pelo servidor
select throws_ok($$update public.canais_teams set ultimo_erro = 'x'$$,
                 '42501', null, 'Tela nao grava o resultado do envio');

-- 9
select lives_ok($$update public.canais_teams set nome = 'Geral TI' where equipe_id is null$$,
                'Administrador renomeia o canal');

-- Caio, membro sem administracao
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000030cc","role":"authenticated"}', true);

-- 10
select is((select count(*)::int from public.canais_teams), 0, 'Membro comum nao ve os links');

-- 11
select throws_ok(
  format($$insert into public.canais_teams (tenant_id, nome, webhook_url) values (%L, 'X', %L)$$,
         (select alfa from t), (select logic from urls)),
  '42501', null, 'Membro comum nao cadastra canal');

-- Beto, administrador de outra empresa
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000030bb","role":"authenticated"}', true);

-- 12
select is((select count(*)::int from public.canais_teams), 0, 'Outra empresa nao ve os canais da Alfa');

-- Ana exclui
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000030aa","role":"authenticated"}', true);

-- 13
delete from public.canais_teams where equipe_id is not null;
select is((select count(*)::int from public.canais_teams), 1, 'Administrador exclui o canal da equipe');

select * from finish();
rollback;
