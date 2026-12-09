// Envia por e-mail o acesso ao BeagleOne, com link novo para criar a senha.
// Usado quando a empresa foi criada pelo painel da plataforma (que só mostra
// o link na tela) ou quando a pessoa perdeu o e-mail.
//
// Uso (na raiz do projeto):
//   node --env-file=.env scripts/enviar-acesso.mjs pessoa@empresa.com
import pg from "pg";
import nodemailer from "nodemailer";
import { createClient } from "@supabase/supabase-js";

const APP_URL = process.env.APP_URL || "https://app.beagleone.com.br";
const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!email.includes("@")) {
  console.error("Informe o e-mail. Ex.: scripts/enviar-acesso.mjs pessoa@empresa.com");
  process.exit(1);
}

const e = process.env;
for (const v of ["SUPABASE_DB_URL", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SMTP_HOST", "SMTP_FROM"]) {
  if (!e[v]) {
    console.error(`Falta ${v} no .env`);
    process.exit(1);
  }
}

const db = new pg.Client({ connectionString: e.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
try {
  const { rows } = await db.query(
    `select u.id, coalesce(nullif(trim(us.nome), ''), u.raw_user_meta_data->>'full_name', '') as nome,
            u.last_sign_in_at is not null as ja_entrou,
            coalesce(string_agg(t.nome, ', ' order by t.nome), '') as empresas
       from auth.users u
       left join public.usuarios us on us.id = u.id
       left join public.tenant_membros m on m.usuario_id = u.id and m.ativo
       left join public.tenants t on t.id = m.tenant_id and t.excluido_em is null
      where lower(u.email) = $1
      group by u.id, us.nome, u.raw_user_meta_data, u.last_sign_in_at`,
    [email],
  );
  const p = rows[0];
  if (!p) throw new Error(`Nenhuma conta com o e-mail ${email}.`);

  let acesso = `Entre com o seu e-mail e a sua senha em:\n${APP_URL}`;
  if (!p.ja_entrou) {
    const admin = createClient(e.SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const g = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (g.error) throw new Error(g.error.message);
    const link =
      `${APP_URL}/auth/confirm?token_hash=` +
      `${encodeURIComponent(g.data.properties.hashed_token)}&type=email`;
    acesso =
      `Clique no link abaixo para criar a sua senha e entrar ` +
      `(ele vale uma vez e expira em 1 hora):\n${link}\n\n` +
      `Se o link expirar, é só pedir um novo em ${APP_URL}, em "Esqueci minha senha".`;
  }

  const primeiroNome = String(p.nome).trim().split(/\s+/)[0] || "tudo bem";
  const empresa = p.empresas ? ` da empresa ${p.empresas}` : "";

  await nodemailer
    .createTransport({
      host: e.SMTP_HOST,
      port: Number(e.SMTP_PORT ?? 465),
      secure: (e.SMTP_SECURE ?? "true") === "true",
      auth: { user: e.SMTP_USER, pass: e.SMTP_PASSWORD },
      tls: { rejectUnauthorized: e.SMTP_REJECT_UNAUTHORIZED !== "false" },
    })
    .sendMail({
      from: e.SMTP_FROM,
      to: email,
      subject: "Seu acesso ao BeagleOne",
      text:
        `Olá, ${primeiroNome}!\n\n` +
        `Seu acesso ao BeagleOne${empresa} está pronto. Você é o administrador: ` +
        `pode convidar a equipe, cadastrar sistemas e abrir chamados.\n\n` +
        `${acesso}\n\n—\nBeagleOne · BFA Digital`,
    });
  console.log(`✔ Acesso enviado para ${email}${p.ja_entrou ? " (já tinha senha)" : " (link novo)"}`);
} catch (err) {
  console.error("✘", err.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
