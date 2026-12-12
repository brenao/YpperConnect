import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Server functions da gestão de problemas. Os repositórios são
 * importados dentro do handler para não irem ao bundle do navegador.
 */

async function ctx() {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  return getUsuarioAtual();
}

const id = z.string().uuid();
const texto = z
  .string()
  .max(20000)
  .nullable()
  .transform((s) => (s && s.trim() ? s.trim() : null));

export const listarProblemasFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarProblemas, podeTratarProblema } = await import("@/repositories/problemas.repo");
  const c = await ctx();
  return { problemas: await listarProblemas(c), podeTratar: podeTratarProblema(c) };
});

export const resumoProblemaFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data }) => {
    const { resumoProblema } = await import("@/repositories/problemas.repo");
    return resumoProblema(await ctx(), data.id);
  });

export const salvarAnaliseProblemaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        id,
        causaRaiz: texto,
        solucaoContorno: texto,
        solucaoDefinitiva: texto,
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { salvarAnalise } = await import("@/repositories/problemas.repo");
    const { id: problemaId, ...analise } = data;
    await salvarAnalise(await ctx(), problemaId, analise);
    return { ok: true };
  });

export const registrarErroConhecidoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id, publicar: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const { registrarErroConhecido } = await import("@/repositories/problemas.repo");
    const artigoId = await registrarErroConhecido(await ctx(), data.id, data.publicar);
    return { artigoId };
  });

/**
 * Resolve o problema e, se pedido, os incidentes ligados em aberto.
 * Cada solicitante recebe o aviso de resolução de sempre (com o pedido
 * de confirmação); o problema avisa o atendimento.
 */
export const resolverProblemaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id, resolverIncidentes: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const { resolverProblema } = await import("@/repositories/problemas.repo");
    const c = await ctx();
    const incidentes = await resolverProblema(c, data.id, data.resolverIncidentes);

    const { avisarChamado } = await import("@/services/chamados-avisos.server");
    await avisarChamado("resolvido", data.id, c.id);
    for (const incidenteId of incidentes) {
      await avisarChamado("resolvido", incidenteId, c.id);
    }
    return { incidentesResolvidos: incidentes.length };
  });
