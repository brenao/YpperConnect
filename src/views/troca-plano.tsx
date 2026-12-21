import { useEffect, useMemo, useState } from "react";
import { limparSessaoCache } from "@/lib/sessao-cache";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SituacaoPlano } from "@/models/plano";
import {
  aplicarTrocaPlanoFn,
  planosPublicosFn,
  simularTrocaPlanoFn,
} from "@/services/checkout.functions";
import { cn } from "@/lib/utils";

/**
 * Troca de plano pelo administrador: do grátis para um pago, ou entre
 * planos pagos. O preço vem do servidor (mesmo cálculo da cobrança,
 * com cupom e desconto anual), nunca da tela.
 */

const MODULO_LABEL: Record<string, string> = {
  itsm: "ITSM",
  projetos: "Projetos",
  suite: "Suíte (ITSM + Projetos)",
};

const reais = (c: number) =>
  (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR");

export function TrocaPlano({ atual }: { atual: SituacaoPlano }) {
  const qc = useQueryClient();
  const planos = useQuery({ queryKey: ["planos-publicos"], queryFn: () => planosPublicosFn() });
  const faixasTexto = (planos.data?.faixas ?? [])
    .map((f, i, todas) => {
      const de = i === 0 ? 1 : (todas[i - 1]?.ate ?? 0) + 1;
      const faixa = f.ate === null ? `${de}+` : `${de}–${f.ate}`;
      return `${faixa} ${f.descontoPct > 0 ? `−${f.descontoPct}%` : "preço cheio"}`;
    })
    .join(" · ");
  const atualPago = atual.maxUsuarios === null && !!atual.plano;

  const [plano, setPlano] = useState<string | null>(atualPago ? atual.plano : null);
  const [ciclo, setCiclo] = useState<"mensal" | "anual">("anual");
  const [usuarios, setUsuarios] = useState(
    Math.max(3, atual.usuariosPagantes, atual.usuariosContratados),
  );
  const [addonIa, setAddonIa] = useState(atual.ia);
  const [documento, setDocumento] = useState("");
  const [forma, setForma] = useState<"pix" | "cartao">("pix");
  const [pedirDocumento, setPedirDocumento] = useState(false);

  const escolhido = planos.data?.planos.find((p) => p.codigo === plano) ?? null;
  const pedido = useMemo(
    () => ({
      plano: plano ?? "",
      ciclo,
      usuarios,
      addonIa: addonIa && !escolhido?.iaIncluida,
      forma,
      documento: documento.replace(/\D/g, "") || null,
    }),
    [plano, ciclo, usuarios, addonIa, forma, documento, escolhido],
  );

  // Preço do servidor, com uma pequena espera enquanto a pessoa digita.
  const [pedidoEstavel, setPedidoEstavel] = useState(pedido);
  useEffect(() => {
    const t = setTimeout(() => setPedidoEstavel(pedido), 350);
    return () => clearTimeout(t);
  }, [pedido]);

  const sim = useQuery({
    queryKey: ["simular-troca", pedidoEstavel],
    queryFn: () => simularTrocaPlanoFn({ data: pedidoEstavel }),
    enabled: !!pedidoEstavel.plano,
    retry: false,
  });
  useEffect(() => {
    if (sim.error?.message.includes("CPF ou CNPJ")) setPedirDocumento(true);
  }, [sim.error]);

  const aplicar = useMutation({
    mutationFn: () => aplicarTrocaPlanoFn({ data: pedido }),
    onSuccess: (r) => {
      limparSessaoCache();
      toast.success(`Plano alterado para ${r.planoNome}`, {
        description: r.semGateway
          ? "Cobrança não configurada neste ambiente."
          : `A próxima cobrança, de ${reais(r.valorCicloCentavos)}, vence em ${dataBr(r.proximaCobranca)} e chega por e-mail.` +
            (r.proRataCentavos > 0
              ? ` Cobrança proporcional de ${reais(r.proRataCentavos)} enviada por e-mail.`
              : ""),
      });
      if (r.proRataLink) window.open(r.proRataLink, "_blank", "noopener");
      void qc.invalidateQueries();
    },
    onError: (e: Error) =>
      toast.error("Não foi possível mudar o plano", { description: e.message }),
  });

  if (atual.cortesia) {
    return (
      <p className="panel p-5 text-sm text-muted-foreground">
        Assinatura de cortesia: para mudar o plano, fale com a equipe BeagleOne.
      </p>
    );
  }
  if (atual.encerraEm) return null;

  const porModulo = new Map<string, NonNullable<typeof planos.data>["planos"]>();
  for (const p of planos.data?.planos ?? []) {
    porModulo.set(p.modulo, [...(porModulo.get(p.modulo) ?? []), p]);
  }
  const igualAtual =
    atualPago &&
    plano === atual.plano &&
    usuarios === atual.usuariosContratados &&
    (escolhido?.iaIncluida || addonIa === atual.ia);

  return (
    <section className="panel space-y-5 p-5">
      <div>
        <h2 className="text-sm font-semibold">
          {atualPago ? "Mudar de plano" : "Contratar um plano"}
        </h2>
        <p className="text-xs text-muted-foreground">
          Vale na hora. O novo valor entra nas próximas cobranças; não há cobrança proporcional do
          período em curso.
        </p>
      </div>

      {planos.isPending ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : (
        <div className="space-y-3">
          {[...porModulo.entries()].map(([modulo, lista]) => (
            <div key={modulo} className="space-y-1.5">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                {MODULO_LABEL[modulo] ?? modulo}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {lista.map((p) => (
                  <button
                    key={p.codigo}
                    type="button"
                    onClick={() => setPlano(p.codigo)}
                    className={cn(
                      "rounded-lg border p-3 text-left text-sm transition-colors",
                      plano === p.codigo
                        ? "border-primary bg-primary/10"
                        : "border-border hover:border-primary/40",
                    )}
                  >
                    <span className="flex items-center justify-between font-medium">
                      {p.nome}
                      {atual.plano === p.codigo ? (
                        <span className="text-[10px] font-normal text-muted-foreground">atual</span>
                      ) : null}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {reais(p.anualCentavos)} por usuário/mês no anual · {reais(p.mensalCentavos)}{" "}
                      no mensal
                      {p.iaIncluida ? " · IA incluída" : ""}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {faixasTexto ? (
            <p className="text-xs text-muted-foreground">
              Preço por faixa de usuários: {faixasTexto}.
            </p>
          ) : null}
        </div>
      )}

      {escolhido ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>Ciclo</Label>
            <div className="flex gap-1">
              {(["anual", "mensal"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCiclo(c)}
                  className={cn(
                    "flex-1 rounded-md border px-3 py-1.5 text-sm",
                    ciclo === c ? "border-primary bg-primary/10" : "border-border",
                  )}
                >
                  {c === "anual" ? "Anual" : "Mensal"}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="troca-usuarios">Usuários pagantes</Label>
            <Input
              id="troca-usuarios"
              type="number"
              min={sim.data?.minimoUsuarios ?? 3}
              max={9999}
              value={usuarios}
              onChange={(e) =>
                setUsuarios(Math.max(1, Math.min(9999, Number(e.target.value) || 0)))
              }
            />
            <p className="text-[11px] text-muted-foreground">
              Mínimo de 3 e não menos que os {atual.usuariosPagantes} pagantes de hoje.
            </p>
          </div>
          {!escolhido.iaIncluida ? (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Checkbox checked={addonIa} onCheckedChange={(v) => setAddonIa(v === true)} />
              Incluir o add-on de IA (assistente e instrutor de projetos)
            </label>
          ) : null}
          <div className="space-y-1 sm:col-span-2">
            <Label>Forma de pagamento</Label>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Forma de pagamento">
              {(
                [
                  ["pix", "Pix"],
                  ["cartao", "Cartão de crédito"],
                ] as const
              ).map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  role="radio"
                  aria-checked={forma === valor}
                  onClick={() => setForma(valor)}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-sm transition-colors",
                    forma === valor
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:bg-secondary/60",
                  )}
                >
                  {rotulo}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {forma === "cartao"
                ? "Você informa o cartão na primeira cobrança; as próximas são debitadas automaticamente."
                : "A cada ciclo chega por e-mail a cobrança Pix, com QR Code e copia e cola."}
            </p>
          </div>
          {pedirDocumento ? (
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="troca-doc">CPF ou CNPJ para a cobrança</Label>
              <Input
                id="troca-doc"
                inputMode="numeric"
                value={documento}
                onChange={(e) => setDocumento(e.target.value.replace(/[^\d./-]/g, "").slice(0, 18))}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {escolhido ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4">
          {sim.isFetching && !sim.data ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : sim.error ? (
            <p className="text-sm text-destructive">{sim.error.message}</p>
          ) : sim.data ? (
            <div>
              <p className="font-mono text-xl font-semibold">
                {reais(sim.data.valorCicloCentavos)}
                <span className="text-sm font-normal text-muted-foreground">
                  {" "}
                  por {sim.data.ciclo === "anual" ? "ano" : "mês"}
                </span>
              </p>
              <p className="text-xs text-muted-foreground">
                {sim.data.planoNome} · {usuarios} usuários
                {sim.data.descontoPct ? ` · cupom de ${sim.data.descontoPct}% aplicado` : ""} ·
                próxima cobrança em {dataBr(sim.data.proximaCobranca)}
              </p>
              {sim.data.proRataCentavos > 0 ? (
                <p className="mt-1 text-xs text-warning">
                  Agora: {reais(sim.data.proRataCentavos)} proporcional aos {sim.data.diasRestantes}{" "}
                  dia(s) que faltam do período já pago.
                </p>
              ) : null}
            </div>
          ) : null}
          <Button
            disabled={!sim.data || !!sim.error || aplicar.isPending || igualAtual || sim.isFetching}
            onClick={() => aplicar.mutate()}
          >
            {aplicar.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <CheckCircle2 className="size-4" />
            )}
            {atualPago ? "Confirmar mudança" : "Contratar"}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
