import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export interface ConfiguracaoProjetos {
  /** Acompanhamento semanal de status (card, alertas, lembretes). */
  acompanhamento: boolean;
}

export const configuracaoProjetosFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<ConfiguracaoProjetos> => {
    const { getUsuarioAtual } = await import("@/services/current-user.server");
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    const ctx = await getUsuarioAtual();
    const { data } = await getSupabaseServerClient().rpc("configuracao_projetos", {
      p_tenant: ctx.tenantId,
    });
    const c = (data ?? null) as { acompanhamento?: boolean } | null;
    return { acompanhamento: c?.acompanhamento !== false };
  },
);

export const definirAcompanhamentoProjetosFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ ativo: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const { getUsuarioAtual } = await import("@/services/current-user.server");
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    const ctx = await getUsuarioAtual();
    const { error } = await getSupabaseServerClient().rpc("definir_acompanhamento_projetos", {
      p_tenant: ctx.tenantId,
      p_ativo: data.ativo,
    });
    if (error) throw new Error(error.code === "42501" ? "Só administradores." : error.message);
    return { ok: true };
  });
