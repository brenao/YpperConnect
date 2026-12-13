import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatarValor } from "@/models/itsm-types";
import { SEMAFORO_CLASSE, semaforoIndice, valorAgregado } from "@/services/projeto-metricas";
import { informarCustoRealizadoFn } from "@/services/projetos.functions";
import { cn } from "@/lib/utils";

/**
 * Investimento e valor agregado (EVM) do projeto.
 *
 * Sem CAPEX, mostra só o índice de prazo (SPI), que não depende de
 * dinheiro. Com CAPEX, mostra planejado × agregado; com o custo
 * realizado informado, o índice de custo (CPI) e a estimativa no término.
 */
export function PainelValorAgregado({
  pro = true,
  projetoId,
  capex,
  moeda,
  custoRealizado,
  custoRealizadoEm,
  esperado,
  real,
  gerencia,
  onSalvo,
}: {
  /** No Essencial, só o investimento; SPI, CPI e estimativa são do Pro. */
  pro?: boolean;
  projetoId: string;
  capex: number | string | null;
  moeda: string | null;
  custoRealizado: number | string | null;
  custoRealizadoEm: Date | string | null;
  esperado: number;
  real: number;
  gerencia: boolean;
  onSalvo: () => void;
}) {
  const [editando, setEditando] = useState(false);
  const ev = valorAgregado({ esperado, real, capex, custoRealizado: custoRealizado ?? null });
  const v = (n: number | null) => formatarValor(n, moeda) ?? "—";
  const indice = (rotulo: string, valor: number | null, ajuda: string) => {
    const s = semaforoIndice(valor);
    return (
      <div title={ajuda}>
        <p className="text-[11px] text-muted-foreground">{rotulo}</p>
        <p
          className={cn(
            "mt-0.5 inline-block rounded-md border px-1.5 font-mono text-sm font-semibold",
            s ? SEMAFORO_CLASSE[s] : "border-border text-muted-foreground",
          )}
        >
          {valor === null ? "—" : valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
        </p>
      </div>
    );
  };

  if (!pro) {
    return (
      <div className="panel p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Investimento</p>
        <p
          className={cn(
            "mt-1 font-mono text-2xl font-semibold",
            ev.orcamento === null && "text-muted-foreground",
          )}
        >
          {v(ev.orcamento)}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Orçamento (CAPEX). Índices de prazo e custo (SPI e CPI) no plano Pro.
        </p>
      </div>
    );
  }

  return (
    <div className="panel p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          Investimento e valor agregado
        </p>
        {gerencia && ev.orcamento !== null ? (
          <Button
            size="sm"
            variant="ghost"
            className="-mr-2 -mt-1 h-7 gap-1 text-xs"
            onClick={() => setEditando(true)}
          >
            <Pencil className="size-3" /> Custo realizado
          </Button>
        ) : null}
      </div>

      {ev.orcamento === null ? (
        <>
          <p className="mt-1 font-mono text-2xl font-semibold text-muted-foreground">—</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Sem desembolso previsto. Informe o CAPEX no cadastro para acompanhar custo.
          </p>
          <div className="mt-3">
            {indice(
              "SPI (prazo)",
              ev.spi,
              "Progresso real ÷ esperado pela baseline. 1,00 = no ritmo do plano; abaixo disso, atrasando.",
            )}
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 font-mono text-2xl font-semibold">{v(ev.orcamento)}</p>
          <p className="text-xs text-muted-foreground">
            Orçamento (CAPEX) · planejado até hoje {v(ev.planejado)} · agregado {v(ev.agregado)}
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {indice(
              "SPI (prazo)",
              ev.spi,
              "Progresso real ÷ esperado pela baseline. 1,00 = no ritmo do plano; abaixo disso, atrasando.",
            )}
            {indice(
              "CPI (custo)",
              ev.cpi,
              "Valor agregado ÷ custo realizado. 1,00 = gastando o previsto; abaixo disso, acima do orçamento.",
            )}
            <div title="Estimativa no término: orçamento ÷ CPI.">
              <p className="text-[11px] text-muted-foreground">Estimativa final</p>
              <p className="mt-0.5 font-mono text-sm">{v(ev.estimativaFinal)}</p>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            {ev.realizado === null
              ? "Custo realizado não informado: sem CPI."
              : `Realizado ${v(ev.realizado)}${
                  custoRealizadoEm
                    ? ` em ${new Date(custoRealizadoEm).toLocaleDateString("pt-BR", { timeZone: "UTC" })}`
                    : ""
                }`}
          </p>
        </>
      )}

      <DialogoCusto
        aberto={editando}
        projetoId={projetoId}
        atual={custoRealizado === null || custoRealizado === "" ? null : Number(custoRealizado)}
        moeda={moeda}
        onFechar={() => setEditando(false)}
        onSalvo={onSalvo}
      />
    </div>
  );
}

function DialogoCusto({
  aberto,
  projetoId,
  atual,
  moeda,
  onFechar,
  onSalvo,
}: {
  aberto: boolean;
  projetoId: string;
  atual: number | null;
  moeda: string | null;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  // Centavos como dígitos, igual ao campo de CAPEX do cadastro.
  const [digitos, setDigitos] = useState(atual === null ? "" : String(Math.round(atual * 100)));
  const valor = digitos === "" ? null : Number(digitos) / 100;

  const salvar = useMutation({
    mutationFn: (v: number | null) =>
      informarCustoRealizadoFn({ data: { id: projetoId, valor: v } }),
    onSuccess: () => {
      toast.success("Custo realizado atualizado");
      onSalvo();
      onFechar();
    },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  return (
    <Dialog
      open={aberto}
      onOpenChange={(o) => {
        if (o) setDigitos(atual === null ? "" : String(Math.round(atual * 100)));
        else onFechar();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Custo realizado</DialogTitle>
          <DialogDescription>
            Quanto o projeto já gastou até hoje (do financeiro). Atualize quando o número mudar.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="custo-realizado">Valor</Label>
          <Input
            id="custo-realizado"
            inputMode="numeric"
            value={valor === null ? "" : (formatarValor(valor, moeda) ?? "")}
            placeholder={formatarValor(0, moeda) ?? ""}
            onChange={(e) => setDigitos(e.target.value.replace(/\D/g, "").slice(0, 14))}
          />
        </div>
        <DialogFooter>
          {atual !== null ? (
            <Button
              variant="ghost"
              className="mr-auto text-muted-foreground"
              disabled={salvar.isPending}
              onClick={() => salvar.mutate(null)}
            >
              Apagar
            </Button>
          ) : null}
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            disabled={salvar.isPending || valor === null}
            onClick={() => salvar.mutate(valor)}
          >
            {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
