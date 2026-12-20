/**
 * Integrações: chaves de API e webhooks de saída.
 */

export const ESCOPOS_API = [
  "chamados:ler",
  "chamados:escrever",
  "ativos:ler",
  "projetos:ler",
  "mudancas:ler",
] as const;
export type EscopoApi = (typeof ESCOPOS_API)[number];

export const ESCOPO_API_LABEL: Record<EscopoApi, string> = {
  "chamados:ler": "Ler chamados",
  "chamados:escrever": "Abrir e comentar chamados",
  "ativos:ler": "Ler ativos",
  "projetos:ler": "Ler projetos e tarefas",
  "mudancas:ler": "Ler mudanças",
};

export interface ChaveApi {
  id: string;
  nome: string;
  prefixo: string;
  escopos: EscopoApi[];
  usuarioId: string;
  criadoEm: string;
  ultimoUsoEm: string | null;
  revogadaEm: string | null;
}

export const EVENTOS_WEBHOOK = [
  "chamado.criado",
  "chamado.atualizado",
  "chamado.resolvido",
  "chamado.fechado",
  "mudanca.aprovada",
  "mudanca.rejeitada",
] as const;
export type EventoWebhook = (typeof EVENTOS_WEBHOOK)[number];

export const EVENTO_WEBHOOK_LABEL: Record<EventoWebhook, string> = {
  "chamado.criado": "Chamado aberto",
  "chamado.atualizado": "Chamado atualizado (atribuição, atividade, reabertura)",
  "chamado.resolvido": "Chamado resolvido",
  "chamado.fechado": "Chamado fechado (pelo solicitante, pelo atendimento ou automático)",
  "mudanca.aprovada": "Mudança aprovada",
  "mudanca.rejeitada": "Mudança rejeitada",
};

export interface Webhook {
  id: string;
  nome: string;
  url: string;
  segredo: string;
  eventos: EventoWebhook[];
  ativo: boolean;
  criadoEm: string;
  ultimoEnvioEm: string | null;
  ultimoStatus: number | null;
  falhasSeguidas: number;
}

export interface EntregaWebhook {
  id: string;
  webhookId: string;
  evento: string;
  status: "pendente" | "enviado" | "erro";
  tentativas: number;
  respostaStatus: number | null;
  erro: string | null;
  criadoEm: string;
}

export function urlWebhookValida(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" && !!u.hostname && u.hostname.includes(".");
  } catch {
    return false;
  }
}

// ------------------------------------------------------------ satisfação

export interface Avaliacao {
  nota: number;
  comentario: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

export const NOTA_LABEL: Record<number, string> = {
  1: "Muito ruim",
  2: "Ruim",
  3: "Regular",
  4: "Bom",
  5: "Excelente",
};

export interface IndicadorSatisfacao {
  dias: number;
  total: number;
  media: number | null;
  /** % de notas 4 e 5. */
  csat: number | null;
  distribuicao: { nota: number; total: number }[];
  recentes: {
    chamadoId: string;
    codigo: string;
    titulo: string;
    nota: number;
    comentario: string | null;
    criadoEm: string;
  }[];
}
