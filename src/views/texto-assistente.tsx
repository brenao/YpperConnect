import { Fragment, type ReactNode } from "react";

/**
 * Markdown curto das respostas do assistente: **negrito**, listas com
 * "- " e links internos [texto](/caminho). Links externos viram texto,
 * e nada é inserido como HTML.
 */
const TOKEN = /(\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\))/g;

function trecho(texto: string): ReactNode[] {
  return texto.split(TOKEN).map((parte, i) => {
    if (/^\*\*[^*]+\*\*$/.test(parte)) {
      return (
        <strong key={i} className="font-semibold text-foreground">
          {parte.slice(2, -2)}
        </strong>
      );
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(parte);
    if (link) {
      const [, rotulo, destino] = link;
      // Só caminhos internos simples: nada de "//host", "/\\host" ou esquemas.
      return destino && /^\/(?![/\\])[\w\-./?=&%]*$/.test(destino) ? (
        <a key={i} href={destino} className="font-medium text-primary hover:underline">
          {rotulo}
        </a>
      ) : (
        <Fragment key={i}>{rotulo}</Fragment>
      );
    }
    return <Fragment key={i}>{parte}</Fragment>;
  });
}

export function TextoAssistente({ texto }: { texto: string }) {
  const linhas = texto.split("\n");
  return (
    <>
      {linhas.map((linha, i) => {
        const item = /^\s*[-*•]\s+(.*)$/.exec(linha);
        const titulo = /^\s*#{1,4}\s+(.*)$/.exec(linha);
        if (item) {
          return (
            <span key={i} className="flex gap-2">
              <span aria-hidden>•</span>
              <span>{trecho(item[1] ?? "")}</span>
            </span>
          );
        }
        if (titulo) {
          return (
            <span key={i} className="block font-semibold text-foreground">
              {trecho(titulo[1] ?? "")}
            </span>
          );
        }
        return (
          <span key={i} className="block min-h-[1em]">
            {trecho(linha)}
          </span>
        );
      })}
    </>
  );
}
