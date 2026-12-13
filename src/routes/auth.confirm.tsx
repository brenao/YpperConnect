import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import logo from "@/assets/beagleone-logo.webp";
import { confirmarLinkFn } from "@/services/sessao.functions";

type TipoLink = "invite" | "email" | "recovery";

/**
 * Destino dos links de convite, de acesso e de "Esqueci minha senha".
 *
 * O token só é usado quando a pessoa clica em "Continuar". Antes ele era
 * trocado por sessão assim que a página abria, e os filtros de e-mail das
 * empresas (Microsoft Defender, Mimecast e afins), que abrem todo link
 * para conferir, gastavam o token antes da pessoa: o link chegava "já
 * usado". Esses filtros abrem a página, mas não clicam em botão.
 */
export const Route = createFileRoute("/auth/confirm")({
  head: () => ({
    meta: [{ title: "Acessar · BeagleOne" }, { name: "robots", content: "noindex" }],
  }),
  validateSearch: (s: Record<string, unknown>): { token_hash: string; type: TipoLink } => {
    const tipo = s["type"];
    return {
      token_hash: typeof s["token_hash"] === "string" ? s["token_hash"] : "",
      type: tipo === "invite" || tipo === "recovery" ? tipo : "email",
    };
  },
  component: ConfirmarLink,
});

const TITULO: Record<TipoLink, string> = {
  invite: "Bem-vindo ao BeagleOne",
  email: "Acesse o BeagleOne",
  recovery: "Crie uma senha nova",
};

function ConfirmarLink() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(
    search.token_hash ? null : "Link incompleto. Peça um novo link de acesso.",
  );

  async function continuar() {
    setEnviando(true);
    try {
      const r = await confirmarLinkFn({
        data: { tokenHash: search.token_hash, tipo: search.type },
      });
      if (r.erro) {
        setErro(r.erro);
        setEnviando(false);
        return;
      }
      await navigate({
        to: "/definir-senha",
        search: search.type === "recovery" ? { tipo: "recovery" } : {},
      });
    } catch {
      setErro("Não foi possível validar o link agora. Tente de novo em alguns segundos.");
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm text-center">
        <img
          src={logo}
          alt="BeagleOne"
          width={384}
          height={384}
          className="mx-auto mb-8 h-24 w-auto"
        />
        <div className="rounded-lg border border-border bg-card p-6">
          {erro ? (
            <>
              <h1 className="text-lg font-semibold">Não foi possível acessar</h1>
              <p className="mt-2 text-sm text-muted-foreground">{erro}</p>
              <Link
                to="/esqueci-senha"
                className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-md bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                Receber um link novo
              </Link>
              <Link to="/login" className="mt-4 inline-block text-sm text-primary hover:underline">
                Ir para o login
              </Link>
            </>
          ) : (
            <>
              <h1 className="text-lg font-semibold">{TITULO[search.type]}</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Clique em continuar para validar seu acesso e definir sua senha.
              </p>
              <button
                type="button"
                onClick={() => void continuar()}
                disabled={enviando}
                className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                {enviando ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden /> Validando...
                  </>
                ) : (
                  <>
                    Continuar <ArrowRight className="size-4" aria-hidden />
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
