/** Relatório de atendimento (ITIL): o que `relatorio_atendimento` devolve. */

export interface LinhaRelatorio {
  nome: string;
  resolvidos: number;
  mttrHoras: number | null;
  slaPct: number | null;
  fcrPct: number | null;
  avaliacoes: number;
  csatPct: number | null;
}

export interface RelatorioAtendimento {
  dias: number;
  resumo: {
    abertos: number;
    vencidos: number;
    criados: number;
    resolvidos: number;
    mttrHoras: number | null;
    mttaHoras: number | null;
    slaPct: number | null;
    fcrPct: number | null;
    reabertosPct: number | null;
    avaliacoes: number;
    csatPct: number | null;
  };
  idade: { faixa: string; total: number }[];
  porPrioridade: {
    prioridade: string;
    resolvidos: number;
    abertos: number;
    mttrHoras: number | null;
    slaPct: number | null;
  }[];
  porEquipe: LinhaRelatorio[];
  porAnalista: LinhaRelatorio[];
}

export const PERIODOS_RELATORIO = [30, 90, 180, 365] as const;

/** 30,5 h → "30,5 h"; acima de 48 h, em dias. */
export function fmtHoras(h: number | null): string {
  if (h === null || h === undefined) return "—";
  if (h >= 48) return `${(h / 24).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} d`;
  return `${h.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`;
}

export const fmtPct = (v: number | null) => (v === null || v === undefined ? "—" : `${v}%`);

/** CSV com ; e BOM (abre direto no Excel em português). */
export function paraCsv(cabecalho: string[], linhas: (string | number | null)[][]): string {
  const campo = (v: string | number | null) => {
    const t = v === null || v === undefined ? "" : String(v);
    return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return "﻿" + [cabecalho, ...linhas].map((l) => l.map(campo).join(";")).join("\r\n");
}
