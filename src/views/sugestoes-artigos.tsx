import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BookOpen, CheckCircle2, ChevronDown, ChevronUp, Lightbulb } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { TextoAssistente } from "@/views/texto-assistente";
import { registrarDeflexaoFn, sugerirArtigosFn } from "@/services/sugestao-artigos.functions";

/**
 * Enquanto a pessoa descreve o problema, mostra artigos da base de
 * conhecimento que podem resolver. Sem IA (custo zero). Se resolver,
 * ela desiste do chamado e o "chamado evitado" é registrado.
 */
export function SugestoesArtigos({
  texto,
  onResolvido,
}: {
  texto: string;
  onResolvido: () => void;
}) {
  const [estavel, setEstavel] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setEstavel(texto.trim()), 600);
    return () => clearTimeout(t);
  }, [texto]);

  const q = useQuery({
    queryKey: ["sugestoes-artigos", estavel],
    queryFn: () => sugerirArtigosFn({ data: { texto: estavel.slice(0, 2400) } }),
    enabled: estavel.length >= 12,
    staleTime: 60_000,
  });
  const [aberto, setAberto] = useState<string | null>(null);

  const resolveu = useMutation({
    mutationFn: (artigoId: string) =>
      registrarDeflexaoFn({ data: { artigoId, origem: "novo_chamado" } }),
    onSuccess: () => {
      toast.success("Que bom que resolveu!", { description: "O chamado não foi aberto." });
      onResolvido();
    },
    onError: () => onResolvido(),
  });

  const artigos = q.data ?? [];
  if (estavel.length < 12 || artigos.length === 0) return null;

  return (
    <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Lightbulb className="size-4 text-primary" /> Antes de abrir, veja se isto resolve:
      </p>
      <ul className="space-y-2">
        {artigos.map((a) => (
          <li key={a.id} className="rounded-md border border-border bg-background p-2.5">
            <button
              type="button"
              className="flex w-full items-start justify-between gap-2 text-left"
              onClick={() => setAberto(aberto === a.id ? null : a.id)}
              aria-expanded={aberto === a.id}
            >
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <BookOpen className="size-3.5 shrink-0 text-muted-foreground" />
                  {a.titulo}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{a.resumo}</span>
              </span>
              {aberto === a.id ? (
                <ChevronUp className="size-4 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
              )}
            </button>
            {aberto === a.id ? (
              <div className="mt-2 space-y-2 border-t border-border pt-2">
                <div className="max-h-64 overflow-y-auto text-sm text-muted-foreground">
                  <TextoAssistente texto={a.conteudo} />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  disabled={resolveu.isPending}
                  onClick={() => resolveu.mutate(a.id)}
                >
                  <CheckCircle2 className="size-3.5 text-success" /> Resolveu meu problema
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-muted-foreground">
        Não resolveu? Continue preenchendo e registre o chamado normalmente.
      </p>
    </div>
  );
}
