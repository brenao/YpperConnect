import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import logo from "@/assets/beagleone-logo.webp";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NOTA_LABEL } from "@/models/integracoes";
import { dadosAvaliacaoLinkFn, enviarAvaliacaoLinkFn } from "@/services/integracoes.functions";
import { cn } from "@/lib/utils";

/**
 * Avaliação do atendimento pelo link do e-mail de chamado resolvido.
 * Não pede login: a assinatura do link identifica o chamado e quem o
 * abriu. Quem abre o link pode mudar a nota depois.
 */
export const Route = createFileRoute("/avaliar")({
  head: () => ({
    meta: [{ title: "Avaliar atendimento · BeagleOne" }, { name: "robots", content: "noindex" }],
  }),
  validateSearch: (s: Record<string, unknown>): { t?: string } => {
    const t = s["t"];
    return typeof t === "string" && t.length <= 120 ? { t } : {};
  },
  component: Avaliar,
});

const ROSTOS = ["😞", "🙁", "😐", "🙂", "😀"];

function Avaliar() {
  const { t } = Route.useSearch();
  const q = useQuery({
    queryKey: ["avaliar", t],
    queryFn: () => dadosAvaliacaoLinkFn({ data: { t: t ?? "" } }),
    enabled: !!t && t.length >= 40,
    retry: false,
  });
  const [nota, setNota] = useState<number | null>(null);
  const [comentario, setComentario] = useState("");
  const [enviado, setEnviado] = useState(false);

  const enviar = useMutation({
    mutationFn: (n: number) =>
      enviarAvaliacaoLinkFn({ data: { t: t ?? "", nota: n, comentario: comentario || null } }),
    onSuccess: () => setEnviado(true),
  });

  const d = q.data;
  const atual = nota ?? d?.nota ?? null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <img src={logo} alt="BeagleOne" width={384} height={384} className="h-20 w-auto" />
        </div>
        <div className="panel space-y-5 p-6">
          {!t || t.length < 40 || (q.isFetched && !d) ? (
            <p className="text-center text-sm text-muted-foreground">
              Este link de avaliação não é válido. Use o botão do e-mail do chamado resolvido.
            </p>
          ) : q.isPending ? (
            <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Carregando...
            </p>
          ) : !d ? null : enviado ? (
            <div className="space-y-2 text-center">
              <CheckCircle2 className="mx-auto size-10 text-success" />
              <p className="text-lg font-semibold">Obrigado pela avaliação!</p>
              <p className="text-sm text-muted-foreground">
                Sua opinião ajuda a equipe de {d.empresa || "TI"} a melhorar o atendimento.
              </p>
            </div>
          ) : !d.podeAvaliar ? (
            <p className="text-center text-sm text-muted-foreground">
              O chamado {d.codigo} ainda não está resolvido. A avaliação abre quando ele for
              resolvido.
            </p>
          ) : (
            <>
              <div className="space-y-1 text-center">
                <p className="text-xs text-muted-foreground">
                  {d.empresa} · <span className="font-mono">{d.codigo}</span>
                </p>
                <h1 className="text-lg font-semibold">Como foi o atendimento?</h1>
                <p className="text-sm text-muted-foreground">{d.titulo}</p>
              </div>
              <div className="flex justify-center gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setNota(n)}
                    aria-label={`${n} — ${NOTA_LABEL[n]}`}
                    aria-pressed={atual === n}
                    className={cn(
                      "flex w-14 flex-col items-center gap-1 rounded-lg border p-2 text-2xl transition",
                      atual === n
                        ? "border-primary bg-primary/10"
                        : "border-border hover:border-primary/40",
                    )}
                  >
                    {ROSTOS[n - 1]}
                    <span className="text-[10px] text-muted-foreground">{NOTA_LABEL[n]}</span>
                  </button>
                ))}
              </div>
              <Textarea
                rows={3}
                maxLength={2000}
                placeholder="Quer contar mais? (opcional)"
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
              />
              {enviar.isError ? (
                <p className="text-center text-xs text-destructive">{enviar.error.message}</p>
              ) : null}
              <Button
                className="w-full"
                disabled={!atual || enviar.isPending}
                onClick={() => atual && enviar.mutate(atual)}
              >
                {enviar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                {d.nota ? "Atualizar avaliação" : "Enviar avaliação"}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
