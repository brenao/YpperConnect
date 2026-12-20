import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Apontamento de horas nas tarefas dos projetos (plano Pro). O banco
 * confere a tarefa, congela o custo/hora e só deixa apontar as próprias
 * horas; o administrador corrige ou exclui as de qualquer pessoa.
 */

export interface Apontamento {
  id: string;
  projetoId: string;
  tarefaId: string;
  usuarioId: string;
  usuarioNome: string;
  data: string;
  minutos: number;
  descricao: string | null;
  custoHora: number | null;
  projetoNome?: string;
  tarefaNome?: string;
}

async function base() {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  return { ctx: await getUsuarioAtual(), sb: getSupabaseServerClient() };
}

function erro(e: { code?: string; message: string }): never {
  if (e.code === "42501")
    throw new Error(e.message.includes("Pro") ? e.message : "Você só pode apontar as suas horas.");
  throw new Error(e.message);
}

type Linha = Record<string, unknown>;

async function comNomes(
  sb: Awaited<ReturnType<typeof base>>["sb"],
  linhas: Linha[],
): Promise<Apontamento[]> {
  const ids = [...new Set(linhas.map((l) => l["usuario_id"] as string))];
  const nomes = new Map<string, string>();
  if (ids.length) {
    const { data } = await sb.from("usuarios").select("id, nome, email").in("id", ids);
    for (const u of data ?? [])
      nomes.set(u.id as string, (u.nome as string) || (u.email as string));
  }
  return linhas.map((l) => ({
    id: l["id"] as string,
    projetoId: l["projeto_id"] as string,
    tarefaId: l["tarefa_id"] as string,
    usuarioId: l["usuario_id"] as string,
    usuarioNome: nomes.get(l["usuario_id"] as string) ?? "—",
    data: l["data"] as string,
    minutos: Number(l["minutos"]),
    descricao: (l["descricao"] as string | null) ?? null,
    custoHora: l["custo_hora"] === null ? null : Number(l["custo_hora"]),
  }));
}

export const apontamentosProjetoFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ projetoId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { ctx, sb } = await base();
    const { data: l, error } = await sb
      .from("projeto_apontamentos")
      .select("*")
      .eq("tenant_id", ctx.tenantId)
      .eq("projeto_id", data.projetoId)
      .order("data", { ascending: false })
      .limit(5000);
    if (error) erro(error);
    return comNomes(sb, (l ?? []) as Linha[]);
  });

export const lancarHorasFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        projetoId: z.string().uuid(),
        tarefaId: z.string().uuid(),
        data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        minutos: z.number().int().min(1).max(1440),
        descricao: z.string().trim().max(1000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { ctx, sb } = await base();
    const { error } = await sb.from("projeto_apontamentos").insert({
      tenant_id: ctx.tenantId,
      projeto_id: data.projetoId,
      tarefa_id: data.tarefaId,
      data: data.data,
      minutos: data.minutos,
      descricao: data.descricao || null,
    });
    if (error) erro(error);
    return { ok: true };
  });

export const excluirHorasFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { ctx, sb } = await base();
    const { error, count } = await sb
      .from("projeto_apontamentos")
      .delete({ count: "exact" })
      .eq("tenant_id", ctx.tenantId)
      .eq("id", data.id);
    if (error) erro(error);
    if (!count) throw new Error("Você só pode excluir as suas horas.");
    return { ok: true };
  });

/** Minhas horas num período, com projeto e tarefa. */
export const minhasHorasFn = createServerFn({ method: "GET" })
  .validator((d: unknown) =>
    z
      .object({
        de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { ctx, sb } = await base();
    const { data: l, error } = await sb
      .from("projeto_apontamentos")
      .select("*, projetos(nome), projeto_tarefas(nome)")
      .eq("tenant_id", ctx.tenantId)
      .eq("usuario_id", ctx.id)
      .gte("data", data.de)
      .lte("data", data.ate)
      .order("data");
    if (error) erro(error);
    const linhas = (l ?? []) as Linha[];
    const base1 = await comNomes(sb, linhas);
    return base1.map((a, i) => ({
      ...a,
      projetoNome: ((linhas[i]?.["projetos"] as { nome?: string } | null)?.nome ?? "—") as string,
      tarefaNome: ((linhas[i]?.["projeto_tarefas"] as { nome?: string } | null)?.nome ??
        "—") as string,
    }));
  });

/** Tarefas em que a pessoa é responsável, nos projetos em andamento. */
export const minhasTarefasFn = createServerFn({ method: "GET" }).handler(async () => {
  const { ctx, sb } = await base();
  const { data: rec } = await sb
    .from("recursos")
    .select("id")
    .eq("tenant_id", ctx.tenantId)
    .eq("usuario_id", ctx.id)
    .maybeSingle();
  if (!rec) return [];
  const { data: tr } = await sb
    .from("tarefa_responsaveis")
    .select("tarefa_id")
    .eq("tenant_id", ctx.tenantId)
    .eq("recurso_id", rec.id as string);
  const ids = (tr ?? []).map((t) => t.tarefa_id as string);
  if (!ids.length) return [];
  const { data: ts } = await sb
    .from("projeto_tarefas")
    .select("id, nome, projeto_id, progresso, projetos(nome, status)")
    .eq("tenant_id", ctx.tenantId)
    .eq("ativo", true)
    .in("id", ids.slice(0, 500));
  return ((ts ?? []) as Linha[])
    .filter((t) => {
      const st = (t["projetos"] as { status?: string } | null)?.status;
      return st !== "concluido" && st !== "cancelado";
    })
    .map((t) => ({
      id: t["id"] as string,
      nome: t["nome"] as string,
      projetoId: t["projeto_id"] as string,
      projetoNome: ((t["projetos"] as { nome?: string } | null)?.nome ?? "—") as string,
      progresso: Number(t["progresso"]),
    }));
});
