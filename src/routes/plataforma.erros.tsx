import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { AppShell } from "@/views/app-shell";
import { buscarErrosTelaFn, type ErroTela } from "@/services/erros.functions";

/**
 * Busca das falhas de tela pelo código que a pessoa cola no chamado
 * (BO-XXXX-XXXX), pela mensagem ou pelo endereço. Guardadas por 90 dias.
 */
export const Route = createFileRoute("/plataforma/erros")({
  head: () => ({ meta: [{ title: "Erros de tela · BeagleOne" }] }),
  component: Erros,
});

function Erros() {
  const [termo, setTermo] = useState("");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["erros-tela", busca],
    queryFn: () => buscarErrosTelaFn({ data: { termo: busca } }),
  });
  return (
    <AppShell
      trilha="Plataforma"
      title="Erros de tela"
      subtitle="Cole o código que o cliente mandou (BO-XXXX-XXXX) ou busque pela mensagem. Últimos 90 dias."
    >
      <form
        className="relative mb-4 max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          setBusca(termo);
        }}
      >
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9 font-mono"
          placeholder="BO-1A2B-3C4D, mensagem ou endereço"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
        />
      </form>
      {q.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : q.isError ? (
        <p className="text-sm text-destructive">{q.error.message}</p>
      ) : (q.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum erro encontrado.</p>
      ) : (
        <div className="panel divide-y divide-border">
          {(q.data ?? []).map((e: ErroTela) => (
            <div key={e.id} className="p-4">
              <button
                type="button"
                className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-1 text-left"
                onClick={() => setAberto(aberto === e.id ? null : e.id)}
              >
                <span className="font-mono text-sm">{e.codigo}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{e.mensagem}</span>
                <span className="text-xs text-muted-foreground">
                  {new Date(e.criadoEm).toLocaleString("pt-BR", {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </span>
              </button>
              {aberto === e.id ? (
                <div className="mt-3 space-y-2 text-xs">
                  <p>
                    <span className="text-muted-foreground">Endereço:</span>{" "}
                    <span className="break-all font-mono">{e.endereco}</span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Usuário:</span>{" "}
                    {e.usuario ?? "sem sessão"}
                  </p>
                  {e.pilha ? (
                    <pre className="max-h-72 overflow-auto rounded-md bg-muted/50 p-3 font-mono text-[11px] leading-relaxed">
                      {e.pilha}
                    </pre>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
