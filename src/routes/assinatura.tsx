import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, Loader2, Sparkles } from "lucide-react";
import { AppShell } from "@/views/app-shell";
import { Badge } from "@/components/ui/badge";
import { sessaoFn } from "@/services/sessao.functions";
import { nomeRecursoPro, PRO_INCLUI, type SituacaoPlano } from "@/models/plano";
import { TrocaPlano } from "@/views/troca-plano";
import { CancelarAssinatura } from "@/views/cancelar-assinatura";
import { minhaSituacaoIaFn } from "@/services/comercial.functions";

/** Uso de IA no mês: X de Y, com a data de renovação. */
function UsoIa() {
  const q = useQuery({ queryKey: ["minha-situacao-ia"], queryFn: () => minhaSituacaoIaFn() });
  if (!q.data) return null;
  const { usadas, cota, renovaEm } = q.data;
  return (
    <p className={`mt-1 text-xs ${usadas >= cota ? "text-destructive" : "text-muted-foreground"}`}>
      IA: {usadas} de {cota} usos neste mês · renova em {renovaEm.split("-").reverse().join("/")}
    </p>
  );
}

export const Route = createFileRoute("/assinatura")({
  head: () => ({ meta: [{ title: "Assinatura · BeagleOne" }] }),
  validateSearch: (s: Record<string, unknown>): { recurso?: string } =>
    typeof s["recurso"] === "string" ? { recurso: s["recurso"] } : {},
  component: Assinatura,
});

const NOME_PLANO: Record<string, string> = {
  itsm_gratis: "ITSM Grátis",
  itsm_essencial: "ITSM Essencial",
  itsm_pro: "ITSM Pro",
  projetos_essencial: "Projetos Essencial",
  projetos_pro: "Projetos Pro",
  suite_essencial: "Suíte Essencial",
  suite_pro: "Suíte Pro",
};

const STATUS: Record<string, string> = {
  teste: "Teste grátis",
  ativa: "Ativa",
  inadimplente: "Pagamento pendente",
  somente_leitura: "Somente leitura",
  suspensa: "Suspensa",
  cancelada: "Cancelada",
  sem_assinatura: "Sem assinatura",
};

const dataBr = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR");

function mensagem(p: SituacaoPlano): string {
  if (p.encerraEm && p.acesso !== "bloqueado") {
    return `Cancelamento agendado: o acesso continua até ${dataBr(p.encerraEm)}, sem novas cobranças.`;
  }
  if (p.status === "teste" && p.acesso === "bloqueado") {
    return "O período de teste terminou. Contrate um plano para continuar usando o BeagleOne.";
  }
  if (p.acesso === "bloqueado") {
    return "O acesso está suspenso. Regularize a assinatura para voltar a usar o sistema. Nenhum dado foi perdido.";
  }
  if (p.acesso === "somente_leitura") {
    return "Há um pagamento em atraso: o sistema está em modo somente leitura até a regularização.";
  }
  if (p.acesso === "total_com_aviso") {
    return "Há um pagamento pendente. Regularize para evitar o modo somente leitura.";
  }
  if (p.maxUsuarios !== null) {
    return `Plano grátis (descontinuado para novas contas): até ${p.maxUsuarios} analistas. Para mais analistas, IA ou Projetos, mude de plano.`;
  }
  return "Sua assinatura está em dia.";
}

function Assinatura() {
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const p = sessao.data?.plano;
  const { recurso } = Route.useSearch();
  const nomeRecurso = recurso ? nomeRecursoPro(recurso) : null;

  return (
    <AppShell title="Assinatura" subtitle="Plano, módulos e usuários contratados">
      {!p ? (
        <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando...
        </p>
      ) : (
        <div className="max-w-2xl space-y-4">
          {p.nivel !== "pro" && (nomeRecurso || p.nivel === "essencial") ? (
            <section className="panel border-primary/40 p-5">
              <p className="flex items-center gap-2 font-semibold">
                <Sparkles className="size-4 text-primary" />
                {nomeRecurso
                  ? `${nomeRecurso} faz parte do plano Pro`
                  : "O que o plano Pro acrescenta"}
              </p>
              <div className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
                {(["itsm", "projetos"] as const)
                  .filter((m) => p.modulos.length === 0 || p.modulos.includes(m))
                  .map((m) => (
                    <div key={m}>
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">
                        {m === "itsm" ? "ITSM Pro" : "Projetos Pro"}
                      </p>
                      <ul className="mt-1.5 space-y-1">
                        {PRO_INCLUI[m].map((x) => (
                          <li key={x}>· {x}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                {sessao.data?.admin
                  ? "Para liberar, escolha um plano Pro em “Mudar de plano”, abaixo."
                  : "Peça ao administrador da empresa para mudar para um plano Pro."}
              </p>
            </section>
          ) : null}
          <section className="panel p-5">
            <div className="flex items-center gap-3">
              <CreditCard className="size-5 text-primary" />
              <div className="flex-1">
                <p className="text-lg font-semibold">
                  {p.plano ? (NOME_PLANO[p.plano] ?? p.plano) : "Nenhum plano"}
                  {p.cortesia ? (
                    <Badge variant="outline" className="ml-2 text-[10px]">
                      cortesia
                    </Badge>
                  ) : null}
                </p>
                <p className="text-sm text-muted-foreground">{STATUS[p.status] ?? p.status}</p>
              </div>
            </div>
            <p className="mt-4 text-sm">{mensagem(p)}</p>
          </section>

          <section className="panel grid gap-4 p-5 sm:grid-cols-3">
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Módulos</p>
              <p className="mt-1 text-sm">
                {[
                  p.modulos.includes("itsm") ? "ITSM" : null,
                  p.modulos.includes("projetos") ? "Projetos" : null,
                  p.ia ? "IA" : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "—"}
              </p>
              {p.ia ? <UsoIa /> : null}
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Usuários pagantes
              </p>
              <p className="mt-1 text-sm">
                {p.usuariosPagantes} de{" "}
                {p.cortesia ? "ilimitados" : (p.maxUsuarios ?? p.usuariosContratados)}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                {p.status === "teste" ? "Teste até" : "Renovação"}
              </p>
              <p className="mt-1 text-sm">
                {(p.status === "teste" ? p.testeAte : p.periodoFim)
                  ? new Date(
                      `${(p.status === "teste" ? p.testeAte : p.periodoFim)!}T00:00:00`,
                    ).toLocaleDateString("pt-BR")
                  : "—"}
              </p>
            </div>
          </section>

          {sessao.data?.admin ? (
            <>
              <TrocaPlano atual={p} />
              <CancelarAssinatura plano={p} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Só o administrador da empresa muda o plano.
            </p>
          )}

          <p className="text-xs text-muted-foreground">
            Usuário pagante é quem atende chamados (tem equipe), gerencia projetos ou é
            administrador. Quem só abre chamados não conta.
          </p>
        </div>
      )}
    </AppShell>
  );
}
