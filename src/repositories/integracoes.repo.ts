import { createHash, randomBytes } from "node:crypto";
import { getSupabaseServerClient } from "@/integrations/supabase/server";
import type { ContextoUsuario } from "@/services/current-user.server";
import type {
  ChaveApi,
  EntregaWebhook,
  EscopoApi,
  EventoWebhook,
  Webhook,
} from "@/models/integracoes";
import { urlWebhookValida } from "@/models/integracoes";
import { ErroDominio } from "./tipos";

/**
 * Chaves de API e webhooks da empresa. SOMENTE SERVIDOR.
 * Só administradores: o RLS confere; aqui só melhora a mensagem.
 */

function exigirAdmin(ctx: ContextoUsuario): void {
  if (!ctx.admin) throw new ErroDominio("Só administradores gerenciam integrações.");
}

function falha(erro: { code?: string; message: string }): never {
  if (erro.code === "42501") throw new ErroDominio("Sem permissão para gerenciar integrações.");
  if (erro.code === "P0002") throw new ErroDominio("Registro não encontrado.");
  if (erro.code === "23514")
    throw new ErroDominio("Dados inválidos. Confira o endereço (https) e os eventos.");
  throw new Error(erro.message);
}

export function hashChave(chave: string): string {
  return createHash("sha256").update(chave).digest("hex");
}

// ------------------------------------------------------------ chaves

export async function listarChaves(ctx: ContextoUsuario): Promise<ChaveApi[]> {
  exigirAdmin(ctx);
  const { data, error } = await getSupabaseServerClient()
    .from("api_chaves")
    .select("id, nome, prefixo, escopos, usuario_id, criado_em, ultimo_uso_em, revogada_em")
    .eq("tenant_id", ctx.tenantId)
    .order("criado_em", { ascending: false });
  if (error) falha(error);
  return (data ?? []).map((r) => ({
    id: r.id as string,
    nome: r.nome as string,
    prefixo: r.prefixo as string,
    escopos: r.escopos as EscopoApi[],
    usuarioId: r.usuario_id as string,
    criadoEm: r.criado_em as string,
    ultimoUsoEm: (r.ultimo_uso_em as string | null) ?? null,
    revogadaEm: (r.revogada_em as string | null) ?? null,
  }));
}

/** Cria a chave e devolve o texto completo UMA vez (no banco fica só o hash). */
export async function criarChave(
  ctx: ContextoUsuario,
  nome: string,
  escopos: EscopoApi[],
): Promise<{ chave: string }> {
  exigirAdmin(ctx);
  const segredo = randomBytes(24).toString("base64url");
  const prefixo = `bo_${segredo.slice(0, 8)}`;
  const chave = `bo_${segredo}`;
  const { error } = await getSupabaseServerClient()
    .from("api_chaves")
    .insert({ tenant_id: ctx.tenantId, nome, prefixo, hash: hashChave(chave), escopos });
  if (error) falha(error);
  return { chave };
}

export async function revogarChave(ctx: ContextoUsuario, id: string): Promise<void> {
  exigirAdmin(ctx);
  const { error } = await getSupabaseServerClient().rpc("revogar_chave_api", { p_id: id });
  if (error) falha(error);
}

// ------------------------------------------------------------ webhooks

export async function listarWebhooks(
  ctx: ContextoUsuario,
): Promise<{ webhooks: Webhook[]; entregas: EntregaWebhook[] }> {
  exigirAdmin(ctx);
  const sb = getSupabaseServerClient();
  const [ws, es] = await Promise.all([
    sb.from("webhooks").select("*").eq("tenant_id", ctx.tenantId).order("criado_em"),
    sb
      .from("webhook_entregas")
      .select("id, webhook_id, evento, status, tentativas, resposta_status, erro, criado_em")
      .eq("tenant_id", ctx.tenantId)
      .order("criado_em", { ascending: false })
      .limit(30),
  ]);
  if (ws.error) falha(ws.error);
  if (es.error) falha(es.error);
  return {
    webhooks: (ws.data ?? []).map((r) => ({
      id: r.id as string,
      nome: r.nome as string,
      url: r.url as string,
      segredo: r.segredo as string,
      eventos: r.eventos as EventoWebhook[],
      ativo: r.ativo as boolean,
      criadoEm: r.criado_em as string,
      ultimoEnvioEm: (r.ultimo_envio_em as string | null) ?? null,
      ultimoStatus: (r.ultimo_status as number | null) ?? null,
      falhasSeguidas: (r.falhas_seguidas as number) ?? 0,
    })),
    entregas: (es.data ?? []).map((r) => ({
      id: r.id as string,
      webhookId: r.webhook_id as string,
      evento: r.evento as string,
      status: r.status as EntregaWebhook["status"],
      tentativas: r.tentativas as number,
      respostaStatus: (r.resposta_status as number | null) ?? null,
      erro: (r.erro as string | null) ?? null,
      criadoEm: r.criado_em as string,
    })),
  };
}

export interface WebhookInput {
  nome: string;
  url: string;
  eventos: EventoWebhook[];
  ativo: boolean;
}

