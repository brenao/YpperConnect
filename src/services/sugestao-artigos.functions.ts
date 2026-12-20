import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Artigos que podem resolver o problema que a pessoa está descrevendo (sem IA). */
export const sugerirArtigosFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ texto: z.string().max(2400) }).parse(d))
  .handler(async ({ data }) => {
    const { getUsuarioAtual } = await import("@/services/current-user.server");
    await getUsuarioAtual();
    const { sugerirArtigos } = await import("@/services/sugestao-artigos.server");
    return sugerirArtigos(data.texto);
  });

/** "Resolveu meu problema": registra o chamado evitado. */
export const registrarDeflexaoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        artigoId: z.string().uuid().nullable(),
        origem: z.enum(["novo_chamado", "assistente"]),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { getUsuarioAtual } = await import("@/services/current-user.server");
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    const ctx = await getUsuarioAtual();
    const { error } = await getSupabaseServerClient().rpc("registrar_deflexao", {
      p_tenant: ctx.tenantId,
      p_artigo: data.artigoId,
      p_origem: data.origem,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
