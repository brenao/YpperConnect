// Limpa a base DE VERDADE, mantendo uma empresa e uma conta de login.
//
//   - apaga todas as outras empresas e os dados delas (como apagar-empresas.mjs),
//     com assinaturas e clientes no Asaas;
//   - apaga os dados comerciais: afiliados, cupons, indicacoes, comissoes e
//     o registro de eventos do gateway;
//   - apaga todas as contas de login, menos a mantida;
//   - na empresa mantida, os dados ficam. Registros de outros membros dela
//     (chamados, projetos...) passam para a conta mantida; com o mesmo
//     registro duplicado (ex.: os dois eram aprovadores da mesma mudanca),
//     fica o da conta mantida; recurso duplicado perde so o vinculo com o login.
//
// Mantem: planos, parametros comerciais, feriados da plataforma.
//
// Uso (na raiz do projeto):
//   node --env-file=.env scripts/limpar-base.mjs <empresa-mantida> <seu-email>
//       -> SIMULACAO: mostra o que seria apagado, nao muda nada
//   node --env-file=.env scripts/limpar-base.mjs <empresa-mantida> <seu-email> --executar
//       -> apaga
//
// Tudo no banco roda numa transacao so: se qualquer passo falhar, nada muda.
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const executar = args.includes("--executar");
const [slugMantido, contaMantida] = args
  .filter((a) => !a.startsWith("--"))
  .map((s) => s.toLowerCase());

