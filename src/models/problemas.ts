import type { Priority, TicketStatus } from "@/models/itsm-types";

/**
 * Gestão de problemas (ITIL). O problema é um chamado do tipo
 * "problema"; a análise de causa raiz e a fase ficam em
 * `problema_analises`.
 */

export const FASES_PROBLEMA = ["investigacao", "erro_conhecido", "resolvido"] as const;
export type FaseProblema = (typeof FASES_PROBLEMA)[number];

export const FASE_PROBLEMA_LABEL: Record<FaseProblema, string> = {
  investigacao: "Em investigação",
  erro_conhecido: "Erro conhecido",
  resolvido: "Resolvido",
};

export const FASE_PROBLEMA_DESCRICAO: Record<FaseProblema, string> = {
  investigacao: "Buscando a causa raiz.",
  erro_conhecido: "Causa conhecida, com solução de contorno enquanto a definitiva não sai.",
  resolvido: "Solução definitiva aplicada.",
};

export interface IncidenteVinculado {
  id: string;
  codigo: string;
  titulo: string;
  status: TicketStatus;
  prioridade: Priority;
  solicitanteNome: string;
  criadoEm: string;
}

export interface Problema {
  id: string;
  codigo: string;
  titulo: string;
  descricao: string;
  status: TicketStatus;
  prioridade: Priority;
  sistemaId: string | null;
  sistemaNome: string | null;
  servicoId: string | null;
  servicoNome: string | null;
  responsavelId: string | null;
  responsavelNome: string | null;
  equipeNome: string | null;
  criadoEm: string;
  fase: FaseProblema;
  causaRaiz: string | null;
  solucaoContorno: string | null;
  solucaoDefinitiva: string | null;
  artigoId: string | null;
  erroConhecidoEm: string | null;
  resolvidoEm: string | null;
  incidentes: IncidenteVinculado[];
}

/** Resumo mostrado no incidente ligado a um problema. */
export interface ResumoProblema {
  id: string;
  codigo: string;
  titulo: string;
  fase: FaseProblema;
  solucaoContorno: string | null;
  artigoId: string | null;
}

const ABERTOS: TicketStatus[] = ["novo", "triagem", "em_andamento", "aguardando"];
export const incidenteAberto = (i: { status: TicketStatus }) => ABERTOS.includes(i.status);

/** Dias desde a abertura, para a idade do problema na lista. */
export function idadeEmDias(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86400000));
}
