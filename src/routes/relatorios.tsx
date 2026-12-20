import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { AppShell } from "@/views/app-shell";
import { Button } from "@/components/ui/button";
import { PriorityBadge } from "@/views/badges";
import {
  PERIODOS_RELATORIO,
  fmtHoras,
  fmtPct,
  paraCsv,
  type LinhaRelatorio,
} from "@/models/relatorios";
import type { Priority } from "@/models/itsm-types";
import { relatorioAtendimentoFn, relatorioHorasUteisFn } from "@/services/relatorios.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/relatorios")({
  head: () => ({
    meta: [
      { title: "Relatórios · BeagleOne" },
      {
        name: "description",
        content:
          "Indicadores ITIL do atendimento: tempo médio de resolução, SLA, resolução no primeiro contato, reaberturas, backlog por idade e satisfação, por equipe e analista.",
      },
    ],
  }),
  component: Relatorios,
});

function baixar(nome: string, texto: string) {
  const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}

/** Cor da porcentagem: meta de 90% (SLA, FCR) e 80% (satisfação). */
function corPct(v: number | null, meta = 90): string {
  if (v === null || v === undefined) return "text-muted-foreground";
  if (v >= meta) return "text-success";
  if (v >= meta - 15) return "text-warning";
  return "text-destructive";
}

