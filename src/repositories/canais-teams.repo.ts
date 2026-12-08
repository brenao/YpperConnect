import { getSupabaseServerClient } from "@/integrations/supabase/server";
import { ErroDominio } from "./tipos";
import type { ContextoUsuario } from "@/services/current-user.server";
import {
  linkTeamsValido,
  mascararLinkTeams,
  type CanalTeams,
  type EventoTeams,
  type PrioridadeTeams,
} from "@/models/teams";

/**
 * Canais do Teams que recebem avisos de chamados.
 *
 * Só o administrador lê e altera (o RLS confere de novo). O link
 * completo nunca sai do servidor: a tela recebe a versão mascarada e,
 * ao editar, deixa o campo vazio para manter o link atual.
 */

export interface DadosCanalTeams {
  nome: string;
  equipeId: string | null;
  /** Vazio na edição = manter o link atual. */
  webhookUrl?: string | undefined;
  eventos: EventoTeams[];
  prioridades: PrioridadeTeams[] | null;
  ativo: boolean;
}

function exigirAdmin(ctx: ContextoUsuario): void {
  if (!ctx.admin) throw new ErroDominio("Somente administradores podem configurar o Teams");
}

function falha(erro: { code?: string; message: string }): never {
  if (erro.code === "23505")
    throw new ErroDominio("Já existe um canal para esta equipe (ou um canal geral da empresa).");
  if (erro.code === "23514")
    throw new ErroDominio("Confira o link do Teams, o nome e os eventos escolhidos.");
  if (erro.code === "42501")
    throw new ErroDominio("Somente administradores podem configurar o Teams");
  throw new Error(erro.message);
}

function conferir(d: DadosCanalTeams, novo: boolean): void {
  if (novo && !d.webhookUrl) throw new ErroDominio("Cole o link do fluxo do Teams.");
  if (d.webhookUrl && !linkTeamsValido(d.webhookUrl))
    throw new ErroDominio(
      "Esse não parece um link do Workflows do Teams. Copie o link gerado pelo fluxo " +
        '"Enviar alertas de webhook para um canal".',
    );
  if (d.eventos.length === 0) throw new ErroDominio("Escolha pelo menos um evento.");
}

export async function listarCanaisTeams(ctx: ContextoUsuario): Promise<CanalTeams[]> {
  exigirAdmin(ctx);
  const sb = getSupabaseServerClient();
  const [canais, equipes] = await Promise.all([
    sb
      .from("canais_teams")
      .select(
        "id, nome, equipe_id, webhook_url, eventos, prioridades, ativo, ultimo_envio_em, ultimo_erro",
      )
      .eq("tenant_id", ctx.tenantId),
    sb.from("equipes").select("id, nome").eq("tenant_id", ctx.tenantId),
  ]);
  if (canais.error) falha(canais.error);
  if (equipes.error) falha(equipes.error);
  const nomeEquipe = new Map((equipes.data ?? []).map((e) => [e.id as string, e.nome as string]));

  return (canais.data ?? [])
    .map((k) => ({
      id: k.id as string,
      nome: k.nome as string,
      equipeId: (k.equipe_id as string | null) ?? null,
      equipeNome: k.equipe_id ? (nomeEquipe.get(k.equipe_id as string) ?? null) : null,
      linkMascarado: mascararLinkTeams(k.webhook_url as string),
      eventos: k.eventos as EventoTeams[],
      prioridades: (k.prioridades as PrioridadeTeams[] | null) ?? null,
      ativo: k.ativo as boolean,
      ultimoEnvioEm: (k.ultimo_envio_em as string | null) ?? null,
      ultimoErro: (k.ultimo_erro as string | null) ?? null,
    }))
    .sort((a, b) =>
      a.equipeId === null ? -1 : b.equipeId === null ? 1 : a.nome.localeCompare(b.nome, "pt-BR"),
    );
}

export async function criarCanalTeams(ctx: ContextoUsuario, d: DadosCanalTeams): Promise<string> {
  exigirAdmin(ctx);
  conferir(d, true);
  const { data, error } = await getSupabaseServerClient()
    .from("canais_teams")
    .insert({
      tenant_id: ctx.tenantId,
      nome: d.nome.trim(),
      equipe_id: d.equipeId,
      webhook_url: d.webhookUrl!.trim(),
      eventos: d.eventos,
      prioridades: d.prioridades && d.prioridades.length ? d.prioridades : null,
      ativo: d.ativo,
    })
    .select("id")
    .single();
  if (error) falha(error);
  return data.id as string;
}

export async function atualizarCanalTeams(
  ctx: ContextoUsuario,
  id: string,
  d: DadosCanalTeams,
): Promise<void> {
  exigirAdmin(ctx);
  conferir(d, false);
  const mudancas: Record<string, unknown> = {
    nome: d.nome.trim(),
    equipe_id: d.equipeId,
    eventos: d.eventos,
    prioridades: d.prioridades && d.prioridades.length ? d.prioridades : null,
    ativo: d.ativo,
  };
  if (d.webhookUrl) mudancas["webhook_url"] = d.webhookUrl.trim();

  const { data, error } = await getSupabaseServerClient()
    .from("canais_teams")
    .update(mudancas)
    .eq("tenant_id", ctx.tenantId)
    .eq("id", id)
    .select("id");
  if (error) falha(error);
  if (!data?.length) throw new ErroDominio("Canal não encontrado.");
}

export async function excluirCanalTeams(ctx: ContextoUsuario, id: string): Promise<void> {
  exigirAdmin(ctx);
  const { error } = await getSupabaseServerClient()
    .from("canais_teams")
    .delete()
    .eq("tenant_id", ctx.tenantId)
    .eq("id", id);
  if (error) falha(error);
}

/** Link completo de um canal, para o envio de teste. */
export async function linkDoCanal(
  ctx: ContextoUsuario,
  id: string,
): Promise<{ nome: string; url: string }> {
  exigirAdmin(ctx);
  const { data, error } = await getSupabaseServerClient()
    .from("canais_teams")
    .select("nome, webhook_url")
    .eq("tenant_id", ctx.tenantId)
    .eq("id", id)
    .maybeSingle();
  if (error) falha(error);
  if (!data) throw new ErroDominio("Canal não encontrado.");
  return { nome: data.nome as string, url: data.webhook_url as string };
}