export async function salvarWebhook(
  ctx: ContextoUsuario,
  id: string | null,
  d: WebhookInput,
): Promise<void> {
  exigirAdmin(ctx);
  if (!urlWebhookValida(d.url)) throw new ErroDominio("O endereço precisa começar com https://");
  const sb = getSupabaseServerClient();
  if (id) {
    const { error } = await sb
      .from("webhooks")
      .update({ nome: d.nome, url: d.url.trim(), eventos: d.eventos, ativo: d.ativo })
      .eq("tenant_id", ctx.tenantId)
      .eq("id", id);
    if (error) falha(error);
    return;
  }
  const { novoSegredo } = await import("@/services/webhooks.server");
  const { error } = await sb.from("webhooks").insert({
    tenant_id: ctx.tenantId,
    nome: d.nome,
    url: d.url.trim(),
    eventos: d.eventos,
    ativo: d.ativo,
    segredo: novoSegredo(),
  });
  if (error) falha(error);
}

export async function excluirWebhook(ctx: ContextoUsuario, id: string): Promise<void> {
  exigirAdmin(ctx);
  const { error } = await getSupabaseServerClient()
    .from("webhooks")
    .delete()
    .eq("tenant_id", ctx.tenantId)
    .eq("id", id);
  if (error) falha(error);
}

export async function trocarSegredoWebhook(ctx: ContextoUsuario, id: string): Promise<void> {
  exigirAdmin(ctx);
  const { novoSegredo } = await import("@/services/webhooks.server");
  const { error } = await getSupabaseServerClient()
    .from("webhooks")
    .update({ segredo: novoSegredo() })
    .eq("tenant_id", ctx.tenantId)
    .eq("id", id);
  if (error) falha(error);
}

// ------------------------------------------------------------ satisfação

export async function indicadorSatisfacao(
  ctx: ContextoUsuario,
  dias: number,
): Promise<import("@/models/integracoes").IndicadorSatisfacao> {
  const sb = getSupabaseServerClient();
  const desde = new Date(Date.now() - dias * 86400000).toISOString();
  const { data, error } = await sb
    .from("chamado_avaliacoes")
    .select("chamado_id, nota, comentario, atualizado_em")
    .eq("tenant_id", ctx.tenantId)
    .gte("atualizado_em", desde)
    .order("atualizado_em", { ascending: false })
    .limit(5000);
  if (error) falha(error);
  const lista = data ?? [];
  const total = lista.length;
  const soma = lista.reduce((n, a) => n + (a.nota as number), 0);
  const satisfeitos = lista.filter((a) => (a.nota as number) >= 4).length;

  const recentes = lista.slice(0, 6);
  const ids = recentes.map((a) => a.chamado_id as string);
  const { data: cs } = ids.length
    ? await sb
        .from("chamados")
        .select("id, codigo, titulo")
        .eq("tenant_id", ctx.tenantId)
        .in("id", ids)
    : { data: [] as { id: string; codigo: string; titulo: string }[] };
  const porId = new Map((cs ?? []).map((c) => [c.id as string, c]));

  return {
    dias,
    total,
    media: total ? Math.round((soma / total) * 10) / 10 : null,
    csat: total ? Math.round((satisfeitos / total) * 100) : null,
    distribuicao: [1, 2, 3, 4, 5].map((nota) => ({
      nota,
      total: lista.filter((a) => a.nota === nota).length,
    })),
    recentes: recentes.map((a) => ({
      chamadoId: a.chamado_id as string,
      codigo: (porId.get(a.chamado_id as string)?.codigo as string | undefined) ?? "",
      titulo: (porId.get(a.chamado_id as string)?.titulo as string | undefined) ?? "",
      nota: a.nota as number,
      comentario: (a.comentario as string | null) ?? null,
      criadoEm: a.atualizado_em as string,
    })),
  };
}

export async function avaliacaoDoChamado(ctx: ContextoUsuario, chamadoId: string) {
  const { data, error } = await getSupabaseServerClient()
    .from("chamado_avaliacoes")
    .select("nota, comentario, criado_em, atualizado_em")
    .eq("tenant_id", ctx.tenantId)
    .eq("chamado_id", chamadoId)
    .maybeSingle();
  if (error) falha(error);
  return data
    ? {
        nota: data.nota as number,
        comentario: (data.comentario as string | null) ?? null,
        criadoEm: data.criado_em as string,
        atualizadoEm: data.atualizado_em as string,
      }
    : null;
}

export async function avaliarChamado(
  _ctx: ContextoUsuario,
  chamadoId: string,
  nota: number,
  comentario: string | null,
): Promise<void> {
  const { error } = await getSupabaseServerClient().rpc("avaliar_chamado", {
    p_chamado: chamadoId,
    p_nota: nota,
    p_comentario: comentario,
  });
  if (error) {
    if (error.code === "22023" || error.code === "42501")
      throw new ErroDominio(traduzir(error.message));
    falha(error);
  }
}

export function traduzir(msg: string): string {
  const mapa: Record<string, string> = {
    "So quem abriu o chamado avalia o atendimento.":
      "Só quem abriu o chamado avalia o atendimento.",
    "O chamado ainda nao foi resolvido.": "O chamado ainda não foi resolvido.",
    "O prazo para avaliar este chamado terminou.": "O prazo para avaliar este chamado terminou.",
    "Nota invalida.": "Escolha uma nota de 1 a 5.",
    "Chamado nao encontrado.": "Chamado não encontrado.",
  };
  return mapa[msg] ?? msg;
}
