import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { resumoExecutivoFn } from "@/services/ai-projetos.functions";
import { metricasIaFn } from "@/services/comercial.functions";
import { TextoAssistente } from "@/views/texto-assistente";

const ROTULO_RECURSO: Record<string, string> = {
  assistente: "Assistente",
  instrutor: "Instrutor de projetos",
  triagem: "Triagem de chamados",
  catalogo: "Catálogo",
  conhecimento: "Base de conhecimento",
  atendimento: "Sugestão de solução",
  problemas: "Análise de recorrência",
  projetos: "Geração de cronograma",
  diretoria: "Resumo executivo",
  outro: "Outros",
};

/** Resumo executivo escrito pela IA a partir dos números da tela. */
export function ResumoExecutivoIa() {
  const gerar = useMutation({
    mutationFn: () => resumoExecutivoFn(),
    onError: (e: Error) => toast.error("Não foi possível gerar", { description: e.message }),
  });
  return (
    <div className="panel space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="size-4 text-primary" /> Resumo executivo
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            A IA lê os indicadores dos últimos 30 dias e o portfólio em andamento e aponta o que
            merece atenção.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={gerar.isPending}
          onClick={() => gerar.mutate()}
        >
          {gerar.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null}
          {gerar.data ? "Gerar de novo" : "Gerar resumo"}
        </Button>
      </div>
      {gerar.data ? (
        <div className="rounded-lg border border-border bg-surface p-4 text-sm">
          <TextoAssistente texto={gerar.data} />
        </div>
      ) : null}
    </div>
  );
}

/** Uso da IA e chamados evitados (administradores da empresa). */
export function MetricasIaEmpresa() {
  const q = useQuery({
    queryKey: ["metricas-ia"],
    queryFn: () => metricasIaFn({ data: {} }),
    retry: false,
  });
  if (!q.data) return null;
  const m = q.data;
  const recursos = Object.entries(m.porRecurso).sort((a, b) => b[1] - a[1]);
  const taxa =
    m.evitados30d + m.abertos30d > 0
      ? Math.round((m.evitados30d / (m.evitados30d + m.abertos30d)) * 100)
      : 0;
  return (
    <div className="panel p-5">
      <h3 className="text-sm font-semibold">IA na operação</h3>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Usos de IA no mês corrente e chamados evitados pela base de conhecimento nos últimos 30
        dias.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-border p-3">
          <p className="text-xs text-muted-foreground">Usos de IA no mês</p>
          <p className="mt-1 text-2xl font-semibold">{m.usos}</p>
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="text-xs text-muted-foreground">Chamados evitados (30 dias)</p>
          <p className="mt-1 text-2xl font-semibold">{m.evitados30d}</p>
          <p className="text-xs text-muted-foreground">{m.abertos30d} abertos no período</p>
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="text-xs text-muted-foreground">Taxa de deflexão</p>
          <p className="mt-1 text-2xl font-semibold">{taxa}%</p>
          <p className="text-xs text-muted-foreground">evitados ÷ (evitados + abertos)</p>
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="text-xs text-muted-foreground">Problemas por sugestão (30 dias)</p>
          <p className="mt-1 text-2xl font-semibold">{m.problemasSugeridos30d}</p>
          <p className="text-xs text-muted-foreground">recorrência detectada e IA</p>
        </div>
      </div>
      {recursos.length ? (
        <ul className="mt-4 space-y-1 text-sm">
          {recursos.map(([r, n]) => (
            <li key={r} className="flex justify-between gap-3 border-b border-border/60 py-1">
              <span>{ROTULO_RECURSO[r] ?? r}</span>
              <span className="font-mono text-muted-foreground">{n}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
