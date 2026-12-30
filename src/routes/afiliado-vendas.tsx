import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { CrmVendas } from "@/views/crm-vendas";
import { ABAS_CRM, type AbaCrm } from "@/models/crm";

/**
 * Funil de vendas do afiliado: o mesmo CRM da plataforma, só com os
 * registros dele (o banco filtra). Fora do AppShell, como o portal: o
 * afiliado não pertence a empresa nenhuma.
 */
export const Route = createFileRoute("/afiliado-vendas")({
  head: () => ({ meta: [{ title: "Meu funil de vendas · BeagleOne" }] }),
  validateSearch: (s: Record<string, unknown>): { aba?: AbaCrm } =>
    ABAS_CRM.includes(s["aba"] as AbaCrm) ? { aba: s["aba"] as AbaCrm } : {},
  component: VendasAfiliado,
});

function VendasAfiliado() {
  const { aba = "visao" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Meu funil de vendas</h1>
          <p className="text-sm text-muted-foreground">
            Leads, clientes, oportunidades, pedidos e pós-venda das empresas que você atende.
          </p>
        </div>
        <Link
          to="/afiliado"
          className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Portal do afiliado
        </Link>
      </div>
      <CrmVendas
        modo="afiliado"
        aba={aba}
        onAba={(a) => void navigate({ search: a === "visao" ? {} : { aba: a } })}
      />
    </div>
  );
}
