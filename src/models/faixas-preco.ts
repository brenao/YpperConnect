/**
 * Preço por faixa de usuários pagantes (tabela faixas_preco).
 *
 * Desconto progressivo POR DEGRAU: cada usuário paga o preço da faixa em
 * que ele cai (do 1º ao 10º cheio, do 11º ao 25º com o desconto da faixa 2
 * etc.). Mesma conta de app.total_por_faixas no banco, inclusive o
 * arredondamento do preço por usuário em centavos. O banco é quem cobra;
 * aqui é só para mostrar na tela.
 */
export interface Faixa {
  /** Último usuário da faixa; nulo = sem limite (só a última). */
  ate: number | null;
  descontoPct: number;
}

export interface LinhaFaixa {
  de: number;
  ate: number | null;
  descontoPct: number;
  /** Preço por usuário nesta faixa, em centavos. */
  unitCentavos: number;
  /** Quantos dos usuários contratados caem nesta faixa. */
  usuarios: number;
}

export function precoNaFaixa(unitCentavos: number, descontoPct: number): number {
  return Math.round((unitCentavos * (100 - descontoPct)) / 100);
}

export function linhasFaixas(qtd: number, unitCentavos: number, faixas: Faixa[]): LinhaFaixa[] {
  let anterior = 0;
  return faixas.map((f) => {
    const fim = f.ate ?? Number.POSITIVE_INFINITY;
    const usuarios = Math.max(0, Math.min(qtd, fim) - anterior);
    const linha: LinhaFaixa = {
      de: anterior + 1,
      ate: f.ate,
      descontoPct: f.descontoPct,
      unitCentavos: precoNaFaixa(unitCentavos, f.descontoPct),
      usuarios,
    };
    anterior = f.ate ?? anterior;
    return linha;
  });
}

export function totalPorFaixas(qtd: number, unitCentavos: number, faixas: Faixa[]): number {
  if (faixas.length === 0) return qtd * unitCentavos;
  return linhasFaixas(qtd, unitCentavos, faixas).reduce(
    (s, l) => s + l.usuarios * l.unitCentavos,
    0,
  );
}

/** "1 a 10", "11 a 25", "51 ou mais". */
export function rotuloFaixa(l: { de: number; ate: number | null }): string {
  return l.ate === null ? `${l.de} ou mais` : `${l.de} a ${l.ate}`;
}
