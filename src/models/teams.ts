/**
 * Avisos de chamados em canais do Microsoft Teams.
 *
 * Usado na tela (rótulos, validação do link) e no servidor (validação
 * antes de gravar e antes de enviar). O banco confere o mesmo formato.
 */

export const EVENTOS_TEAMS = ["aberto", "atribuido", "atividade", "resolvido", "reaberto"] as const;
export type EventoTeams = (typeof EVENTOS_TEAMS)[number];

export const EVENTO_TEAMS_LABEL: Record<EventoTeams, string> = {
  aberto: "Chamado aberto",
  atribuido: "Chamado atribuído",
  atividade: "Nova atividade",
  resolvido: "Chamado resolvido",
  reaberto: "Chamado reaberto",
};

export const EVENTOS_TEAMS_PADRAO: EventoTeams[] = ["aberto", "atribuido", "resolvido", "reaberto"];

export const PRIORIDADES_TEAMS = ["P1", "P2", "P3", "P4"] as const;
export type PrioridadeTeams = (typeof PRIORIDADES_TEAMS)[number];

/**
 * Só links do app Workflows (Power Automate / Logic Apps), em https.
 * Impede que o servidor seja usado para chamar endereços internos.
 */
const HOSTS_TEAMS = /\.(logic\.azure\.com|powerplatform\.com|powerautomate\.com)$/i;

export function linkTeamsValido(url: string): boolean {
  if (url.length > 2048) return false;
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      (u.port === "" || u.port === "443") &&
      u.username === "" &&
      u.password === "" &&
      HOSTS_TEAMS.test(u.hostname)
    );
  } catch {
    return false;
  }
}

/** Link mascarado para a tela: o link inteiro é um segredo. */
export function mascararLinkTeams(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}/…${url.slice(-6)}`;
  } catch {
    return "…";
  }
}

export interface CanalTeams {
  id: string;
  nome: string;
  /** null = canal geral da empresa (recebe de todos os chamados). */
  equipeId: string | null;
  equipeNome: string | null;
  /** Link mascarado; o completo nunca vai para o navegador. */
  linkMascarado: string;
  eventos: EventoTeams[];
  /** null = todas as prioridades. */
  prioridades: PrioridadeTeams[] | null;
  ativo: boolean;
  ultimoEnvioEm: string | null;
  ultimoErro: string | null;
}
