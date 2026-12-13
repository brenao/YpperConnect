import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { cnpjValido, somenteDigitos } from "@/lib/documento";

/**
 * Solicitação de acesso (cliente novo) e a fila dela no painel da plataforma.
 *
 * Quem pede não entra no sistema: a equipe BeagleOne recebe o aviso por
 * e-mail, entra em contato e libera pelo painel (Plataforma › Empresas),
 * que cria a empresa e manda o e-mail de acesso.
 */

export const FAIXAS_USUARIOS = ["3-10", "11-25", "26-50", "51+"] as const;
export const MODULOS_INTERESSE = ["itsm", "projetos", "suite", "nao_sei"] as const;
export const SITUACOES_SOLICITACAO = ["nova", "em_contato", "liberada", "recusada"] as const;

export type SituacaoSolicitacao = (typeof SITUACOES_SOLICITACAO)[number];

const entrada = z.object({
  nome: z.string().trim().min(2, "Informe o seu nome").max(120),
  email: z.string().trim().toLowerCase().email("E-mail inválido").max(200),
  telefone: z.string().trim().max(30).optional(),
  empresa: z.string().trim().min(2, "Informe o nome da empresa").max(160),
  cnpj: z.string().transform(somenteDigitos).refine(cnpjValido, "CNPJ inválido"),
  faixa: z.enum(FAIXAS_USUARIOS),
  modulo: z.enum(MODULOS_INTERESSE),
  integracao: z.boolean(),
  integracaoQual: z.string().trim().max(500).optional(),
  terceiros: z.boolean(),
  terceirosQual: z.string().trim().max(500).optional(),
  mensagem: z.string().trim().max(2000).optional(),
  cupom: z.string().trim().max(40).optional(),
});

export type EntradaSolicitacao = z.input<typeof entrada>;

const NOME_FAIXA: Record<(typeof FAIXAS_USUARIOS)[number], string> = {
  "3-10": "3 a 10 usuários",
  "11-25": "11 a 25 usuários",
  "26-50": "26 a 50 usuários",
  "51+": "51 ou mais usuários",
};
const NOME_MODULO: Record<(typeof MODULOS_INTERESSE)[number], string> = {
  itsm: "ITSM (atendimento)",
  projetos: "Projetos",
  suite: "Suíte (ITSM e Projetos)",
  nao_sei: "Ainda não sei",
};

export const solicitarAcessoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => entrada.parse(d))
  .handler(async ({ data }) => {
    const inicio = Date.now();
    try {
      await registrar(data);
    } catch (e) {
      console.error("[solicitacao-acesso]", e);
      throw new Error("Não foi possível enviar agora. Tente de novo em alguns minutos.");
    }
    const resta = 600 - (Date.now() - inicio);
    if (resta > 0) await new Promise((r) => setTimeout(r, resta));
    return { ok: true };
  });

