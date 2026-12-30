import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Maximize2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BeagleAnimado } from "@/views/beagle-animado";
import { ConversaAssistente } from "@/views/conversa-assistente";
import { useBeagleVisivel, useChaveConversa } from "@/lib/beagle-assistente";

const CHAVE_DICA = "bo.beagle.dica";

/**
 * Atalho do Assistente em todas as telas: o beagle no canto inferior
 * direito abre uma conversa sem sair da página. Some na própria tela do
 * Assistente (seria o mesmo chat duas vezes) e quando a pessoa desliga
 * no menu Ajuda.
 */
export function AssistenteBeagle({ temAssistente }: { temAssistente: boolean }) {
  const visivel = useBeagleVisivel();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const chave = useChaveConversa();
  const [aberto, setAberto] = useState(false);
  const [mouseEmCima, setMouseEmCima] = useState(false);
  const [dica, setDica] = useState(false);

  const naTelaDoAssistente = pathname.endsWith("/assistente");
  const ativo = visivel && temAssistente && !naTelaDoAssistente && chave !== null;

  // "Posso ajudar?" uma vez por sessão do navegador, por alguns segundos.
  useEffect(() => {
    if (!ativo) return;
    try {
      if (sessionStorage.getItem(CHAVE_DICA)) return;
      sessionStorage.setItem(CHAVE_DICA, "1");
    } catch {
      return;
    }
    const mostra = setTimeout(() => setDica(true), 1500);
    const esconde = setTimeout(() => setDica(false), 7500);
    return () => {
      clearTimeout(mostra);
      clearTimeout(esconde);
    };
  }, [ativo]);

  useEffect(() => {
    if (!aberto) return;
    const fecha = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAberto(false);
    };
    window.addEventListener("keydown", fecha);
    return () => window.removeEventListener("keydown", fecha);
  }, [aberto]);

  useEffect(() => {
    if (!ativo) setAberto(false);
  }, [ativo]);

  if (!ativo || !chave) return null;

  return (
    <>
      {aberto ? (
        <section
          role="dialog"
          aria-label="Assistente BeagleOne"
          className="fixed bottom-28 right-4 z-50 flex h-[min(600px,calc(100vh-9rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl"
        >
          <header className="flex items-center gap-2 border-b border-border px-4 py-3">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-semibold">Assistente BeagleOne</h2>
              <p className="truncate text-xs text-muted-foreground">
                Dúvidas sobre o sistema e abertura de chamados
              </p>
            </div>
            <Link
              to="/assistente"
              onClick={() => setAberto(false)}
              className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              aria-label="Abrir em tela cheia"
              title="Abrir em tela cheia"
            >
              <Maximize2 className="size-4" />
            </Link>
            <button
              type="button"
              onClick={() => setAberto(false)}
              className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              aria-label="Fechar"
              title="Fechar (Esc)"
            >
              <X className="size-4" />
            </button>
          </header>
          <ConversaAssistente chave={chave} compacto />
        </section>
      ) : null}

      <div className="fixed bottom-3 right-3 z-40 flex items-end gap-1">
        {(dica || mouseEmCima) && !aberto ? (
          <span className="mb-14 rounded-xl rounded-br-sm border border-border bg-background px-3 py-1.5 text-xs font-medium shadow-md">
            Posso ajudar?
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => {
            setAberto((a) => !a);
            setDica(false);
          }}
          onMouseEnter={() => setMouseEmCima(true)}
          onMouseLeave={() => setMouseEmCima(false)}
          onFocus={() => setMouseEmCima(true)}
          onBlur={() => setMouseEmCima(false)}
          aria-label={aberto ? "Fechar o Assistente" : "Perguntar ao Assistente"}
          aria-expanded={aberto}
          className={cn(
            "rounded-2xl p-1 transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
            aberto && "translate-y-0",
          )}
        >
          <BeagleAnimado brincando={mouseEmCima && !aberto} />
        </button>
      </div>
    </>
  );
}
