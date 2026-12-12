/** Página de status pública do BeagleOne. */

export const COMPONENTES_STATUS = ["aplicacao", "banco", "login", "email", "api"] as const;
export type ComponenteStatus = (typeof COMPONENTES_STATUS)[number];

export const COMPONENTE_LABEL: Record<ComponenteStatus, string> = {
  aplicacao: "Aplicação (app.beagleone.com.br)",
  banco: "Banco de dados",
  login: "Login e autenticação",
  email: "Envio de e-mails",
  api: "API e webhooks",
};

export type SituacaoComponente = "operacional" | "manutencao" | "degradado" | "indisponivel";

export const SITUACAO_LABEL: Record<SituacaoComponente, string> = {
  operacional: "Operacional",
  manutencao: "Em manutenção",
  degradado: "Instável",
  indisponivel: "Fora do ar",
};

export const SEVERIDADES = ["manutencao", "degradado", "indisponivel"] as const;
export type Severidade = (typeof SEVERIDADES)[number];

export interface IncidenteStatus {
  id: string;
  titulo: string;
  descricao: string | null;
  severidade: Severidade;
  componentes: ComponenteStatus[];
  inicio: string;
  fim: string | null;
}

export interface StatusPublico {
  geral: SituacaoComponente;
  componentes: { id: ComponenteStatus; situacao: SituacaoComponente }[];
  incidentes: IncidenteStatus[];
  verificadoEm: string;
}

const PESO: Record<SituacaoComponente, number> = {
  operacional: 0,
  manutencao: 1,
  degradado: 2,
  indisponivel: 3,
};

export function pior(a: SituacaoComponente, b: SituacaoComponente): SituacaoComponente {
  return PESO[b] > PESO[a] ? b : a;
}
