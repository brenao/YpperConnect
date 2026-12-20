import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { RelatorioAtendimento } from "@/models/relatorios";

export const relatorioAtendimentoFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ dias: z.number().int().min(7).max(730) }).parse(d))
  .handler(async ({ data }): Promise<RelatorioAtendimento> => {
    const { getUsuarioAtual } = await import("@/services/current-user.server");
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    const ctx = await getUsuarioAtual();
    const { data: r, error } = await getSupabaseServerClient().rpc("relatorio_atendimento", {
      p_tenant: ctx.tenantId,
      p_dias: data.dias,
    });
    if (error) {
      if (error.code === "42501") throw new Error("Você não tem acesso aos relatórios.");
      throw new Error(error.message);
    }
    return r as RelatorioAtendimento;
  });

export interface HorasUteis {
  mttrHorasUteis: number | null;
  mttaHorasUteis: number | null;
  porPrioridade: Record<string, { mttrHorasUteis: number | null; mttaHorasUteis: number | null }>;
}

/** Os mesmos tempos em horas úteis (expediente e feriados da empresa). */
export const relatorioHorasUteisFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ dias: z.number().int().min(7).max(730) }).parse(d))
  .handler(async ({ data }): Promise<HorasUteis> => {
    const { getUsuarioAtual } = await import("@/services/current-user.server");
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    const ctx = await getUsuarioAtual();
    const { data: r, error } = await getSupabaseServerClient().rpc("relatorio_horas_uteis", {
      p_tenant: ctx.tenantId,
      p_dias: data.dias,
    });
    if (error) throw new Error(error.message);
    const o = (r ?? {}) as Record<string, unknown>;
    const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    const por = (o["porPrioridade"] ?? {}) as Record<string, Record<string, unknown>>;
    return {
      mttrHorasUteis: n(o["mttrHorasUteis"]),
      mttaHorasUteis: n(o["mttaHorasUteis"]),
      porPrioridade: Object.fromEntries(
        Object.entries(por).map(([k, v]) => [
          k,
          { mttrHorasUteis: n(v["mttrHorasUteis"]), mttaHorasUteis: n(v["mttaHorasUteis"]) },
        ]),
      ),
    };
  });
