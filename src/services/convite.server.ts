import type { ContextoUsuario } from "@/services/current-user.server";

/**
 * Convite por e-mail de um usuário cadastrado pelo administrador.
 * SOMENTE SERVIDOR.
 *
 * Vai pela mesma fila das outras notificações (tipo boas_vindas) e é
 * enviado na hora. O link continua aparecendo na tela: se o e-mail
 * atrasar ou cair no spam, o administrador ainda pode repassá-lo.
 */
export async function enviarConvite(
  ctx: ContextoUsuario,
  d: { id: string; nome: string; email: string; link: string | null },
): Promise<void> {
  const { enfileirar } = await import("@/repositories/notificacoes.repo");
  const email = d.email.trim().toLowerCase();
  await enfileirar({
    tipo: "boas_vindas",
    destinatarioId: d.id,
    destinatarioEmail: email,
    assunto: `Convite para ${ctx.tenantNome} no BeagleOne`,
    corpo: await corpoConvite({
      tenantId: ctx.tenantId,
      nome: d.nome,
      email,
      link: d.link,
      abertura: `${ctx.nome} adicionou você à empresa ${ctx.tenantNome} no BeagleOne.`,
    }),
  });

  // Falha de envio não desfaz o cadastro: a notificação fica na fila com
  // status de erro e é tentada de novo nas próximas passadas.
  const { processarFila } = await import("@/services/notificacoes.server");
  await processarFila();
}

/**
 * Lembrete do convite para quem ainda não criou a senha. Usado pelo
 * administrador da empresa e pelo operador da plataforma (que não é
 * membro da empresa): grava direto na fila da empresa informada.
 */
export async function enviarLembreteConvite(d: {
  tenantId: string;
  empresa: string;
  usuarioId: string;
  nome: string;
  email: string;
}): Promise<void> {
  const email = d.email.trim().toLowerCase();
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const { error } = await getSupabaseAdmin()
    .from("notificacoes")
    .insert({
      tenant_id: d.tenantId,
      tipo: "boas_vindas",
      destinatario_id: d.usuarioId,
      destinatario_email: email,
      assunto: `Lembrete: convite para ${d.empresa} no BeagleOne`,
      corpo: await corpoConvite({
        tenantId: d.tenantId,
        nome: d.nome,
        email,
        link: null,
        abertura: `Seu acesso à empresa ${d.empresa} no BeagleOne está esperando por você.`,
      }),
    });
  if (error) throw new Error(error.message);
  try {
    const { processarFila } = await import("@/services/notificacoes.server");
    await processarFila();
  } catch (e) {
    console.error("Lembrete de convite ficou na fila para nova tentativa:", e);
  }
}

/**
 * O caminho principal é o Primeiro acesso (e-mail + CNPJ + código): não
 * expira e não é consumido por antivírus que abrem links do e-mail.
 */
async function corpoConvite(d: {
  tenantId: string;
  nome: string;
  email: string;
  link: string | null;
  abertura: string;
}): Promise<string> {
  const { urlDoApp } = await import("@/repositories/usuarios.repo");
  const primeiroNome = d.nome.trim().split(/\s+/)[0] || "olá";
  const cnpj = await cnpjDaEmpresa(d.tenantId);
  const passos =
    `Para criar sua senha:\n` +
    `1. Acesse ${urlDoApp()}/primeiro-acesso\n` +
    `2. Informe este e-mail (${d.email})` +
    (cnpj ? ` e o CNPJ da empresa: ${cnpj}` : " e o CNPJ da empresa") +
    `\n3. Digite o código de 6 dígitos que enviaremos e crie sua senha.`;
  const atalho = d.link
    ? `\n\nSe preferir, use o link direto (vale uma vez, por 24 horas):\n${d.link}`
    : "";
  return `Olá, ${primeiroNome}!\n\n${d.abertura}\n\n${passos}${atalho}\n\n—\nBeagleOne`;
}

/** CNPJ da empresa formatado (00.000.000/0000-00), ou null. */
async function cnpjDaEmpresa(tenantId: string): Promise<string | null> {
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const { data } = await getSupabaseAdmin()
    .from("tenants")
    .select("cnpj")
    .eq("id", tenantId)
    .maybeSingle();
  const d = String(data?.cnpj ?? "").replace(/\D/g, "");
  if (d.length !== 14) return null;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/**
 * Convite do afiliado para o portal. Afiliado não pertence a nenhuma
 * empresa, então não passa pela fila (que é por empresa): envia direto.
 * Quem chama trata a falha — o link continua na tela para o operador.
 */
export async function enviarConviteAfiliado(d: {
  nome: string;
  email: string;
  codigo: string;
  descontoPct: number;
  link: string | null;
}): Promise<void> {
  const { provedorEmail } = await import("@/services/notificacoes.server");
  const { urlDoApp } = await import("@/repositories/usuarios.repo");

  const primeiroNome = d.nome.trim().split(/\s+/)[0] ?? d.nome;
  const acesso = d.link
    ? `Defina sua senha e acesse o portal (o link vale uma vez e expira em 1 hora):\n${d.link}`
    : `Acesse o portal com a sua conta de sempre:\n${urlDoApp()}/afiliado`;
  const beneficio =
    d.descontoPct > 0
      ? ` Quem usar o cupom ganha ${d.descontoPct}% de desconto na assinatura.`
      : "";

  await provedorEmail().enviar({
    id: `afiliado-${d.codigo}`,
    para: d.email.trim().toLowerCase(),
    assunto: "Seu cupom de parceiro BeagleOne",
    texto:
      `Olá, ${primeiroNome}!\n\n` +
      `Você agora é parceiro do BeagleOne. Seu cupom de indicação é ${d.codigo}: ` +
      `peça para o cliente informá-lo na contratação.${beneficio}\n\n` +
      `Link direto, que já preenche o cupom:\n${urlDoApp()}/solicitar-acesso?cupom=${d.codigo}\n\n` +
      `${acesso}\n\n—\nBeagleOne`,
  });
}
