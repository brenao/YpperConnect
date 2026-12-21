import { createFileRoute } from "@tanstack/react-router";

/**
 * Faixas de desconto por quantidade de usuários (Plataforma › Comercial),
 * públicas para o site institucional mostrar sempre o valor em vigor.
 * Só ordem, limite e desconto: nada de dado de cliente.
 */
async function faixas(): Promise<Response> {
  try {
    const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
    const { data, error } = await getSupabaseAdmin()
      .from("faixas_preco")
      .select("ordem, ate, desconto_pct")
      .order("ordem");
    if (error) throw new Error(error.message);
    return Response.json(
      {
        faixas: (data ?? []).map((f) => ({
          ate: (f.ate as number | null) ?? null,
          desconto: Number(f.desconto_pct),
        })),
      },
      { headers: { "cache-control": "public, max-age=300" } },
    );
  } catch {
    return Response.json({ faixas: [] }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

export const Route = createFileRoute("/api/faixas")({
  server: { handlers: { GET: () => faixas() } },
});
