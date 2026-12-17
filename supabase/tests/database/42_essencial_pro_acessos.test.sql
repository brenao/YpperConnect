-- Essencial x Pro (empresa_pro) e ultimo acesso dos usuarios.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(9);

insert into auth.users (id, email, last_sign_in_at) values
  ('00000000-0000-0000-0000-0000000042aa', 'ana@pro42.com', now() - interval '2 hours'),
  ('00000000-0000-0000-0000-0000000042bb', 'beto@ess42.com', null),
  ('00000000-0000-0000-0000-0000000042cc', 'caio@pro42.com', null);

create temp table t as
select public.checkout_criar_empresa('Pro 42', 'pro-42', '00000000-0000-0000-0000-0000000042aa',
         'itsm_pro', 'mensal', 3, false, null, null, '2026-11-02', null, null, '52998224725') as pro,
       public.checkout_criar_empresa('Ess 42', 'ess-42', '00000000-0000-0000-0000-0000000042bb',
         'itsm_essencial', 'mensal', 3, false, null, null, '2026-11-02', null, null, '11222333000181') as ess;
grant select on t to authenticated;
insert into public.tenant_membros (tenant_id, usuario_id, tipo)
select t.pro, '00000000-0000-0000-0000-0000000042cc', 'interno' from t;

-- 1 a 3: nivel do plano
select is(public.empresa_pro((select pro from t)), true, 'Plano Pro');
select is(public.empresa_pro((select ess from t)), false, 'Plano Essencial nao e Pro');
update public.assinaturas set status = 'cancelada' where tenant_id = (select pro from t);
select is(public.empresa_pro((select pro from t)), false, 'Assinatura cancelada nao conta');
update public.assinaturas set status = 'ativa' where tenant_id = (select pro from t);

set local role authenticated;
create or replace function pg_temp.como(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

-- 4: empresa_pro nao e exposta para o navegador
select throws_ok(format('select public.empresa_pro(%L)', (select pro from t)), '42501', null,
                 'empresa_pro so no servidor');

-- 5 a 7: administrador ve o ultimo acesso de cada um
select pg_temp.como('00000000-0000-0000-0000-0000000042aa');
select is((select count(*)::int from public.acessos_usuarios((select pro from t))), 2,
          'Administrador ve os membros da empresa');
select is((select count(*)::int from public.acessos_usuarios((select pro from t)) where ultimo_acesso is null), 1,
          'Quem nunca entrou aparece sem acesso');
select is((select count(*)::int from public.acessos_usuarios((select pro from t))
            where usuario_id = '00000000-0000-0000-0000-0000000042aa' and ultimo_acesso is not null), 1,
          'Ultimo acesso do administrador');
select is((select count(*)::int from public.acessos_usuarios((select pro from t)) where convite_pendente), 1,
          'Quem nunca entrou nem criou senha aparece com convite pendente');

-- 8: membro comum nao ve
select pg_temp.como('00000000-0000-0000-0000-0000000042cc');
select throws_ok(format('select * from public.acessos_usuarios(%L)', (select pro from t)),
                 '42501', 'Somente administradores veem os acessos.', 'Membro comum nao ve os acessos');

select * from finish();
rollback;
