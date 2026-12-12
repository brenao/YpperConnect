import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NOTA_LABEL } from "@/models/integracoes";
import { avaliacaoChamadoFn, avaliarChamadoFn } from "@/services/integracoes.functions";
import { cn } from "@/lib/utils";

/**
 * Avaliação do atendimento dentro do chamado. O solicitante avalia (ou
 * muda a nota) quando o chamado está resolvido ou fechado; a TI só vê.
 */
export function AvaliacaoChamado({
  chamadoId,
  souSolicitante,
  podeAvaliar,
}: {
  chamadoId: string;
  souSolicitante: boolean;
  /** Chamado resolvido ou fechado. */
  podeAvaliar: boolean;
}) {
  const qc = useQueryClient();
  const chave = ["avaliacao", chamadoId];
  const q = useQuery({
    queryKey: chave,
    queryFn: () => avaliacaoChamadoFn({ data: { id: chamadoId } }),
  });
  const [nota, setNota] = useState<number | null>(null);
  const [comentario, setComentario] = useState("");
  const [editando, setEditando] = useState(false);

  const salvar = useMutation({
    mutationFn: (n: number) =>
      avaliarChamadoFn({ data: { id: chamadoId, nota: n, comentario: comentario || null } }),
    onSuccess: () => {
      toast.success("Obrigado pela avaliação!");
      setEditando(false);
      setNota(null);
      setComentario("");
      void qc.invalidateQueries({ queryKey: chave });
    },
    onError: (e: Error) => toast.error("Não foi possível avaliar", { description: e.message }),
  });

  const a = q.data;
  if (q.isPending) return null;
  // A TI vê a avaliação quando existe; sem avaliação, nada a mostrar.
  if (!souSolicitante && !a) return null;
  if (souSolicitante && !podeAvaliar && !a) return null;

  const mostrarFormulario = souSolicitante && podeAvaliar && (!a || editando);
  const atual = nota ?? a?.nota ?? null;

  return (
    <section className="space-y-2 rounded-lg border border-border bg-surface p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Avaliação do atendimento
      </p>
      {mostrarFormulario ? (
        <>
          <Estrelas valor={atual} onEscolher={setNota} />
          <Textarea
            rows={2}
            maxLength={2000}
            placeholder="Quer contar mais? (opcional)"
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={!atual || salvar.isPending}
              onClick={() => atual && salvar.mutate(atual)}
            >
              {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Enviar avaliação
            </Button>
            {a ? (
              <Button size="sm" variant="ghost" onClick={() => setEditando(false)}>
                Cancelar
              </Button>
            ) : null}
          </div>
        </>
      ) : a ? (
        <div className="space-y-1 text-sm">
          <div className="flex items-center gap-2">
            <Estrelas valor={a.nota} />
            <span className="text-xs text-muted-foreground">{NOTA_LABEL[a.nota]}</span>
            {souSolicitante && podeAvaliar ? (
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto h-7 text-xs"
                onClick={() => setEditando(true)}
              >
                Mudar
              </Button>
            ) : null}
          </div>
          {a.comentario ? (
            <p className="whitespace-pre-line text-muted-foreground">“{a.comentario}”</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function Estrelas({
  valor,
  onEscolher,
}: {
  valor: number | null;
  onEscolher?: (n: number) => void;
}) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => {
        const cheia = valor !== null && n <= valor;
        const icone = (
          <Star
            className={cn(
              "size-5",
              cheia ? "fill-warning text-warning" : "text-muted-foreground/50",
            )}
          />
        );
        return onEscolher ? (
          <button
            key={n}
            type="button"
            aria-label={`${n} — ${NOTA_LABEL[n]}`}
            title={NOTA_LABEL[n]}
            onClick={() => onEscolher(n)}
          >
            {icone}
          </button>
        ) : (
          <span key={n}>{icone}</span>
        );
      })}
    </div>
  );
}
