/** Cores dos cards do quadro (kanban) do projeto, escolhidas por empresa. */

export interface CoresCards {
  padrao: string;
  atraso: string;
  concluido: string;
}

/** As de sempre: post-it amarelo, laranja quando atrasa, bege quando conclui. */
export const CORES_PADRAO: CoresCards = {
  padrao: "#fde68a",
  atraso: "#fdba74",
  concluido: "#e7e3cf",
};

export const COR_VALIDA = /^#[0-9a-fA-F]{6}$/;

/**
 * Texto que se lê sobre a cor: escuro em fundo claro, claro em fundo
 * escuro (luminância relativa, como no WCAG).
 */
export function corDoTexto(fundo: string): string {
  if (!COR_VALIDA.test(fundo)) return "#1f1a00";
  const canal = (i: number) => {
    const c = parseInt(fundo.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
  return l > 0.4 ? "#1f1a00" : "#ffffff";
}
