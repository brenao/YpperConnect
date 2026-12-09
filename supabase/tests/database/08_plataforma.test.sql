-- Plataforma: cadastro de empresas so para operadores.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(15);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000008a', 'op@ypper.com'),
  ('00000000-0000-0000-0000-00000000008b', 'cliente@alfa.com'),
  ('00000000-0000-0000-0000-00000000008c', 'admin@nova.com');

insert into public.plataforma_admins (usuario_id) values ('00000000-0000-0000-0000-00000000008a');
select app.provisionar_tenant('Alfa', 'alfa8', '00000000-0000-0000-0000-00000000008b');

set local role authenticated;

-- Cliente comum
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000008b","role":"authenticated"}', true);

-- 1
select throws_ok($$select * from public.listar_empresas()$$, '42501', null,
                 'Cliente nao lista empresas');

-- 2
select throws_ok($$select public.criar_empresa('X', 'xyz', '00000000-0000-0000-0000-00000000008b', '11222333000181')$$,
                 '42501', null, 'Cliente nao cria empresa');

-- Operador da plataforma
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000008a","role":"authenticated"}', true);

-- 3
select lives_ok($$select public.criar_empresa('Nova Empresa', 'nova8', '00000000-0000-0000-0000-00000000008c', '11.222.333/0001-81')$$,
                'Operador cria empresa com o primeiro administrador');

-- 4
select throws_ok($$select public.criar_empresa('Outra', 'nova8', '00000000-0000-0000-0000-00000000008c', '44555666000181')$$,
                 '23505', null, 'Endereco (slug) nao se repete');

-- 5
select ok(exists(select 1 from public.listar_empresas()
                  where slug = 'nova8' and usuarios = 1 and cnpj = '11222333000181'),
          'Lista mostra a empresa nova com o administrador e o CNPJ');

-- 12: operador edita nome e CNPJ
select lives_ok($$select public.atualizar_empresa((select id from public.listar_empresas() where slug = 'nova8'),
                                                  'Nova Empresa SA', '44.555.666/0001-81')$$,
                'Operador edita nome e CNPJ');
-- 13
select ok(exists(select 1 from public.listar_empresas()
                  where slug = 'nova8' and nome = 'Nova Empresa SA' and cnpj = '44555666000181'),
          'Edicao gravada');
-- 14
select throws_ok($$select public.atualizar_empresa((select id from public.listar_empresas() where slug = 'nova8'),
                                                   'Nome ok', '11222333000182')$$,
                 '22023', 'CNPJ inválido.', 'Edicao recusa CNPJ invalido');
-- 15: o CNPJ volta para o original (os testes seguintes contam com ele)
select lives_ok($$select public.atualizar_empresa((select id from public.listar_empresas() where slug = 'nova8'),
                                                  'Nova Empresa', '11222333000181')$$,
                'Edicao devolve o CNPJ original');

-- 8
select throws_ok($$select public.criar_empresa('Outra', 'outra8', '00000000-0000-0000-0000-00000000008c', '11222333000181')$$,
                 '23505', 'Já existe uma empresa com este CNPJ.', 'CNPJ nao se repete');

-- 9
select throws_ok($$select public.criar_empresa('Outra', 'outra8', '00000000-0000-0000-0000-00000000008c', '11222333000182')$$,
                 '22023', 'CNPJ inválido.', 'CNPJ com digito errado e recusado');

-- 10
select throws_ok($$select public.criar_empresa('Outra', 'outra8', '00000000-0000-0000-0000-00000000008c', null)$$,
                 '22023', 'CNPJ inválido.', 'CNPJ e obrigatorio');

reset role;

-- 6
select ok((select m.admin from public.tenant_membros m join public.tenants t on t.id = m.tenant_id
            where t.slug = 'nova8' and m.usuario_id = '00000000-0000-0000-0000-00000000008c'),
          'Primeiro administrador entra como admin da empresa');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000008a","role":"authenticated"}', true);

-- 7
select lives_ok(
  $$select public.excluir_empresa((select id from public.listar_empresas() where slug = 'nova8'), 'nova8')$$,
  'Operador exclui (logico) com confirmacao do endereco');

-- 11: empresa excluida libera o CNPJ
select lives_ok($$select public.criar_empresa('De novo', 'denovo8', '00000000-0000-0000-0000-00000000008c', '11222333000181')$$,
                'CNPJ de empresa excluida pode ser usado de novo');

select * from finish();
rollback;
