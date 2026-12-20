import { createFileRoute } from "@tanstack/react-router";

/**
 * Verificação de saúde para monitor externo (UptimeRobot, Better Stack).
 * Confere se o servidor responde e se o banco atende uma consulta simples.
 * Sem dados de cliente; 200 = ok, 503 = banco fora.
 */
async function verificar(): Promise<Response> {
  const inicio = Date.now();
  try {
    const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
    const { error } = await getSupabaseAdmin()
      .from("planos")
      .select("codigo", { head: true, count: "exact" })
      .limit(1);
    if (error) throw new Error(error.message);
    return Response.json(
      { status: "ok", banco: "ok", ms: Date.now() - inicio },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return Response.json(
      { status: "falha", banco: "fora", ms: Date.now() - inicio },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}

export const Route = createFileRoute("/api/saude")({
  server: { handlers: { GET: () => verificar(), HEAD: () => verificar() } },
});