async function registrar(d: z.output<typeof entrada>): Promise<void> {
  const { createHash } = await import("node:crypto");
  const { getRequest } = await import("@tanstack/react-start/server");
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const admin = getSupabaseAdmin();

  let ipHash: string | null = null;
  try {
    const h = getRequest().headers;
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || h.get("x-real-ip");
    if (ip) {
      const sal = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
      ipHash = createHash("sha256").update(`${sal}:${ip}`).digest("hex");
    }
  } catch {
    /* sem IP: segue só com o limite por CNPJ */
  }

  const { data: id, error } = await admin.rpc("registrar_solicitacao_acesso", {
    p_nome: d.nome,
    p_email: d.email,
    p_telefone: d.telefone ?? "",
    p_empresa: d.empresa,
    p_cnpj: d.cnpj,
    p_faixa: d.faixa,
    p_modulo: d.modulo,
    p_integracao: d.integracao,
    p_integracao_qual: d.integracao ? (d.integracaoQual ?? "") : "",
    p_terceiros: d.terceiros,
    p_terceiros_qual: d.terceiros ? (d.terceirosQual ?? "") : "",
    p_mensagem: d.mensagem ?? "",
    p_cupom: d.cupom ?? "",
    p_ip_hash: ipHash,
  });
  if (error) throw new Error(error.message);
  if (!id) return; // passou do limite: responde igual, sem e-mail

  const { provedorEmail } = await import("@/services/notificacoes.server");
  const email = provedorEmail();
  const cnpjFmt = d.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  const resumo =
    `Empresa: ${d.empresa}\nCNPJ: ${cnpjFmt}\nUsuários: ${NOME_FAIXA[d.faixa]}\n` +
    `Interesse: ${NOME_MODULO[d.modulo]}\n` +
    `Integração com sistema existente: ${d.integracao ? `sim${d.integracaoQual ? ` (${d.integracaoQual})` : ""}` : "não"}\n` +
    `Empresas terceiras abrindo chamados: ${d.terceiros ? `sim${d.terceirosQual ? ` (${d.terceirosQual})` : ""}` : "não"}\n`;

  // Aviso para a equipe BeagleOne (operadores da plataforma).
  const { data: operadores } = await admin.rpc("emails_operadores_plataforma");
  const destinos = ((operadores ?? []) as string[]).filter(Boolean);
  const base = process.env["APP_URL"] ?? "https://app.beagleone.com.br";
  for (const para of destinos) {
    await email
      .enviar({
        id: `solicitacao-${id as string}-${para}`,
        para,
        assunto: `Nova solicitação de acesso: ${d.empresa}`,
        texto:
          `Nova solicitação de acesso ao BeagleOne.\n\n` +
          `Contato: ${d.nome}\nE-mail: ${d.email}\nTelefone: ${d.telefone || "—"}\n\n` +
          resumo +
          (d.mensagem ? `\nMensagem:\n${d.mensagem}\n` : "") +
          (d.cupom ? `\nCupom/indicação: ${d.cupom}\n` : "") +
          `\nVer e liberar: ${base}/plataforma/solicitacoes\n\n—\nBeagleOne`,
      })
      .catch((e: unknown) => console.error("[solicitacao-acesso] aviso não enviado", e));
  }

  // Confirmação para quem pediu.
  await email
    .enviar({
      id: `solicitacao-confirmacao-${id as string}`,
      para: d.email,
      assunto: "Recebemos sua solicitação de acesso ao BeagleOne",
      texto:
        `Olá, ${d.nome.split(/\s+/)[0]}!\n\n` +
        `Recebemos o pedido de acesso da ${d.empresa}. Nossa equipe vai entrar em contato ` +
        `para entender a sua operação e liberar o acesso.\n\n` +
        `O que você nos informou:\n${resumo}\n` +
        `Se precisar falar antes, responda para contato@beagleone.com.br.\n\n—\nBeagleOne`,
    })
    .catch((e: unknown) => console.error("[solicitacao-acesso] confirmação não enviada", e));
}

// ------------------------------------------------------------ plataforma

export interface Solicitacao {
  id: string;
  nomeContato: string;
  email: string;
  telefone: string | null;
  empresa: string;
  cnpj: string;
  faixaUsuarios: string;
  modulo: string | null;
  integracao: boolean;
  integracaoQual: string | null;
  terceiros: boolean;
  terceirosQual: string | null;
  mensagem: string | null;
  cupom: string | null;
  situacao: SituacaoSolicitacao;
  observacao: string | null;
  criadoEm: string;
}

async function sb() {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  return getSupabaseServerClient();
}

export const listarSolicitacoesFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<Solicitacao[]> => {
    const { data, error } = await (
      await sb()
    )
      .from("solicitacoes_acesso")
      .select(
        "id, nome_contato, email, telefone, empresa, cnpj, faixa_usuarios, modulo, integracao, integracao_qual, terceiros, terceiros_qual, mensagem, cupom, situacao, observacao, criado_em",
      )
      .order("criado_em", { ascending: false })
      .limit(300);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({
      id: r.id as string,
      nomeContato: r.nome_contato as string,
      email: r.email as string,
      telefone: (r.telefone as string | null) ?? null,
      empresa: r.empresa as string,
      cnpj: r.cnpj as string,
      faixaUsuarios: r.faixa_usuarios as string,
      modulo: (r.modulo as string | null) ?? null,
      integracao: Boolean(r.integracao),
      integracaoQual: (r.integracao_qual as string | null) ?? null,
      terceiros: Boolean(r.terceiros),
      terceirosQual: (r.terceiros_qual as string | null) ?? null,
      mensagem: (r.mensagem as string | null) ?? null,
      cupom: (r.cupom as string | null) ?? null,
      situacao: r.situacao as SituacaoSolicitacao,
      observacao: (r.observacao as string | null) ?? null,
      criadoEm: r.criado_em as string,
    }));
  },
);

export const atualizarSolicitacaoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        situacao: z.enum(SITUACOES_SOLICITACAO),
        observacao: z.string().trim().max(2000).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { error } = await (
      await sb()
    )
      .from("solicitacoes_acesso")
      .update({ situacao: data.situacao, observacao: data.observacao || null })
      .eq("id", data.id);
    if (error) {
      throw new Error(error.code === "42501" ? "Só o operador da plataforma." : error.message);
    }
    return { ok: true };
  });

export { NOME_FAIXA, NOME_MODULO };
