/**
 * Gestão de mudanças (ITIL 4: habilitação de mudanças).
 *
 * Tipos, rótulos e regras de tela. As regras de fluxo valem no banco
 * (funções enviar/decidir/iniciar/concluir/cancelar_mudanca); aqui só
 * decidimos o que mostrar.
 */

export const TIPOS_MUDANCA = ["padrao", "normal", "emergencial"] as const;
export type TipoMudanca = (typeof TIPOS_MUDANCA)[number];

export const RISCOS_MUDANCA = ["baixo", "medio", "alto"] as const;
export type RiscoMudanca = (typeof RISCOS_MUDANCA)[number];

export const IMPACTOS_MUDANCA = ["alto", "medio", "baixo"] as const;
export type ImpactoMudanca = (typeof IMPACTOS_MUDANCA)[number];

export const STATUS_MUDANCA = [
  "rascunho",
  "em_aprovacao",
  "aprovada",
  "rejeitada",
  "em_execucao",
  "concluida",
  "falhou",
  "cancelada",
] as const;
export type StatusMudanca = (typeof STATUS_MUDANCA)[number];

export type DecisaoAprovador = "pendente" | "aprovada" | "rejeitada";

export const TIPO_MUDANCA_LABEL: Record<TipoMudanca, string> = {
  padrao: "Padrão",
  normal: "Normal",
  emergencial: "Emergencial",
};

export const TIPO_MUDANCA_AJUDA: Record<TipoMudanca, string> = {
  padrao: "Rotina de risco baixo, pré-aprovada. Não passa pelo comitê.",
  normal: "Passa pelo comitê: todos os aprovadores precisam aprovar.",
  emergencial: "Correção urgente: basta um aprovador.",
};

export const RISCO_MUDANCA_LABEL: Record<RiscoMudanca, string> = {
  baixo: "Baixo",
  medio: "Médio",
  alto: "Alto",
};

export const IMPACTO_MUDANCA_LABEL: Record<ImpactoMudanca, string> = {
  alto: "Alto",
  medio: "Médio",
  baixo: "Baixo",
};

export const STATUS_MUDANCA_LABEL: Record<StatusMudanca, string> = {
  rascunho: "Rascunho",
  em_aprovacao: "Em aprovação",
  aprovada: "Aprovada",
  rejeitada: "Rejeitada",
  em_execucao: "Em execução",
  concluida: "Concluída",
  falhou: "Falhou",
  cancelada: "Cancelada",
};

/** Cor do selo de status (classes do tema). */
export const STATUS_MUDANCA_COR: Record<StatusMudanca, string> = {
  rascunho: "border-border text-muted-foreground",
  em_aprovacao: "border-warning/40 text-warning",
  aprovada: "border-info/40 text-info",
  rejeitada: "border-destructive/40 text-destructive",
  em_execucao: "border-primary/40 text-primary",
  concluida: "border-success/40 text-success",
  falhou: "border-destructive/40 text-destructive",
  cancelada: "border-border text-muted-foreground line-through",
};

export const EVENTO_MUDANCA_LABEL: Record<string, string> = {
  criada: "Mudança registrada",
  enviada: "Enviada para aprovação",
  voto_aprovado: "Aprovou",
  voto_rejeitado: "Rejeitou",
  aprovada: "Mudança aprovada",
  rejeitada: "Mudança rejeitada",
  iniciada: "Execução iniciada",
  concluida: "Concluída com sucesso",
  falhou: "Concluída com falha",
  cancelada: "Cancelada",
};

/** Conteúdo editável: só em rascunho ou depois de rejeitada. */
export const editavel = (s: StatusMudanca) => s === "rascunho" || s === "rejeitada";
export const cancelavel = (s: StatusMudanca) =>
  s === "rascunho" || s === "em_aprovacao" || s === "aprovada" || s === "rejeitada";
