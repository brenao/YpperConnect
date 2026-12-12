/**
 * Ativos de TI / CMDB: inventário de hardware, software, licenças,
 * contratos e serviços de nuvem, ligados a chamados e mudanças.
 */

export const TIPOS_ATIVO = [
  "hardware",
  "software",
  "licenca",
  "contrato",
  "nuvem",
  "rede",
  "outro",
] as const;
export type TipoAtivo = (typeof TIPOS_ATIVO)[number];

export const TIPO_ATIVO_LABEL: Record<TipoAtivo, string> = {
  hardware: "Hardware",
  software: "Software",
  licenca: "Licença",
  contrato: "Contrato",
  nuvem: "Serviço de nuvem",
  rede: "Rede",
  outro: "Outro",
};

export const STATUS_ATIVO = ["em_uso", "estoque", "manutencao", "descartado"] as const;
export type StatusAtivo = (typeof STATUS_ATIVO)[number];

export const STATUS_ATIVO_LABEL: Record<StatusAtivo, string> = {
  em_uso: "Em uso",
  estoque: "Em estoque",
  manutencao: "Em manutenção",
  descartado: "Descartado",
};

/** Campos que fazem sentido por tipo (o formulário esconde o resto). */
export const USA_SERIE: ReadonlySet<TipoAtivo> = new Set(["hardware", "rede"]);
export const USA_LICENCAS: ReadonlySet<TipoAtivo> = new Set(["software", "licenca", "nuvem"]);
export const USA_VENCIMENTO: ReadonlySet<TipoAtivo> = new Set([
  "software",
  "licenca",
  "contrato",
  "nuvem",
]);

export interface Ativo {
  id: string;
  codigo: string;
  nome: string;
  tipo: TipoAtivo;
  categoria: string | null;
  status: StatusAtivo;
  fabricante: string | null;
  modelo: string | null;
  numeroSerie: string | null;
  patrimonio: string | null;
  responsavelId: string | null;
  departamentoId: string | null;
  localidadeId: string | null;
  sistemaId: string | null;
  fornecedorId: string | null;
  dataAquisicao: string | null;
  valorAquisicao: number | null;
  garantiaAte: string | null;
  vencimento: string | null;
  quantidadeLicencas: number | null;
  observacoes: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

export interface OpcaoSimples {
  id: string;
  nome: string;
}

export interface OpcoesAtivo {
  departamentos: OpcaoSimples[];
  localidades: OpcaoSimples[];
  sistemas: OpcaoSimples[];
  fornecedores: OpcaoSimples[];
}

/** Chamado ou mudança ligado ao ativo (detalhe do ativo). */
export interface RegistroLigado {
  id: string;
  codigo: string;
  titulo: string;
  status: string;
  criadoEm: string;
}

export interface DetalheAtivo {
  chamados: RegistroLigado[];
  mudancas: RegistroLigado[];
}

/** Ativo ligado a um chamado ou mudança, com o impacto. */
export interface AtivoVinculado {
  id: string;
  codigo: string;
  nome: string;
  tipo: TipoAtivo;
  status: StatusAtivo;
  /** Chamados em aberto ligados ao ativo (fora o próprio registro). */
  chamadosAbertos: number;
}

export type AlvoVinculo = "chamado" | "mudanca";

// ---------------------------------------------------------------- prazos

/** Data (AAAA-MM-DD) → dias até ela, contados no dia local. */
export function diasAte(data: string | null, hoje = new Date()): number | null {
  if (!data) return null;
  const [a, m, d] = data.split("-").map(Number);
  const alvo = Date.UTC(a!, (m ?? 1) - 1, d ?? 1);
  const base = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.round((alvo - base) / 86400000);
}

/** O prazo mais próximo do ativo: garantia ou vencimento. */
export function proximoPrazo(a: Pick<Ativo, "garantiaAte" | "vencimento" | "status">): {
  rotulo: string;
  data: string;
  dias: number;
} | null {
  if (a.status === "descartado") return null;
  const prazos = [
    { rotulo: "Garantia", data: a.garantiaAte },
    { rotulo: "Vencimento", data: a.vencimento },
  ]
    .map((p) => ({ ...p, dias: diasAte(p.data) }))
    .filter((p): p is { rotulo: string; data: string; dias: number } => p.dias !== null);
  if (!prazos.length) return null;
  return prazos.sort((x, y) => x.dias - y.dias)[0]!;
}

export type SituacaoPrazo = "vencido" | "critico" | "atencao" | "ok";

export function situacaoPrazo(dias: number): SituacaoPrazo {
  if (dias < 0) return "vencido";
  if (dias <= 7) return "critico";
  if (dias <= 30) return "atencao";
  return "ok";
}

export function fmtDataCurta(data: string | null): string {
  if (!data) return "—";
  const [a, m, d] = data.split("-");
  return `${d}/${m}/${a}`;
}
