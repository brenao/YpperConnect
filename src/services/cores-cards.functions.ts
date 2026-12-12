import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { CORES_PADRAO, COR_VALIDA, type CoresCards } from "@/models/cores-cards";

export const coresCardsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<CoresCards & { personalizadas: boolean }> => {
    const { getUsuarioAtual } = await import("@/services/current-user.server");
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    const ctx = await getUsuarioAtual();
    const { data } = await getSupabaseServerClient().rpc("cores_cards", { p_tenant: ctx.tenantId });
    const c = data as CoresCards | null;
    return c ? { ...c, personalizadas: true } : { ...CORES_PADRAO, personalizadas: false };
  },
);

const Cor = z.string().regex(COR_VALIDA, "Cor inválida");

export const definirCoresCardsFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ cores: z.object({ padrao: Cor, atraso: Cor, concluido: Cor }).nullable() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { getUsuarioAtual } = await import("@/services/current-user.server");
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    const ctx = await getUsuarioAtual();
    const { error } = await getSupabaseServerClient().rpc("definir_cores_cards", {
      p_tenant: ctx.tenantId,
      p_cores: data.cores,
    });
    if (error) throw new Error(error.code === "42501" ? "Só administradores." : error.message);
    return { ok: true };
  });
