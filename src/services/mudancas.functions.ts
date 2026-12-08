import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { IMPACTOS_MUDANCA, RISCOS_MUDANCA, TIPOS_MUDANCA } from "@/models/mudancas";

/**
 * Server functions da gestão de mudanças. Os repositórios são
 * importados dentro do handler para não irem ao bundle do navegador.
 */

async function ctx() {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  return getUsuarioAtual();
}

const id = z.string().uuid();
const textoLongo = z.string().max(20000).nullable();
const dataIso = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), "Data inválida")
  .nullable();

const MudancaSchema = z
  .object({
    titulo: z.string().trim().min(3, "Informe o título").max(200),
    descricao: z.string().trim().min(3, "Descreva a mudança e o motivo").max(10000),
    tipo: z.enum(TIPOS_MUDANCA),
    risco: z.enum(RISCOS_MUDANCA),
    impacto: z.enum(IMPACTOS_MUDANCA),
    sistemaId: id.nullable(),
    servicoId: id.nullable(),
    responsavelId: id.nullable(),
    equipeId: id.nullable(),
    planoImplantacao: textoLongo,
    planoRetorno: textoLongo,
    planoTeste: textoLongo,
    inicioPrevisto: dataIso,
    fimPrevisto: dataIso,
    aprovadores: z.array(id).max(20),
  })
  .refine((d) => d.tipo !== "padrao" || d.risco === "baixo", {
    message: "Mudança padrão é só para risco baixo.",
    path: ["risco"],
  })
  .refine(
    (d) =>
      !d.inicioPrevisto ||
      !d.fimPrevisto ||
      Date.parse(d.fimPrevisto) > Date.parse(d.inicioPrevisto),
    { message: "O fim da janela precisa ser depois do início.", path: ["fimPrevisto"] },
  );
export type MudancaInput = z.infer<typeof MudancaSchema>;

export const listarMudancasFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarMudancas } = await import("@/repositories/mudancas.repo");
  return listarMudancas(await ctx());
});

export const detalheMudancaFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data }) => {
    const { detalheMudanca } = await import("@/repositories/mudancas.repo");
    return detalheMudanca(await ctx(), data.id);
  });

export const criarMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => MudancaSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarMudanca } = await import("@/repositories/mudancas.repo");
    return { id: await criarMudanca(await ctx(), data) };
  });

export const atualizarMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id, dados: MudancaSchema }).parse(d))
  .handler(async ({ data }) => {
    const { atualizarMudanca } = await import("@/repositories/mudancas.repo");
    await atualizarMudanca(await ctx(), data.id, data.dados);
    return { ok: true };
  });

export const vincularChamadoMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id, codigo: z.string().trim().min(3).max(20) }).parse(d))
  .handler(async ({ data }) => {
    const { vincularChamado } = await import("@/repositories/mudancas.repo");
    await vincularChamado(await ctx(), data.id, data.codigo);
    return { ok: true };
  });

export const desvincularChamadoMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id, chamadoId: id }).parse(d))
  .handler(async ({ data }) => {
    const { desvincularChamado } = await import("@/repositories/mudancas.repo");
    await desvincularChamado(await ctx(), data.id, data.chamadoId);
    return { ok: true };
  });

// ------------------------------------------------------------------ fluxo

export const enviarMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data }) => {
    const c = await ctx();
    const { enviarMudanca, buscarMudanca } = await import("@/repositories/mudancas.repo");
    const status = await enviarMudanca(data.id);
    if (status === "em_aprovacao") {
      const m = await buscarMudanca(c, data.id);
      const { avisarMudanca } = await import("@/services/mudancas-avisos.server");
      if (m) await avisarMudanca("enviada", m, c.id);
    }
    return { status };
  });

export const decidirMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({ id, aprovar: z.boolean(), comentario: z.string().trim().max(2000).nullable() })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const c = await ctx();
    const { decidirMudanca, buscarMudanca } = await import("@/repositories/mudancas.repo");
    const status = await decidirMudanca(data.id, data.aprovar, data.comentario || null);
    if (status === "aprovada" || status === "rejeitada") {
      const m = await buscarMudanca(c, data.id);
      const { avisarMudanca } = await import("@/services/mudancas-avisos.server");
      if (m) await avisarMudanca(status, m, c.id, data.comentario);
    }
    return { status };
  });

export const iniciarMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data }) => {
    const { iniciarMudanca } = await import("@/repositories/mudancas.repo");
    await iniciarMudanca(data.id);
    return { ok: true };
  });

export const concluirMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ id, sucesso: z.boolean(), resultado: z.string().trim().min(3).max(10000) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { concluirMudanca } = await import("@/repositories/mudancas.repo");
    await concluirMudanca(data.id, data.sucesso, data.resultado);
    return { ok: true };
  });

export const cancelarMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id, motivo: z.string().trim().min(3).max(2000) }).parse(d))
  .handler(async ({ data }) => {
    const { cancelarMudanca } = await import("@/repositories/mudancas.repo");
    await cancelarMudanca(data.id, data.motivo);
    return { ok: true };
  });
