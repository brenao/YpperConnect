import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AppShell } from "@/views/app-shell";
import { CrmVendas } from "@/views/crm-vendas";
import { ABAS_CRM, NOME_ABA, type AbaCrm } from "@/models/crm";

export const Route = createFileRoute("/plataforma/vendas")({
  head: () => ({ meta: [{ title: "Vendas · BeagleOne" }] }),
  validateSearch: (s: Record<string, unknown>): { aba?: AbaCrm } =>
    ABAS_CRM.includes(s["aba"] as AbaCrm) ? { aba: s["aba"] as AbaCrm } : {},
  component: Vendas,
});

function Vendas() {
  const { aba = "visao" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <AppShell
      trilha="Plataforma"
      title={aba === "visao" ? "Vendas" : `Vendas · ${NOME_ABA[aba]}`}
      subtitle="Funil de vendas da plataforma e desempenho de cada afiliado"
    >
      <CrmVendas
        modo="plataforma"
        aba={aba}
        onAba={(a) => void navigate({ search: a === "visao" ? {} : { aba: a } })}
      />
    </AppShell>
  );
}