const e = process.env;
if (!slugMantido || !contaMantida?.includes("@")) {
  console.error("Uso: scripts/limpar-base.mjs <empresa-mantida> <seu-email> [--executar]");
  process.exit(1);
}
for (const v of ["SUPABASE_DB_URL", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) {
  if (!e[v]) {
    console.error(`Falta ${v} no .env`);
    process.exit(1);
  }
}

const db = new pg.Client({
  connectionString: e.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false },
});
const admin = createClient(e.SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function asaas(metodo, caminho) {
  if (!e.ASAAS_URL || !e.ASAAS_API_KEY) return "sem ASAAS_URL/ASAAS_API_KEY";
  const r = await fetch(`${e.ASAAS_URL}${caminho}`, {
    method: metodo,
    headers: { access_token: e.ASAAS_API_KEY, "User-Agent": "BeagleOne" },
  });
  return r.ok || r.status === 404 ? null : `${r.status} ${(await r.text()).slice(0, 200)}`;
}

const contar = async (sql, p = []) => Number((await db.query(sql, p)).rows[0].n);

await db.connect();
let bancoAlterado = false;
try {
  // ----------------------------------------------------------- mantidos
  const t = await db.query(`select id, nome from public.tenants where slug = $1`, [slugMantido]);
  if (!t.rows[0]) throw new Error(`Empresa ${slugMantido} nao encontrada.`);
  const tenantMantido = t.rows[0].id;

  const u = await db.query(`select id from auth.users where lower(email) = $1`, [contaMantida]);
  if (!u.rows[0]) throw new Error(`Conta ${contaMantida} nao encontrada.`);
  const usuarioMantido = u.rows[0].id;

  const vinculo = await contar(
    `select count(*) as n from public.tenant_membros where tenant_id = $1 and usuario_id = $2`,
    [tenantMantido, usuarioMantido],
  );
  if (!vinculo) throw new Error(`${contaMantida} nao e membro de ${slugMantido}.`);

  console.log(`Mantidos: empresa ${t.rows[0].nome} (${slugMantido}) e conta ${contaMantida}\n`);

  // ------------------------------------------------- outras empresas
  const { rows: empresas } = await db.query(
    `select id, slug, nome from public.tenants where id <> $1 order by nome`,
    [tenantMantido],
  );
  const ids = empresas.map((x) => x.id);
  console.log(
    `Empresas a apagar (${empresas.length}):`,
    empresas.map((x) => `${x.nome} (${x.slug})`).join(", ") || "nenhuma",
  );

  const { rows: tabelas } = await db.query(
    `select c.table_schema as s, c.table_name as t
       from information_schema.columns c
       join information_schema.tables tb
         on tb.table_schema = c.table_schema and tb.table_name = c.table_name
      where c.column_name = 'tenant_id' and tb.table_type = 'BASE TABLE'
        and c.table_schema in ('public', 'app')
      order by 1, 2`,
  );

  const { rows: assinaturas } = await db.query(
    `select id, gateway, gateway_cliente_id, gateway_assinatura_id
       from public.assinaturas where tenant_id = any($1)`,
    [ids],
  );

  // ------------------------------------------ outros membros da mantida
  const { rows: outrosMembros } = await db.query(
    `select m.usuario_id as id, coalesce(us.email, '') as email
       from public.tenant_membros m
       left join public.usuarios us on us.id = m.usuario_id
      where m.tenant_id = $1 and m.usuario_id <> $2`,
    [tenantMantido, usuarioMantido],
  );
  // Registros da empresa mantida que apontam para esses membros.
  const { rows: refs } = await db.query(
    `select c.conrelid::regclass::text as tabela,
            (select a.attname from pg_attribute a
              where a.attrelid = c.conrelid and a.attnum = c.conkey[2]) as coluna
       from pg_constraint c
      where c.contype = 'f' and c.confrelid = 'public.tenant_membros'::regclass`,
  );
  const comRegistros = [];
  for (const m of outrosMembros) {
    let total = 0;
    for (const r of refs) {
      total += await contar(
        `select count(*) as n from ${r.tabela} where tenant_id = $1 and "${r.coluna}" = $2`,
        [tenantMantido, m.id],
      );
    }
    if (total > 0) comRegistros.push({ email: m.email, registros: total });
  }
  console.log(
    `Outros membros de ${slugMantido}:`,
    outrosMembros.map((m) => m.email).join(", ") || "nenhum",
  );
  if (comRegistros.length) {
    console.log(`Registros que passam para ${contaMantida}:`);
    console.table(comRegistros);
  }

  // ------------------------------------------------------ comercial
  const comercial = {
    afiliados: await contar(`select count(*) as n from public.afiliados`),
    comissoes: await contar(`select count(*) as n from public.comissoes`),
    indicacoes: await contar(`select count(*) as n from public.indicacoes`),
    eventos_gateway: await contar(`select count(*) as n from public.eventos_gateway`),
  };
  console.log("Comercial a apagar:", comercial);

  // ---------------------------------------------------------- contas
  const { rows: contas } = await db.query(
    `select id, coalesce(email, '') as email from auth.users where id <> $1 order by email`,
    [usuarioMantido],
  );
  console.log(
    `Contas de login a apagar (${contas.length}):`,
    contas.map((c) => c.email).join(", ") || "nenhuma",
  );
  console.log(
    "Asaas:",
    assinaturas.filter((a) => a.gateway_assinatura_id).length,
    "assinatura(s) a cancelar e",
    assinaturas.filter((a) => a.gateway_cliente_id).length,
    "cliente(s) a remover",
  );

  if (!executar) {
    console.log("\nSIMULACAO: nada foi alterado. Para apagar, repita com --executar");
    process.exit(0);
  }

  // ----------------------------------------------------------- banco
  // replica: desliga os gatilhos (inclusive o que barra exclusao fisica)
  // so nesta transacao. Por isso tudo e apagado explicitamente.
  const outros = contas.map((c) => c.id);
  await db.query("begin");
  await db.query("set local session_replication_role = replica");

  // Comercial
  await db.query(`update public.assinaturas set afiliado_id = null where tenant_id = $1`, [
    tenantMantido,
  ]);
  await db.query(`delete from public.comissoes`);
  await db.query(`delete from public.indicacoes`);
  await db.query(`delete from public.afiliados`);
  await db.query(`delete from public.eventos_gateway`);

  // Outras empresas
  for (const { s, t: tab } of tabelas) {
    await db.query(`delete from "${s}"."${tab}" where tenant_id = any($1)`, [ids]);
  }
  await db.query(`delete from public.tenants where id = any($1)`, [ids]);

  // Registros dos outros membros da mantida passam para a conta mantida.
  // Colunas de pessoa: as que apontam para tenant_membros e as de autoria.
  const { rows: colunas } = await db.query(
    `select distinct c.table_name as t, c.column_name as col, c.is_nullable = 'YES' as anulavel
       from information_schema.columns c
       join information_schema.tables tb
         on tb.table_schema = c.table_schema and tb.table_name = c.table_name
      where c.table_schema = 'public' and tb.table_type = 'BASE TABLE'
        and c.data_type = 'uuid' and c.table_name <> 'tenant_membros'
        and exists (select 1 from information_schema.columns k
                     where k.table_schema = 'public' and k.table_name = c.table_name
                       and k.column_name = 'tenant_id')
        and (c.column_name = any($1)
             or (c.table_name, c.column_name) in (
               select cl.relname::text, a.attname::text
                 from pg_constraint f
                 join pg_class cl on cl.oid = f.conrelid
                 join pg_attribute a on a.attrelid = f.conrelid and a.attnum = f.conkey[2]
                where f.contype = 'f' and f.confrelid = 'public.tenant_membros'::regclass))
      order by 1, 2`,
    [["excluido_por", "autor_id", "usuario_id", "criado_por_id", "destinatario_id"]],
  );
  const membrosOutros = outrosMembros.map((m) => m.id);
  for (const { t: tab, col, anulavel } of colunas) {
    await db.query("savepoint troca");
    try {
      await db.query(
        `update public."${tab}" set "${col}" = $1 where tenant_id = $2 and "${col}" = any($3)`,
        [usuarioMantido, tenantMantido, membrosOutros],
      );
      await db.query("release savepoint troca");
    } catch (err) {
      if (err.code !== "23505") throw err;
      // Algum duplicado: troca linha a linha. Onde a conta mantida ja tem
      // o mesmo registro, fica o dela e o outro sai.
      await db.query("rollback to savepoint troca");
      const { rows: linhas } = await db.query(
        `select ctid::text as c from public."${tab}" where tenant_id = $1 and "${col}" = any($2)`,
        [tenantMantido, membrosOutros],
      );
      for (const { c } of linhas) {
        await db.query("savepoint linha");
        try {
          await db.query(`update public."${tab}" set "${col}" = $1 where ctid = $2::tid`, [
            usuarioMantido,
            c,
          ]);
          await db.query("release savepoint linha");
        } catch (e2) {
          if (e2.code !== "23505") throw e2;
          await db.query("rollback to savepoint linha");
          // Coluna opcional (ex.: recurso ligado a login): so desliga a
          // pessoa, para nao deixar orfaos. Obrigatoria: o duplicado sai.
          await db.query(
            anulavel
              ? `update public."${tab}" set "${col}" = null where ctid = $1::tid`
              : `delete from public."${tab}" where ctid = $1::tid`,
            [c],
          );
        }
      }
    }
  }

  // Outros membros da mantida e tudo que for so das contas apagadas
  await db.query(
    `delete from public.tenant_membros where tenant_id = $1 and usuario_id = any($2)`,
    [tenantMantido, outros],
  );
  await db.query(`delete from public.aceites_termos where usuario_id = any($1)`, [outros]);
  await db.query(`delete from public.usuario_preferencias where usuario_id = any($1)`, [outros]);
  await db.query(`delete from public.plataforma_admins where usuario_id = any($1)`, [outros]);
  await db.query(`delete from public.recuperacoes_senha`);
  await db.query(`delete from public.usuarios where id = any($1)`, [outros]);
  await db.query("commit");
  bancoAlterado = true;
  console.log("✔ Banco: empresas, comercial e usuarios apagados");

  // ----------------------------------------------------------- Asaas
  for (const a of assinaturas) {
    if (a.gateway !== "asaas") continue;
    if (a.gateway_assinatura_id) {
      const erro = await asaas("DELETE", `/subscriptions/${a.gateway_assinatura_id}`);
      console.log(erro ? `✘ Asaas assinatura: ${erro}` : "✔ Asaas: assinatura cancelada");
    }
    if (a.gateway_cliente_id) {
      const erro = await asaas("DELETE", `/customers/${a.gateway_cliente_id}`);
      console.log(erro ? `✘ Asaas cliente: ${erro}` : "✔ Asaas: cliente removido");
    }
  }

  // ---------------------------------------------------- contas login
  for (const c of contas) {
    const { error } = await admin.auth.admin.deleteUser(c.id);
    console.log(error ? `✘ Login ${c.email}: ${error.message}` : `✔ Login apagado: ${c.email}`);
  }
  console.log("Pronto.");
} catch (err) {
  if (!bancoAlterado) await db.query("rollback").catch(() => {});
  console.error("✘", err.message, bancoAlterado ? "" : "\nNada foi alterado no banco.");
  process.exitCode = 1;
} finally {
  await db.end();
}