function Relatorios() {
  const [dias, setDias] = useState<number>(90);
  const q = useQuery({
    queryKey: ["relatorio-atendimento", dias],
    queryFn: () => relatorioAtendimentoFn({ data: { dias } }),
  });
  const uteis = useQuery({
    queryKey: ["relatorio-horas-uteis", dias],
    queryFn: () => relatorioHorasUteisFn({ data: { dias } }),
  });
  const u = uteis.data;
  const d = q.data;
  const r = d?.resumo;
  const maiorIdade = Math.max(1, ...(d?.idade ?? []).map((i) => i.total));

  return (
    <AppShell
      title="Relatórios"
      subtitle="Indicadores ITIL do atendimento: tempo, prazo, qualidade e satisfação"
      actions={
        <div className="flex gap-1">
          {PERIODOS_RELATORIO.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setDias(p)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                dias === p
                  ? "border-primary/40 bg-primary/15 text-primary"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {p === 365 ? "12 meses" : `${p} dias`}
            </button>
          ))}
        </div>
      }
    >
      {q.isPending ? (
        <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Calculando...
        </p>
      ) : q.isError || !d || !r ? (
        <div className="panel p-5 text-sm text-destructive">
          {q.error?.message ?? "Não foi possível carregar."}
        </div>
      ) : (
        <div className="space-y-6">
          <p className="text-xs text-muted-foreground">
            Chamados resolvidos nos últimos {d.dias} dias (problemas ficam de fora). Backlog e
            idade: o que está aberto agora. Tempos em horas corridas; entre parênteses, em horas
            úteis (expediente e feriados da empresa).
          </p>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              rotulo="Resolvidos"
              valor={String(r.resolvidos)}
              detalhe={`${r.criados} abertos no período`}
            />
            <Kpi
              rotulo="Tempo médio de resolução (MTTR)"
              valor={fmtHoras(r.mttrHoras)}
              detalhe={
                `Primeira resposta em ${fmtHoras(r.mttaHoras)} (MTTA)` +
                (u ? ` · úteis: ${fmtHoras(u.mttrHorasUteis)} e ${fmtHoras(u.mttaHorasUteis)}` : "")
              }
            />
            <Kpi
              rotulo="Dentro do SLA"
              valor={fmtPct(r.slaPct)}
              cor={corPct(r.slaPct)}
              detalhe="Resolvidos até o prazo"
            />
            <Kpi
              rotulo="Resolução no primeiro contato"
              valor={fmtPct(r.fcrPct)}
              cor={corPct(r.fcrPct, 70)}
              detalhe="Sem reabertura, troca de equipe ou repasse"
            />
            <Kpi
              rotulo="Reabertos"
              valor={fmtPct(r.reabertosPct)}
              cor={
                r.reabertosPct === null
                  ? undefined
                  : r.reabertosPct <= 5
                    ? "text-success"
                    : r.reabertosPct <= 10
                      ? "text-warning"
                      : "text-destructive"
              }
              detalhe="Solução que não resolveu"
            />
            <Kpi
              rotulo="Satisfação"
              valor={fmtPct(r.csatPct)}
              cor={corPct(r.csatPct, 80)}
              detalhe={`${r.avaliacoes} avaliação(ões), notas 4 e 5`}
            />
            <Kpi
              rotulo="Backlog aberto"
              valor={String(r.abertos)}
              cor={r.vencidos ? "text-destructive" : undefined}
              detalhe={`${r.vencidos} fora do prazo`}
            />
            <div className="panel px-4 py-3">
              <p className="text-xs text-muted-foreground">Idade do backlog</p>
              <div className="mt-2 space-y-1">
                {d.idade.map((i) => (
                  <div key={i.faixa} className="flex items-center gap-2 text-[11px]">
                    <span className="w-24 text-muted-foreground">{i.faixa}</span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${(i.total / maiorIdade) * 100}%` }}
                      />
                    </div>
                    <span className="w-5 text-right font-mono">{i.total}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="panel overflow-hidden">
            <Cabecalho
              titulo="Por prioridade"
              onCsv={() =>
                baixar(
                  `prioridade-${d.dias}d.csv`,
                  paraCsv(
                    ["Prioridade", "Resolvidos", "Abertos", "MTTR (h)", "MTTR úteis (h)", "SLA %"],
                    d.porPrioridade.map((p) => [
                      p.prioridade,
                      p.resolvidos,
                      p.abertos,
                      p.mttrHoras,
                      u?.porPrioridade[p.prioridade]?.mttrHorasUteis ?? null,
                      p.slaPct,
                    ]),
                  ),
                )
              }
            />
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Prioridade</th>
                  <th className="px-4 py-2 text-right font-medium">Resolvidos</th>
                  <th className="px-4 py-2 text-right font-medium">Abertos</th>
                  <th className="px-4 py-2 text-right font-medium">MTTR</th>
                  <th className="px-4 py-2 text-right font-medium">MTTR úteis</th>
                  <th className="px-4 py-2 text-right font-medium">SLA</th>
                </tr>
              </thead>
              <tbody>
                {d.porPrioridade.map((p) => (
                  <tr key={p.prioridade} className="border-b border-border/60">
                    <td className="px-4 py-2">
                      <PriorityBadge value={p.prioridade as Priority} full />
                    </td>
                    <td className="px-4 py-2 text-right font-mono">{p.resolvidos}</td>
                    <td className="px-4 py-2 text-right font-mono">{p.abertos}</td>
                    <td className="px-4 py-2 text-right font-mono">{fmtHoras(p.mttrHoras)}</td>
                    <td className="px-4 py-2 text-right font-mono text-muted-foreground">
                      {fmtHoras(u?.porPrioridade[p.prioridade]?.mttrHorasUteis ?? null)}
                    </td>
                    <td className={cn("px-4 py-2 text-right font-mono", corPct(p.slaPct))}>
                      {fmtPct(p.slaPct)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <TabelaGrupo
            titulo="Por equipe"
            coluna="Equipe"
            linhas={d.porEquipe}
            dias={d.dias}
            arquivo="equipes"
          />
          <TabelaGrupo
            titulo="Por analista"
            coluna="Analista"
            linhas={d.porAnalista}
            dias={d.dias}
            arquivo="analistas"
          />
        </div>
      )}
    </AppShell>
  );
}

function Kpi({
  rotulo,
  valor,
  detalhe,
  cor,
}: {
  rotulo: string;
  valor: string;
  detalhe?: string;
  cor?: string | undefined;
}) {
  return (
    <div className="panel px-4 py-3">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className={cn("mt-1 font-mono text-2xl font-semibold", cor)}>{valor}</p>
      {detalhe ? <p className="text-[11px] text-muted-foreground">{detalhe}</p> : null}
    </div>
  );
}

function Cabecalho({ titulo, onCsv }: { titulo: string; onCsv: () => void }) {
  return (
    <div className="flex items-center justify-between border-b border-border px-4 py-3">
      <h2 className="text-sm font-semibold">{titulo}</h2>
      <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs" onClick={onCsv}>
        <Download className="size-3.5" /> CSV
      </Button>
    </div>
  );
}

function TabelaGrupo({
  titulo,
  coluna,
  linhas,
  dias,
  arquivo,
}: {
  titulo: string;
  coluna: string;
  linhas: LinhaRelatorio[];
  dias: number;
  arquivo: string;
}) {
  return (
    <section className="panel overflow-hidden">
      <Cabecalho
        titulo={titulo}
        onCsv={() =>
          baixar(
            `${arquivo}-${dias}d.csv`,
            paraCsv(
              [
                coluna,
                "Resolvidos",
                "MTTR (h)",
                "SLA %",
                "Primeiro contato %",
                "Avaliações",
                "Satisfação %",
              ],
              linhas.map((l) => [
                l.nome,
                l.resolvidos,
                l.mttrHoras,
                l.slaPct,
                l.fcrPct,
                l.avaliacoes,
                l.csatPct,
              ]),
            ),
          )
        }
      />
      {linhas.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">
          Nenhum chamado resolvido no período.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 font-medium">{coluna}</th>
                <th className="px-4 py-2 text-right font-medium">Resolvidos</th>
                <th className="px-4 py-2 text-right font-medium">MTTR</th>
                <th className="px-4 py-2 text-right font-medium">SLA</th>
                <th className="px-4 py-2 text-right font-medium">1º contato</th>
                <th className="px-4 py-2 text-right font-medium">Satisfação</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.nome} className="border-b border-border/60">
                  <td className="px-4 py-2">{l.nome}</td>
                  <td className="px-4 py-2 text-right font-mono">{l.resolvidos}</td>
                  <td className="px-4 py-2 text-right font-mono">{fmtHoras(l.mttrHoras)}</td>
                  <td className={cn("px-4 py-2 text-right font-mono", corPct(l.slaPct))}>
                    {fmtPct(l.slaPct)}
                  </td>
                  <td className={cn("px-4 py-2 text-right font-mono", corPct(l.fcrPct, 70))}>
                    {fmtPct(l.fcrPct)}
                  </td>
                  <td className={cn("px-4 py-2 text-right font-mono", corPct(l.csatPct, 80))}>
                    {l.avaliacoes ? `${fmtPct(l.csatPct)} (${l.avaliacoes})` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
