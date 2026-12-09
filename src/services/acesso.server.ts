/**
 * E-mail de acesso do administrador de uma empresa. SOMENTE SERVIDOR.
 *
 * Usado quando o operador da plataforma cria a empresa e pelo botão
 * "Reenviar acesso". Com link (conta nova ou que nunca entrou): a pessoa
 * define a senha. Sem link (já entrou alguma vez): entra com a senha que
 * já tem.
 */
export async function enviarEmailAcesso(a: {
  tenantId: string;
  empresa: string;
  usuarioId: string;
  email: string;
  nome: string;
  link: string | null;
}): Promise<void> {
  const { urlDoApp } = await import("@/repositories/usuarios.repo");
  const primeiroNome = a.nome.trim().split(/\s+/)[0] || "tudo bem";

  const acesso = a.link
    ? `Clique no link abaixo para criar a sua senha e entrar:\n${a.link}\n\n` +
      `O link vale uma vez. Se ele expirar, use "Esqueci minha senha" em ${urlDoApp()}/login.`
    : `Entre com o seu e-mail e a senha que você já usa:\n${urlDoApp()}/login`;

  const corpo =
    `Olá, ${primeiroNome}!\n\n` +
    `Seu acesso ao BeagleOne da empresa ${a.empresa} está pronto. Você é o administrador: ` +
    `pode convidar a equipe, cadastrar sistemas e abrir chamados.\n\n` +
    `${acesso}\n\n—\nBeagleOne · mensagem automática, não responda este e-mail.`;

  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const { error } = await getSupabaseAdmin()
    .from("notificacoes")
    .insert({
      tenant_id: a.tenantId,
      tipo: "boas_vindas",
      destinatario_id: a.usuarioId,
      destinatario_email: a.email.trim().toLowerCase(),
      assunto: `Seu acesso ao BeagleOne · ${a.empresa}`,
      corpo,
    });
  if (error) throw new Error(error.message);

  try {
    const { processarFila } = await import("@/services/notificacoes.server");
    await processarFila();
  } catch (e) {
    // Fica na fila; a rotina agendada tenta de novo.
    console.error("E-mail de acesso ficou na fila para nova tentativa:", e);
  }
}