/** Ocupa a agenda: entra no cálculo de conflito de janela. */
export const ocupaAgenda = (s: StatusMudanca) =>
  s === "em_aprovacao" || s === "aprovada" || s === "em_execucao";

export interface AprovadorMudanca {
  usuarioId: string;
  /** Nível na hierarquia de aprovação: o 1 vota primeiro, depois o 2... */
  ordem: number;
  decisao: DecisaoAprovador;
  comentario: string | null;
  decididoEm: string | null;
}

export interface Mudanca {
  id: string;
  codigo: string;
  titulo: string;
  descricao: string;
  tipo: TipoMudanca;
  risco: RiscoMudanca;
  impacto: ImpactoMudanca;
  /** Primeiro sistema (compatibilidade). Use sistemaIds. */
  sistemaId: string | null;
  /** Todos os sistemas afetados. */
  sistemaIds: string[];
  servicoId: string | null;
  solicitanteId: string;
  responsavelId: string | null;
  equipeId: string | null;
  planoImplantacao: string | null;
  planoRetorno: string | null;
  planoTeste: string | null;
  /** ISO 8601. */
  inicioPrevisto: string | null;
  fimPrevisto: string | null;
  inicioReal: string | null;
  fimReal: string | null;
  status: StatusMudanca;
  resultado: string | null;
  criadoEm: string;
  aprovadores: AprovadorMudanca[];
}

export interface EventoMudanca {
  id: string;
  evento: string;
  autorId: string | null;
  detalhe: string | null;
  criadoEm: string;
}

export interface ChamadoLigado {
  id: string;
  codigo: string;
  titulo: string;
  status: string;
}

export interface ProjetoLigado {
  id: string;
  nome: string;
  status: string;
}

export const PLANOS_MUDANCA = ["implantacao", "teste", "retorno"] as const;
export type PlanoMudanca = (typeof PLANOS_MUDANCA)[number];
export const PLANO_MUDANCA_LABEL: Record<PlanoMudanca, string> = {
  implantacao: "Plano de implantação",
  teste: "Plano de testes",
  retorno: "Plano de retorno",
};

export interface AnexoMudanca {
  id: string;
  plano: PlanoMudanca;
  nome: string;
  tamanho: number;
  criadoEm: string;
}

export interface DetalheMudanca {
  historico: EventoMudanca[];
  chamados: ChamadoLigado[];
  projetos: ProjetoLigado[];
  anexos: AnexoMudanca[];
}

/** Nível que vota agora (o menor com pendência); null se ninguém está pendente. */
export function nivelAtual(aprovadores: AprovadorMudanca[]): number | null {
  const pend = aprovadores.filter((a) => a.decisao === "pendente").map((a) => a.ordem);
  return pend.length ? Math.min(...pend) : null;
}

/** Tamanho legível: 820 KB, 3,4 MB. */
export function fmtTamanho(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

export const TAMANHO_MAXIMO_ANEXO = 25 * 1024 * 1024;

/**
 * Outras mudanças em algum dos mesmos sistemas com janela sobreposta. Só contam as
 * que ocupam a agenda (em aprovação, aprovadas ou em execução).
 */
export function conflitosDeJanela(m: Mudanca, todas: Mudanca[]): Mudanca[] {
  if (m.sistemaIds.length === 0 || !m.inicioPrevisto || !m.fimPrevisto) return [];
  const ini = Date.parse(m.inicioPrevisto);
  const fim = Date.parse(m.fimPrevisto);
  const meus = new Set(m.sistemaIds);
  return todas.filter(
    (o) =>
      o.id !== m.id &&
      o.sistemaIds.some((s) => meus.has(s)) &&
      ocupaAgenda(o.status) &&
      o.inicioPrevisto !== null &&
      o.fimPrevisto !== null &&
      Date.parse(o.inicioPrevisto) < fim &&
      Date.parse(o.fimPrevisto) > ini,
  );
}

/** Data e hora curtas no fuso do navegador. */
export function fmtData(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
