import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { STATUS_ATIVO, TIPOS_ATIVO } from "@/models/ativos";

/**
 * Server functions dos ativos (CMDB). Repositórios importados dentro do
 * handler para não irem ao bundle do navegador.
 */

async function ctx() {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  return getUsuarioAtual();
}

const id = z.string().uuid();
const opcional = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .transform((s) => (s && s.trim() ? s.trim() : null));
const data = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .or(z.literal("").transform(() => null));
const ref = z
  .string()
  .uuid()
  .nullable()
  .or(z.literal("").transform(() => null));

const AtivoSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome").max(200),
  tipo: z.enum(TIPOS_ATIVO),
  categoria: opcional(80),
  status: z.enum(STATUS_ATIVO),
  fabricante: opcional(120),
  modelo: opcional(120),
  numeroSerie: opcional(120),
  patrimonio: opcional(60),
  responsavelId: ref,
  departamentoId: ref,
  localidadeId: ref,
  sistemaId: ref,
  fornecedorId: ref,
  dataAquisicao: data,
  valorAquisicao: z.number().min(0).max(999_999_999).nullable(),
  garantiaAte: data,
  vencimento: data,
  quantidadeLicencas: z.number().int().min(1).max(1_000_000).nullable(),
  observacoes: opcional(5000),
});

export type AtivoFormulario = z.input<typeof AtivoSchema>;

export const listarAtivosFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarAtivos, opcoesAtivo, podeGerirAtivos } = await import("@/repositories/ativos.repo");
  const c = await ctx();
  const [ativos, opcoes] = await Promise.all([listarAtivos(c), opcoesAtivo(c)]);
  return { ativos, opcoes, podeGerir: podeGerirAtivos(c) };
});

export const detalheAtivoFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data: d }) => {
    const { detalheAtivo } = await import("@/repositories/ativos.repo");
    return detalheAtivo(await ctx(), d.id);
  });

export const salvarAtivoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: id.nullable(), ativo: AtivoSchema }).parse(d))
  .handler(async ({ data: d }) => {
    const { criarAtivo, atualizarAtivo } = await import("@/repositories/ativos.repo");
    const c = await ctx();
    return d.id ? atualizarAtivo(c, d.id, d.ativo) : criarAtivo(c, d.ativo);
  });

export const excluirAtivoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data: d }) => {
    const { excluirAtivo } = await import("@/repositories/ativos.repo");
    await excluirAtivo(await ctx(), d.id);
    return { ok: true };
  });

const Alvo = z.object({ alvo: z.enum(["chamado", "mudanca"]), alvoId: id });

export const ativosVinculadosFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => Alvo.parse(d))
  .handler(async ({ data: d }) => {
    const { ativosVinculados, podeGerirAtivos } = await import("@/repositories/ativos.repo");
    const c = await ctx();
    return { ativos: await ativosVinculados(c, d.alvo, d.alvoId), podeGerir: podeGerirAtivos(c) };
  });

/** Lista curta para escolher o ativo a ligar (sem os descartados). */
export const opcoesVincularAtivoFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarAtivos } = await import("@/repositories/ativos.repo");
  const ativos = await listarAtivos(await ctx());
  return ativos
    .filter((a) => a.status !== "descartado")
    .map((a) => ({
      id: a.id,
      codigo: a.codigo,
      nome: a.nome,
      detalhe: [a.patrimonio, a.numeroSerie, a.categoria].filter(Boolean).join(" · ") || null,
    }));
});

export const vincularAtivoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => Alvo.extend({ ativoId: id, ligar: z.boolean() }).parse(d))
  .handler(async ({ data: d }) => {
    const { vincularAtivo, desvincularAtivo } = await import("@/repositories/ativos.repo");
    const c = await ctx();
    if (d.ligar) await vincularAtivo(c, d.alvo, d.alvoId, d.ativoId);
    else await desvincularAtivo(c, d.alvo, d.alvoId, d.ativoId);
    return { ok: true };
  });
