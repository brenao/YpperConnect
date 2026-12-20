-- API: escopos e eventos novos; erros de tela so para o operador.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(4);

select ok(exists (select 1 from pg_constraint where conname = 'ck_api_chaves_escopos'
                   and pg_get_constraintdef(oid) ilike '%projetos:ler%'), 'Escopo projetos:ler aceito');
select ok(exists (select 1 from pg_constraint where conname = 'ck_webhooks_eventos'
                   and pg_get_constraintdef(oid) ilike '%chamado.fechado%'), 'Evento chamado.fechado aceito');

insert into public.erros_tela (codigo, mensagem, endereco) values ('BO-1A2B-3C4D', 'teste', '/x');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000054a1', 'ana@er54.com'),
                                          ('00000000-0000-0000-0000-0000000054a0', 'op@er54.com');
insert into public.plataforma_admins (usuario_id) values ('00000000-0000-0000-0000-0000000054a0');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000054a1","role":"authenticated"}', true);
select is((select count(*)::int from public.erros_tela), 0, 'Cliente nao ve erros de tela');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000054a0","role":"authenticated"}', true);
select is((select count(*)::int from public.erros_tela where codigo = 'BO-1A2B-3C4D'), 1, 'Operador ve erros de tela');

select * from finish();
rollback;
