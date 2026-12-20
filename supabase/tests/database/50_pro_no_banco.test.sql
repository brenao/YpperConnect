-- Plano Pro reforcado no banco.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000050aa', 'ana@ess50.com'),
  ('00000000-0000-0000-0000-0000000050bb', 'rui@pro50.com');

create temp table t as
select public.checkout_criar_empresa('Ess 50', 'ess-50', '00000000-0000-0000-0000-0000000050aa',
         'suite_essencial', 'mensal', 3, false, null, null, '2026-11-02', null, null, '52998224725') as ess,
       public.checkout_criar_empresa('Pro 50', 'pro-50', '00000000-0000-0000-0000-0000000050bb',
         'suite_pro', 'mensal', 3, false, null, null, '2026-11-02', null, null, '11222333000181') as pro;
grant select on t to authenticated;

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- 1 e 2: Essencial cria projeto normal, mas nao no backlog
select pg_temp.como('00000000-0000-0000-0000-0000000050aa');
select lives_ok(format($$insert into public.projetos (tenant_id, nome, inicio, fim)
                        values (%L, 'Normal', '2026-12-01', '2026-12-31')$$, (select ess from t)),
                'Essencial cria projeto em planejamento');
select throws_ok(format($$insert into public.projetos (tenant_id, nome, status, inicio, fim)
                         values (%L, 'Ideia', 'backlog', '2026-12-01', '2026-12-31')$$, (select ess from t)),
                 '42501', null, 'Essencial nao cria projeto no backlog');

-- 3: Essencial nao muda projeto para backlog
select throws_ok(format($$update public.projetos set status = 'backlog' where tenant_id = %L$$, (select ess from t)),
                 '42501', null, 'Essencial nao move projeto para o backlog');

-- 4: Essencial nao cria webhook
select throws_ok(format($$insert into public.webhooks (tenant_id, nome, url, segredo, eventos)
                         values (%L, 'Teste', 'https://exemplo.com/h', repeat('a', 40), array['chamado.criado'])$$, (select ess from t)),
                 '42501', null, 'Essencial nao cria webhook');

-- 5: Pro cria projeto no backlog
select pg_temp.como('00000000-0000-0000-0000-0000000050bb');
select lives_ok(format($$insert into public.projetos (tenant_id, nome, status, inicio, fim)
                        values (%L, 'Ideia', 'backlog', '2026-12-01', '2026-12-31')$$, (select pro from t)),
                'Pro cria projeto no backlog');

-- 6: servidor (service_role) passa
reset role;
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
select lives_ok(format($$insert into public.projetos (tenant_id, nome, status, inicio, fim)
                        values (%L, 'Rotina', 'backlog', '2026-12-01', '2026-12-31')$$, (select ess from t)),
                'Servidor passa');

select * from finish();
rollback;
