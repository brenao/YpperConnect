import type { KeyboardEvent, MouseEvent } from "react";

/**
 * Linha de tabela que abre a edição com um clique em qualquer parte dela,
 * como o lápis da própria linha (marcado com `data-editar`).
 *
 * Reaproveita o botão em vez de duplicar o estado do diálogo: os diálogos
 * de edição continuam donos do próprio "aberto".
 *
 * Não reage a cliques em botões, links e campos da linha (ativar, excluir,
 * menus), nem a cliques vindos de diálogos abertos a partir da linha: o
 * React propaga eventos de portais pela árvore de componentes, mas eles
 * não estão dentro da linha no DOM.
 */
const INTERATIVO =
  "button, a, input, select, textarea, label, [role='menuitem'], [role='checkbox'], [role='switch']";

function abrir(linha: HTMLElement) {
  linha.querySelector<HTMLElement>("[data-editar]")?.click();
}

export function linhaEditavel(ativo = true) {
  if (!ativo) return {};
  return {
    tabIndex: 0,
    onClick: (e: MouseEvent<HTMLTableRowElement>) => {
      const alvo = e.target as HTMLElement;
      if (!e.currentTarget.contains(alvo)) return;
      if (alvo.closest(INTERATIVO)) return;
      abrir(e.currentTarget);
    },
    onKeyDown: (e: KeyboardEvent<HTMLTableRowElement>) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        abrir(e.currentTarget);
      }
    },
  };
}

export const CLASSE_LINHA_EDITAVEL =
  "cursor-pointer transition-colors hover:bg-secondary/40 focus-visible:bg-secondary/40 focus-visible:outline-none";
