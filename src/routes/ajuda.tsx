import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, LifeBuoy, Search, Sparkles } from "lucide-react";
import { AppShell } from "@/views/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TextoAssistente } from "@/views/texto-assistente";
import { GUIA, buscarNoGuia } from "@/models/guia-beagleone";
import { usuarioAtualFn } from "@/services/cadastros.functions";

export const Route = createFileRoute("/ajuda")({
  head: () => ({ meta: [{ title: "Central de ajuda · BeagleOne" }] }),
  component: Ajuda,
});

function Ajuda() {
  const usuario = useQuery({ queryKey: ["usuario-atual"], queryFn: () => usuarioAtualFn() });
  const admin = usuario.data?.admin === true;
  const ti = admin || (usuario.data?.equipeId ?? null) !== null;
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);

  // Cada pessoa vê o que serve ao seu papel; o administrador vê tudo.
  const visiveis = useMemo(() => {
    const permitido = (p: (typeof GUIA)[number]["publico"]) =>
      p === "todos" || (p === "ti" && ti) || (p === "admin" && admin);
    const base = busca.trim().length >= 3 ? buscarNoGuia(busca, GUIA.length) : GUIA;
    return base.filter((s) => permitido(s.publico));
  }, [busca, ti, admin]);

  return (
    <AppShell
      title="Central de ajuda"
      subtitle="Como usar o BeagleOne: chamados, projetos, administração e assinatura"
      actions={
        <Button asChild size="sm" variant="outline" className="gap-2">
          <Link to="/assistente">
            <Sparkles className="size-4" /> Perguntar ao Assistente
          </Link>
        </Button>
      }
    >
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            autoFocus
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="O que você quer fazer? Ex.: reenviar convite, salvar baseline, abrir chamado"
            aria-label="Buscar na ajuda"
            className="pl-9"
          />
        </div>

        {visiveis.length === 0 ? (
          <div className="panel p-6 text-center text-sm text-muted-foreground">
            Nada encontrado. Tente outras palavras ou pergunte ao Assistente.
          </div>
        ) : (
          <ul className="space-y-2">
            {visiveis.map((s) => (
              <li key={s.id} className="panel">
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                  aria-expanded={aberta === s.id}
                  onClick={() => setAberta(aberta === s.id ? null : s.id)}
                >
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <LifeBuoy className="size-4 text-primary" /> {s.titulo}
                  </span>
                  {aberta === s.id ? (
                    <ChevronUp className="size-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="size-4 text-muted-foreground" />
                  )}
                </button>
                {aberta === s.id ? (
                  <div className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
                    <TextoAssistente texto={s.texto} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
