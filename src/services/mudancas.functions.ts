import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { IMPACTOS_MUDANCA, PLANOS_MUDANCA, RISCOS_MUDANCA, TIPOS_MUDANCA } from "@/models/mudancas";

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
    sistemaIds: z.array(id).max(50),
    servicoId: id.nullable(),
    responsavelId: id.nullable(),
    equipeId: id.nullable(),
    planoImplantacao: textoLongo,
    planoRetorno: textoLongo,
    planoTeste: textoLongo,
    inicioPrevisto: dataIso,
    fimPrevisto: dataIso,
    aprovadores: z
      .array(z.object({ usuarioId: id, ordem: z.number().int().min(1).max(20) }))
      .max(20),
    chamadoIds: z.array(id).max(50).optional(),
    projetoIds: z.array(id).max(50).optional(),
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
  .validator((d: unknown) => {
    const m = MudancaSchema.parse(d);
    if ((m.chamadoIds?.length ?? 0) + (m.projetoIds?.length ?? 0) === 0)
      throw new Error("Ligue a mudança a pelo menos um incidente, problema ou demanda.");
    return m;
  })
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

export const vincularProjetoMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id, projetoId: id }).parse(d))
  .handler(async ({ data }) => {
    const { vincularProjeto } = await import("@/repositories/mudancas.repo");
    await vincularProjeto(await ctx(), data.id, data.projetoId);
    return { ok: true };
  });

export const desvincularProjetoMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id, projetoId: id }).parse(d))
  .handler(async ({ data }) => {
    const { desvincularProjeto } = await import("@/repositories/mudancas.repo");
    await desvincularProjeto(await ctx(), data.id, data.projetoId);
    return { ok: true };
  });

/** Chamados para ligar à mudança (incidentes, problemas, requisições...). */
export const buscarChamadosParaMudancaFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ termo: z.string().trim().max(100) }).parse(d))
  .handler(async ({ data }) => {
    const c = await ctx();
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    let q = getSupabaseServerClient()
      .from("chamados")
      .select("id, codigo, titulo, tipo, status")
      .eq("tenant_id", c.tenantId)
      .is("excluido_em", null)
      .order("criado_em", { ascending: false })
      .limit(15);
    const t = data.termo.replace(/[%,()]/g, " ").trim();
    if (t) q = q.or(`codigo.ilike.%${t}%,titulo.ilike.%${t}%`);
    const { data: linhas, error } = await q;
    if (error) throw new Error(error.message);
    return (linhas ?? []).map((l) => ({
      id: l.id as string,
      codigo: l.codigo as string,
      titulo: l.titulo as string,
      tipo: l.tipo as string,
      status: l.status as string,
    }));
  });

/** Demandas e projetos para ligar à mudança. */
export const listarProjetosParaMudancaFn = createServerFn({ method: "GET" }).handler(async () => {
  const c = await ctx();
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const { data, error } = await getSupabaseServerClient()
    .from("projetos")
    .select("id, nome, status")
    .eq("tenant_id", c.tenantId)
    .order("nome")
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({
    id: p.id as string,
    nome: p.nome as string,
    status: p.status as string,
  }));
});

// ------------------------------------------------------------------ anexos

export const prepararAnexoMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id, nome: z.string().trim().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const { prepararEnvioAnexo } = await import("@/repositories/mudancas.repo");
    return prepararEnvioAnexo(await ctx(), data.id, data.nome);
  });

export const registrarAnexoMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        id,
        plano: z.enum(PLANOS_MUDANCA),
        nome: z.string().trim().min(1).max(200),
        caminho: z.string().min(10).max(500),
        tamanho: z
          .number()
          .int()
          .positive()
          .max(25 * 1024 * 1024),
        tipoMime: z.string().max(150).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { registrarAnexo } = await import("@/repositories/mudancas.repo");
    await registrarAnexo(await ctx(), { mudancaId: data.id, ...data });
    return { ok: true };
  });

export const linkAnexoMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ anexoId: id }).parse(d))
  .handler(async ({ data }) => {
    const { linkAnexo } = await import("@/repositories/mudancas.repo");
    return { url: await linkAnexo(await ctx(), data.anexoId) };
  });

export const excluirAnexoMudancaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ anexoId: id }).parse(d))
  .handler(async ({ data }) => {
    const { excluirAnexo } = await import("@/repositories/mudancas.repo");
    await excluirAnexo(await ctx(), data.anexoId);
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
    const m = await buscarMudanca(c, data.id);
    const { avisarMudanca } = await import("@/services/mudancas-avisos.server");
    if (m && (status === "aprovada" || status === "rejeitada")) {
      await avisarMudanca(status, m, c.id, data.comentario);
    } else if (m && status === "em_aprovacao") {
      // Fechou o nível de quem votou? Avisa o próximo nível.
      const { nivelAtual } = await import("@/models/mudancas");
      const meu = m.aprovadores.find((a) => a.usuarioId === c.id)?.ordem ?? 0;
      const agora = nivelAtual(m.aprovadores);
      if (agora !== null && agora > meu) await avisarMudanca("enviada", m, c.id);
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
