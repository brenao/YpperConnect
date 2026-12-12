import { getSupabaseServerClient } from "@/integrations/supabase/server";
import type { ContextoUsuario } from "@/services/current-user.server";
import type {
  FaseProblema,
  IncidenteVinculado,
  Problema,
  ResumoProblema,
} from "@/models/problemas";
import type { Priority, TicketStatus } from "@/models/itsm-types";
import { ErroDominio } from "./tipos";

/**
 * Gestão de problemas. SOMENTE SERVIDOR.
 *
 * Leitura: chamados do tipo "problema" + análise + incidentes ligados.
 * Escrita: só pelas funções do banco (salvar_analise_problema,
 * registrar_erro_conhecido, resolver_problema), que conferem permissão,
 * fase e gravam o histórico na mesma transação.
 */

function falha(erro: { code?: string; message: string }): never {
  if (erro.code === "P0002") throw new ErroDominio("Problema não encontrado.");
  if (erro.code === "42501") throw new ErroDominio("Você não tem permissão para tratar problemas.");
  if (erro.code === "22023" || erro.code === "23514") {
    throw new ErroDominio(traduzir(erro.message));
  }
  throw new Error(erro.message);
}

/** O banco fala sem acento (search_path vazio, mensagens ASCII). */
function traduzir(msg: string): string {
  const mapa: Record<string, string> = {
    "O problema ja foi resolvido.": "O problema já foi resolvido.",
    "Este chamado nao e um problema.": "Este chamado não é um problema.",
    "Preencha a causa raiz e a solucao de contorno antes de registrar o erro conhecido.":
      "Preencha a causa raiz e a solução de contorno antes de registrar o erro conhecido.",
    "Preencha a causa raiz e a solucao definitiva antes de resolver o problema.":
      "Preencha a causa raiz e a solução definitiva antes de resolver o problema.",
  };
  return mapa[msg] ?? msg;
}

export function podeTratarProblema(ctx: ContextoUsuario): boolean {
  return ctx.admin || (ctx.equipeId !== null && ctx.funcionalidades.includes("chamado.problema"));
}

type Linha = Record<string, unknown>;
const txt = (v: unknown) => (v as string | null) ?? null;

function paraIncidente(r: Linha): IncidenteVinculado {
  return {
    id: r["id"] as string,
    codigo: r["codigo"] as string,
    titulo: r["titulo"] as string,
    status: r["status"] as TicketStatus,
    prioridade: r["prioridade"] as Priority,
    solicitanteNome: (r["solicitante_nome"] as string | null) ?? "",
    criadoEm: r["criado_em"] as string,
  };
}

async function montar(tenantId: string, linhas: Linha[]): Promise<Problema[]> {
  if (linhas.length === 0) return [];
  const sb = getSupabaseServerClient();
  const ids = linhas.map((r) => r["id"] as string);

  const [analises, incidentes] = await Promise.all([
    sb.from("problema_analises").select("*").eq("tenant_id", tenantId).in("chamado_id", ids),
    sb
      .from("chamados_v")
      .select(
        "id, codigo, titulo, status, prioridade, solicitante_nome, criado_em, problema_vinculado_id",
      )
      .eq("tenant_id", tenantId)
      .in("problema_vinculado_id", ids)
      .order("criado_em", { ascending: false }),
  ]);
  if (analises.error) falha(analises.error);
  if (incidentes.error) falha(incidentes.error);

  const analiseDe = new Map((analises.data ?? []).map((a) => [a["chamado_id"] as string, a]));
  const incidentesDe = new Map<string, IncidenteVinculado[]>();
  for (const i of incidentes.data ?? []) {
    const p = i["problema_vinculado_id"] as string;
    incidentesDe.set(p, [...(incidentesDe.get(p) ?? []), paraIncidente(i)]);
  }

  return linhas.map((r) => {
    const id = r["id"] as string;
    const a = analiseDe.get(id);
    return {
      id,
      codigo: r["codigo"] as string,
      titulo: r["titulo"] as string,
      descricao: r["descricao"] as string,
      status: r["status"] as TicketStatus,
      prioridade: r["prioridade"] as Priority,
      sistemaId: txt(r["sistema_id"]),
      sistemaNome: txt(r["sistema_nome"]),
      servicoId: txt(r["servico_id"]),
      servicoNome: txt(r["servico_nome"]),
      responsavelId: txt(r["responsavel_id"]),
      responsavelNome: txt(r["responsavel_nome"]),
      equipeNome: txt(r["equipe_nome"]),
      criadoEm: r["criado_em"] as string,
      fase: ((a?.["fase"] as FaseProblema | undefined) ??
        (r["status"] === "resolvido" || r["status"] === "fechado"
          ? "resolvido"
          : "investigacao")) as FaseProblema,
      causaRaiz: txt(a?.["causa_raiz"]),
      solucaoContorno: txt(a?.["solucao_contorno"]),
      solucaoDefinitiva: txt(a?.["solucao_definitiva"]),
      artigoId: txt(a?.["artigo_id"]),
      erroConhecidoEm: txt(a?.["erro_conhecido_em"]),
      resolvidoEm: txt(a?.["resolvido_em"]) ?? txt(r["resolvido_em"]),
      incidentes: incidentesDe.get(id) ?? [],
    };
  });
}

