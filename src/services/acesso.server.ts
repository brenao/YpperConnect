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
  const corpo = mensagemBoasVindas({
    nome: a.nome,
    empresa: a.empresa,
    link: a.link,
    login: `${urlDoApp()}/login`,
  });

  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const { error } = await getSupabaseAdmin()
    .from("notificacoes")
    .insert({
      tenant_id: a.tenantId,
      tipo: "boas_vindas",
      destinatario_id: a.usuarioId,
      destinatario_email: a.email.trim().toLowerCase(),
      assunto: `Boas-vindas ao BeagleOne · ${a.empresa}`,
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

/**
 * Texto das boas-vindas do administrador (painel da plataforma e
 * contratação pelo site). `detalhe` entra depois da apresentação, por
 * exemplo o plano contratado.
 */
export function mensagemBoasVindas(a: {
  nome: string;
  empresa: string;
  link: string | null;
  login: string;
  detalhe?: string | undefined;
}): string {
  const primeiroNome = a.nome.trim().split(/\s+/)[0];
  const saudacao = primeiroNome
    ? `Olá, ${primeiroNome}! Boas-vindas ao BeagleOne.`
    : "Boas-vindas ao BeagleOne.";

  const acesso = a.link
    ? `Para começar, crie a sua senha:\n${a.link}\n\n` +
      `O link vale uma vez. Se ele expirar, use "Esqueci minha senha" na tela de entrada.`
    : `Entre com o seu e-mail e a senha que você já usa:\n${a.login}`;

  return (
    `${saudacao}\n\n` +
    `A partir de agora, ${a.empresa} conta com o BeagleOne: a plataforma que reúne o ` +
    `atendimento de TI, com chamados nas práticas ITIL, e a gestão de projetos num só lugar, ` +
    `com inteligência artificial para ajudar na triagem e no acompanhamento.` +
    (a.detalhe ? `\n\n${a.detalhe}` : "") +
    `\n\nVocê é o administrador da conta. Bons primeiros passos:\n` +
    `• Convide a sua equipe de TI\n` +
    `• Cadastre os sistemas e serviços que vocês atendem\n` +
    `• Abra o primeiro chamado ou o primeiro projeto\n\n` +
    `${acesso}\n\n` +
    `Dúvidas? Escreva para contato@beagleone.com.br.\n\n` +
    `Bom trabalho!\nEquipe BeagleOne` +
    `\n\n—\nVocê recebeu este e-mail porque foi cadastrado como administrador de ${a.empresa} no BeagleOne.`
  );
}
