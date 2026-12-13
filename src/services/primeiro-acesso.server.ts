import { createHash } from "node:crypto";
import { getRequest } from "@tanstack/react-start/server";
import { somenteDigitos } from "@/lib/documento";
import { MENSAGEM_SENHA_FRACA, senhaForte } from "@/models/senha";

/**
 * Primeiro acesso pela tela de login. SOMENTE SERVIDOR.
 *
 * 1. A pessoa informa o e-mail e o CNPJ da empresa. Se o e-mail é de um
 *    membro ativo de uma empresa com esse CNPJ, enviamos um código de
 *    6 dígitos para o e-mail. O CNPJ sozinho não basta (é público): o
 *    código prova que a pessoa é dona do e-mail.
 * 2. Com o código, ela cria uma senha forte e já entra.
 *
 * A resposta do passo 1 é sempre a mesma, conferindo ou não, para a tela
 * não revelar quais e-mails e CNPJs existem. Limite de pedidos por
 * e-mail e por IP (o mesmo do "Esqueci minha senha").
 */

const TEMPO_MINIMO_MS = 800;

function hash(valor: string): string {
  const sal = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
  return createHash("sha256").update(`${sal}:${valor}`).digest("hex");
}

function ipDaRequisicao(): string | null {
  try {
    const h = getRequest().headers;
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || h.get("x-real-ip");
    return ip || null;
  } catch {
    return null;
  }
}

export async function enviarCodigoPrimeiroAcesso(email: string, cnpj: string): Promise<void> {
  const inicio = Date.now();
  try {
    await enviarSeConferir(email.trim().toLowerCase(), somenteDigitos(cnpj));
  } catch (e) {
    console.error("Primeiro acesso: código não enviado:", e);
  }
  const resta = TEMPO_MINIMO_MS - (Date.now() - inicio);
  if (resta > 0) await new Promise((r) => setTimeout(r, resta));
}

async function enviarSeConferir(email: string, cnpj: string): Promise<void> {
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const admin = getSupabaseAdmin();

  const ip = ipDaRequisicao();
  const { data: pode, error } = await admin.rpc("registrar_recuperacao_senha", {
    p_email_hash: hash(email),
    p_ip_hash: ip ? hash(ip) : null,
  });
  if (error) throw new Error(error.message);
  if (pode !== true) return;

  const conta = await admin.from("usuarios").select("id, nome").eq("email", email).maybeSingle();
  if (conta.error) throw new Error(conta.error.message);
  if (!conta.data) return;

  // Membro ativo de uma empresa (não excluída) com esse CNPJ.
  const empresa = await admin
    .from("tenant_membros")
    .select("tenant_id, tenants!inner(nome, cnpj, excluido_em)")
    .eq("usuario_id", conta.data.id as string)
    .eq("ativo", true)
    .eq("tenants.cnpj", cnpj)
    .is("tenants.excluido_em", null)
    .limit(1)
    .maybeSingle();
  if (empresa.error) throw new Error(empresa.error.message);
  if (!empresa.data) return;

  const gerado = await admin.auth.admin.generateLink({ type: "recovery", email });
  if (gerado.error) throw new Error(gerado.error.message);
  const codigo = gerado.data.properties.email_otp;
  if (!codigo) throw new Error("Supabase não devolveu o código.");

  const nomeEmpresa = String(
    (empresa.data as unknown as { tenants: { nome: string } }).tenants.nome ?? "",
  );
  const primeiroNome =
    String(conta.data.nome ?? "")
      .trim()
      .split(/\s+/)[0] || "olá";

  const { provedorEmail } = await import("@/services/notificacoes.server");
  await provedorEmail().enviar({
    id: `primeiro-acesso-${conta.data.id as string}-${Date.now()}`,
    para: email,
    assunto: `Seu código de acesso ao BeagleOne: ${codigo}`,
    texto:
      `Olá, ${primeiroNome}!\n\n` +
      `Para criar sua senha de acesso ao BeagleOne${nomeEmpresa ? ` (${nomeEmpresa})` : ""}, ` +
      `digite este código na tela de primeiro acesso:\n\n` +
      `${codigo}\n\n` +
      `O código vale uma única vez. Se não foi você, ignore este e-mail.\n\n—\nBeagleOne`,
  });
}

/** Confere o código, entra e grava a senha nova. */
export async function concluirPrimeiroAcesso(
  email: string,
  codigo: string,
  senha: string,
): Promise<{ erro: string | null }> {
  const emailLimpo = email.trim().toLowerCase();
  if (!senhaForte(senha, emailLimpo)) return { erro: MENSAGEM_SENHA_FRACA };

  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({
    email: emailLimpo,
    token: codigo.trim(),
    type: "recovery",
  });
  if (error) {
    if (error.code !== "otp_expired") console.error("[primeiro-acesso]", error.code, error.message);
    return { erro: "Código inválido ou vencido. Confira o e-mail ou peça um código novo." };
  }

  const { definirSenha } = await import("@/services/current-user.server");
  return definirSenha(senha);
}