export async function listarProblemas(ctx: ContextoUsuario): Promise<Problema[]> {
  const { data, error } = await getSupabaseServerClient()
    .from("chamados_v")
    .select("*")
    .eq("tenant_id", ctx.tenantId)
    .eq("tipo", "problema")
    .is("excluido_em", null)
    .order("criado_em", { ascending: false })
    .limit(500);
  if (error) falha(error);
  return montar(ctx.tenantId, data ?? []);
}

export async function detalheProblema(ctx: ContextoUsuario, id: string): Promise<Problema | null> {
  const { data, error } = await getSupabaseServerClient()
    .from("chamados_v")
    .select("*")
    .eq("tenant_id", ctx.tenantId)
    .eq("id", id)
    .eq("tipo", "problema")
    .maybeSingle();
  if (error) falha(error);
  if (!data) return null;
  const [p] = await montar(ctx.tenantId, [data]);
  return p ?? null;
}

/** O que o incidente mostra do problema ao qual está ligado. */
export async function resumoProblema(
  ctx: ContextoUsuario,
  id: string,
): Promise<ResumoProblema | null> {
  const sb = getSupabaseServerClient();
  const [c, a] = await Promise.all([
    sb
      .from("chamados")
      .select("id, codigo, titulo, status")
      .eq("tenant_id", ctx.tenantId)
      .eq("id", id)
      .maybeSingle(),
    sb
      .from("problema_analises")
      .select("fase, solucao_contorno, artigo_id")
      .eq("tenant_id", ctx.tenantId)
      .eq("chamado_id", id)
      .maybeSingle(),
  ]);
  if (c.error) falha(c.error);
  if (a.error) falha(a.error);
  if (!c.data) return null;
  const encerrado = c.data.status === "resolvido" || c.data.status === "fechado";
  return {
    id: c.data.id as string,
    codigo: c.data.codigo as string,
    titulo: c.data.titulo as string,
    fase: ((a.data?.fase as FaseProblema | undefined) ??
      (encerrado ? "resolvido" : "investigacao")) as FaseProblema,
    solucaoContorno: (a.data?.solucao_contorno as string | null) ?? null,
    artigoId: (a.data?.artigo_id as string | null) ?? null,
  };
}

function exigirPermissao(ctx: ContextoUsuario): void {
  if (!podeTratarProblema(ctx)) {
    throw new ErroDominio("Você não tem permissão para tratar problemas.");
  }
}

export async function salvarAnalise(
  ctx: ContextoUsuario,
  id: string,
  d: { causaRaiz: string | null; solucaoContorno: string | null; solucaoDefinitiva: string | null },
): Promise<void> {
  exigirPermissao(ctx);
  const { error } = await getSupabaseServerClient().rpc("salvar_analise_problema", {
    p_chamado: id,
    p_causa: d.causaRaiz,
    p_contorno: d.solucaoContorno,
    p_definitiva: d.solucaoDefinitiva,
  });
  if (error) falha(error);
}

export async function registrarErroConhecido(
  ctx: ContextoUsuario,
  id: string,
  publicar: boolean,
): Promise<string | null> {
  exigirPermissao(ctx);
  const { data, error } = await getSupabaseServerClient().rpc("registrar_erro_conhecido", {
    p_chamado: id,
    p_publicar: publicar,
  });
  if (error) falha(error);
  return (data as string | null) ?? null;
}

/** Devolve os incidentes que foram resolvidos junto. */
export async function resolverProblema(
  ctx: ContextoUsuario,
  id: string,
  resolverIncidentes: boolean,
): Promise<string[]> {
  exigirPermissao(ctx);
  const { data, error } = await getSupabaseServerClient().rpc("resolver_problema", {
    p_chamado: id,
    p_resolver_incidentes: resolverIncidentes,
  });
  if (error) falha(error);
  return (data as string[] | null) ?? [];
}
