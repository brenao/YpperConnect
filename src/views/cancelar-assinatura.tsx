import { useState } from "react";
import { limparSessaoCache } from "@/lib/sessao-cache";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cancelarAssinaturaClienteFn } from "@/services/comercial.functions";
import type { SituacaoPlano } from "@/models/plano";

const MOTIVOS = [
  "Preço",
  "Faltou alguma função",
  "Difícil de usar",
  "Vamos usar outra ferramenta",
  "Projeto encerrado / empresa parou",
  "Outro",
];

const dataBr = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("pt-BR");

/**
 * Cancelamento pelo próprio administrador. O acesso vai até o fim do
 * período já pago (no teste, encerra hoje) e as cobranças param no Asaas.
 */
export function CancelarAssinatura({ plano }: { plano: SituacaoPlano }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [detalhe, setDetalhe] = useState("");
  const cancelar = useMutation({
    mutationFn: () =>
      cancelarAssinaturaClienteFn({
        data: { motivo: [motivo, detalhe.trim()].filter(Boolean).join(": ") },
      }),
    onSuccess: (r) => {
      limparSessaoCache();
      toast.success("Cancelamento agendado", {
        description: `O acesso continua até ${dataBr(r.encerraEm)}. Nenhuma nova cobrança será feita.`,
      });
      setAberto(false);
      void qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error("Não foi possível cancelar", { description: e.message }),
  });

  if (plano.cortesia || plano.status === "cancelada") return null;
  if (plano.encerraEm) {
    return (
      <p className="text-sm text-muted-foreground">
        Cancelamento agendado: o acesso vai até <strong>{dataBr(plano.encerraEm)}</strong>. Para
        desfazer, fale com contato@beagleone.com.br.
      </p>
    );
  }

  return (
    <section className="panel space-y-3 p-5">
      {!aberto ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            Quer encerrar? O acesso continua até o fim do período já pago.
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={() => setAberto(true)}
          >
            Cancelar assinatura
          </Button>
        </div>
      ) : (
        <>
          <p className="font-medium">Cancelar assinatura</p>
          <p className="text-sm text-muted-foreground">
            {plano.status === "teste"
              ? "No período de teste o acesso encerra hoje."
              : `O acesso continua até ${plano.periodoFim ? dataBr(plano.periodoFim) : "o fim do período pago"} e as próximas cobranças são canceladas.`}
          </p>
          <div className="space-y-2">
            <Label>Por que você está cancelando?</Label>
            <div className="flex flex-wrap gap-2">
              {MOTIVOS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMotivo(m)}
                  className={
                    "h-8 rounded-full border px-3 text-sm " +
                    (motivo === m
                      ? "border-primary bg-primary/10"
                      : "border-border text-muted-foreground")
                  }
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <Textarea
            rows={3}
            maxLength={800}
            placeholder="Conte um pouco mais (opcional). Isso nos ajuda a melhorar."
            value={detalhe}
            onChange={(e) => setDetalhe(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              variant="destructive"
              disabled={!motivo || cancelar.isPending}
              onClick={() => cancelar.mutate()}
            >
              {cancelar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Confirmar cancelamento
            </Button>
            <Button variant="ghost" onClick={() => setAberto(false)}>
              Voltar
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
