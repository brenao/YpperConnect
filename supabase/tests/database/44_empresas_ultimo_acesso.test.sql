-- Painel da plataforma: ultimo acesso por empresa.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(4);

insert into auth.users (id, email, last_sign_in_at) values
  ('00000000-0000-0000-0000-0000000044aa', 'op@plataforma44.com', now()),
  ('00000000-0000-0000-0000-0000000044bb', 'ana@alfa44.com', '2026-12-01 10:00-03'),
  ('00000000-0000-0000-0000-0000000044cc', 'rui@alfa44.com', null),
  ('00000000-0000-0000-0000-0000000044dd', 'bia@beta44.com', null);
insert into public.plataforma_admins (usuario_id) values ('00000000-0000-0000-0000-0000000044aa');

create temp table t as
select public.checkout_criar_empresa('Alfa 44', 'alfa-44', '00000000-0000-0000-0000-0000000044bb',
         'itsm_pro', 'mensal', 3, false, null, null, '2026-11-02', null, null, '52998224725') as alfa,
       public.checkout_criar_empresa('Beta 44', 'beta-44', '00000000-0000-0000-0000-0000000044dd',
         'itsm_pro', 'mensal', 3, false, null, null, '2026-11-02', null, null, '11222333000181') as beta;
grant select on t to authenticated;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select alfa, '00000000-0000-0000-0000-0000000044cc', 'interno' from t;

set local role authenticated;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-0000000044aa', 'role', 'authenticated')::text, true);

select is((select ultimo_acesso from public.listar_empresas() where slug = 'alfa-44'),
          '2026-12-01 10:00-03'::timestamptz, 'Ultimo acesso e o mais recente dos membros');
select is((select usuarios_acessaram::int || '/' || usuarios::int from public.listar_empresas() where slug = 'alfa-44'),
          '1/2', 'Um de dois usuarios ja entrou');
select is((select ultimo_acesso from public.listar_empresas() where slug = 'beta-44'), null,
          'Empresa sem nenhum acesso');
select is((select usuarios_acessaram::int from public.listar_empresas() where slug = 'beta-44'), 0,
          'Ninguem entrou na Beta');

select * from finish();
rollback;
