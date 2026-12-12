import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Wrench, AlertTriangle, XCircle } from "lucide-react";
import logo from "@/assets/beagleone-logo.webp";
import { COMPONENTE_LABEL, SITUACAO_LABEL, type SituacaoComponente } from "@/models/status";
import { statusPublicoFn } from "@/services/status.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/status")({
  head: () => ({
    meta: [
      { title: "Status · BeagleOne" },
      {
        name: "description",
        content: "Situação atual do BeagleOne e histórico de incidentes dos últimos 90 dias.",
      },
    ],
  }),
  component: Status,
});

const COR: Record<SituacaoComponente, string> = {
  operacional: "text-success",
  manutencao: "text-primary",
  degradado: "text-warning",
  indisponivel: "text-destructive",
};

function Icone({ s, className }: { s: SituacaoComponente; className?: string }) {
  const c = cn("size-4", COR[s], className);
  if (s === "operacional") return <CheckCircle2 className={c} />;
  if (s === "manutencao") return <Wrench className={c} />;
  if (s === "degradado") return <AlertTriangle className={c} />;
  return <XCircle className={c} />;
}

function fmt(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function Status() {
  const q = useQuery({
    queryKey: ["status-publico"],
    queryFn: () => statusPublicoFn(),
    refetchInterval: 60_000,
  });
  const d = q.data;

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <img src={logo} alt="BeagleOne" width={384} height={384} className="h-14 w-auto" />
          <a
            href="https://beagleone.com.br"
            className="text-xs text-muted-foreground hover:underline"
          >
            beagleone.com.br
          </a>
        </div>

        {q.isPending ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Verificando...
          </p>
        ) : !d ? (
          <div className="panel p-5 text-sm text-destructive">
            Não foi possível verificar agora.
          </div>
        ) : (
          <>
            <section
              className={cn(
                "panel flex items-center gap-3 p-5",
                d.geral === "operacional" ? "border-success/30" : "border-warning/40",
              )}
            >
              <Icone s={d.geral} className="size-6" />
              <div>
                <h1 className="text-lg font-semibold">
                  {d.geral === "operacional"
                    ? "Todos os sistemas funcionando"
                    : d.geral === "manutencao"
                      ? "Manutenção em andamento"
                      : d.geral === "degradado"
                        ? "Instabilidade em parte do sistema"
                        : "Parte do sistema fora do ar"}
                </h1>
                <p className="text-xs text-muted-foreground">
                  Verificado em {fmt(d.verificadoEm)} · atualiza a cada minuto
                </p>
              </div>
            </section>

            <section className="panel divide-y divide-border">
              {d.componentes.map((c) => (
                <div key={c.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <span>{COMPONENTE_LABEL[c.id]}</span>
                  <span className={cn("flex items-center gap-1.5 text-xs", COR[c.situacao])}>
                    <Icone s={c.situacao} /> {SITUACAO_LABEL[c.situacao]}
                  </span>
                </div>
              ))}
            </section>

            <section className="space-y-3">
              <h2 className="text-sm font-semibold">Incidentes dos últimos 90 dias</h2>
              {d.incidentes.length === 0 ? (
                <p className="panel p-4 text-sm text-muted-foreground">
                  Nenhum incidente registrado.
                </p>
              ) : (
                d.incidentes.map((i) => (
                  <article key={i.id} className="panel space-y-1 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-medium">{i.titulo}</h3>
                      <span
                        className={cn(
                          "shrink-0 text-xs",
                          i.fim ? "text-muted-foreground" : COR[i.severidade],
                        )}
                      >
                        {i.fim ? "Resolvido" : SITUACAO_LABEL[i.severidade]}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {fmt(i.inicio)}
                      {i.fim ? ` até ${fmt(i.fim)}` : " · em andamento"}
                      {i.componentes.length
                        ? ` · ${i.componentes.map((c) => COMPONENTE_LABEL[c].split(" (")[0]).join(", ")}`
                        : ""}
                    </p>
                    {i.descricao ? (
                      <p className="whitespace-pre-line text-sm text-muted-foreground">
                        {i.descricao}
                      </p>
                    ) : null}
                  </article>
                ))
              )}
            </section>
          </>
        )}
        <p className="text-center text-[11px] text-muted-foreground">
          Problema que não aparece aqui? Escreva para suporte@beagleone.com.br ·{" "}
          <a href="/politica-seguranca" className="hover:underline">
            Segurança
          </a>
        </p>
      </div>
    </div>
  );
}
