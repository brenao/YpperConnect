import { getSupabaseServerClient } from "@/integrations/supabase/server";
import { ErroDominio } from "./tipos";
import type { ContextoUsuario } from "@/services/current-user.server";
import type {
  AprovadorMudanca,
  DetalheMudanca,
  ImpactoMudanca,
  Mudanca,
  RiscoMudanca,
  StatusMudanca,
  TipoMudanca,
} from "@/models/mudancas";

/**
 * Mudanças da empresa. Leitura e edição pelo RLS (TI edita rascunho e
 * rejeitada; membros internos leem). O fluxo — enviar, votar, iniciar,
 * concluir, cancelar — é sempre pelas funções do banco, que validam a
 * regra e gravam o histórico.
 */

export interface DadosMudanca {
  titulo: string;
  descricao: string;
  tipo: TipoMudanca;
  risco: RiscoMudanca;
  impacto: ImpactoMudanca;
  sistemaId: string | null;
  servicoId: string | null;
  responsavelId: string | null;
  equipeId: string | null;
  planoImplantacao: string | null;
  planoRetorno: string | null;
  planoTeste: string | null;
  inicioPrevisto: string | null;
  fimPrevisto: string | null;
  aprovadores: string[];
}

const COLUNAS =
  "id, codigo, titulo, descricao, tipo, risco, impacto, sistema_id, servico_id, solicitante_id, " +
  "responsavel_id, equipe_id, plano_implantacao, plano_retorno, plano_teste, inicio_previsto, " +
  "fim_previsto, inicio_real, fim_real, status, resultado, criado_em";

function falha(erro: { code?: string; message: string }): never {
  if (erro.code === "P0001" || erro.code === "42501") throw new ErroDominio(erro.message);
  if (erro.code === "23514") {
    if (erro.message.includes("ck_mudancas_padrao"))
      throw new ErroDominio("Mudança padrão é só para risco baixo.");
    if (erro.message.includes("ck_mudancas_janela"))
      throw new ErroDominio("O fim da janela precisa ser depois do início.");
    throw new ErroDominio("Confira os campos: título e descrição são obrigatórios.");
  }
  if (erro.code === "23503") throw new ErroDominio("Pessoa, equipe ou sistema não encontrado.");
  throw new Error(erro.message);
}

function exigirTi(ctx: ContextoUsuario): void {
  if (!ctx.admin && !ctx.equipeId)
    throw new ErroDominio("Somente a equipe de TI registra e conduz mudanças.");
}

const texto = (v: unknown) => (v as string | null) ?? null;

function paraMudanca(l: Record<string, unknown>, aprovadores: AprovadorMudanca[]): Mudanca {
  return {
    id: l["id"] as string,
    codigo: l["codigo"] as string,
    titulo: l["titulo"] as string,
    descricao: l["descricao"] as string,
    tipo: l["tipo"] as TipoMudanca,
    risco: l["risco"] as RiscoMudanca,
    impacto: l["impacto"] as ImpactoMudanca,
    sistemaId: texto(l["sistema_id"]),
    servicoId: texto(l["servico_id"]),
    solicitanteId: l["solicitante_id"] as string,
    responsavelId: texto(l["responsavel_id"]),
    equipeId: texto(l["equipe_id"]),
    planoImplantacao: texto(l["plano_implantacao"]),
    planoRetorno: texto(l["plano_retorno"]),
    planoTeste: texto(l["plano_teste"]),
    inicioPrevisto: texto(l["inicio_previsto"]),
    fimPrevisto: texto(l["fim_previsto"]),
    inicioReal: texto(l["inicio_real"]),
    fimReal: texto(l["fim_real"]),
    status: l["status"] as StatusMudanca,
    resultado: texto(l["resultado"]),
    criadoEm: l["criado_em"] as string,
    aprovadores,
  };
}

export async function listarMudancas(ctx: ContextoUsuario): Promise<Mudanca[]> {
  const sb = getSupabaseServerClient();
  const [ms, aps] = await Promise.all([
    sb
      .from("mudancas")
      .select(COLUNAS)
      .eq("tenant_id", ctx.tenantId)
      .order("numero", { ascending: false })
      .limit(1000),
    sb
      .from("mudanca_aprovadores")
      .select("mudanca_id, usuario_id, decisao, comentario, decidido_em")
      .eq("tenant_id", ctx.tenantId),
  ]);
  if (ms.error) falha(ms.error);
  if (aps.error) falha(aps.error);

  const porMudanca = new Map<string, AprovadorMudanca[]>();
  for (const a of aps.data ?? []) {
    const lista = porMudanca.get(a.mudanca_id as string) ?? [];
    lista.push({
      usuarioId: a.usuario_id as string,
      decisao: a.decisao as AprovadorMudanca["decisao"],
      comentario: texto(a.comentario),
      decididoEm: texto(a.decidido_em),
    });
    porMudanca.set(a.mudanca_id as string, lista);
  }
  return ((ms.data ?? []) as unknown as Record<string, unknown>[]).map((l) =>
    paraMudanca(l, porMudanca.get(l["id"] as string) ?? []),
  );
}

export async function buscarMudanca(ctx: ContextoUsuario, id: string): Promise<Mudanca | null> {
  const lista = await listarMudancas(ctx);
  return lista.find((m) => m.id === id) ?? null;
}

export async function detalheMudanca(ctx: ContextoUsuario, id: string): Promise<DetalheMudanca> {
  const sb = getSupabaseServerClient();
  const [hist, liga] = await Promise.all([
    sb
      .from("mudanca_historico")
      .select("id, evento, autor_id, detalhe, criado_em")
      .eq("tenant_id", ctx.tenantId)
      .eq("mudanca_id", id)
      .order("criado_em"),
    sb
      .from("mudanca_chamados")
      .select("chamado_id")
      .eq("tenant_id", ctx.tenantId)
      .eq("mudanca_id", id),
  ]);
  if (hist.error) falha(hist.error);
  if (liga.error) falha(liga.error);

  const ids = (liga.data ?? []).map((l) => l.chamado_id as string);
  let chamados: DetalheMudanca["chamados"] = [];
  if (ids.length) {
    const { data, error } = await sb
      .from("chamados")
      .select("id, codigo, titulo, status")
      .eq("tenant_id", ctx.tenantId)
      .in("id", ids);
    if (error) falha(error);
    chamados = (data ?? []).map((c) => ({
      id: c.id as string,
      codigo: c.codigo as string,
      titulo: c.titulo as string,
      status: c.status as string,
    }));
  }

  return {
    historico: (hist.data ?? []).map((h) => ({
      id: h.id as string,
      evento: h.evento as string,
      autorId: texto(h.autor_id),
      detalhe: texto(h.detalhe),
      criadoEm: h.criado_em as string,
    })),
    chamados,
  };
}

function colunas(d: DadosMudanca): Record<string, unknown> {
  const t = (s: string | null) => (s && s.trim() ? s.trim() : null);
  return {
    titulo: d.titulo.trim(),
    descricao: d.descricao.trim(),
    tipo: d.tipo,
    risco: d.risco,
    impacto: d.impacto,
    sistema_id: d.sistemaId,
    servico_id: d.servicoId,
    responsavel_id: d.responsavelId,
    equipe_id: d.equipeId,
    plano_implantacao: t(d.planoImplantacao),
    plano_retorno: t(d.planoRetorno),
    plano_teste: t(d.planoTeste),
    inicio_previsto: d.inicioPrevisto,
    fim_previsto: d.fimPrevisto,
  };
}

/** Deixa a lista de aprovadores igual à pedida (só em rascunho/rejeitada). */
async function definirAprovadores(ctx: ContextoUsuario, id: string, pedidos: string[]) {
  const sb = getSupabaseServerClient();
  const { data, error } = await sb
    .from("mudanca_aprovadores")
    .select("usuario_id")
    .eq("tenant_id", ctx.tenantId)
    .eq("mudanca_id", id);
  if (error) falha(error);
  const atuais = new Set((data ?? []).map((a) => a.usuario_id as string));
  const quer = new Set(pedidos);

  const sair = [...atuais].filter((u) => !quer.has(u));
  const entrar = [...quer].filter((u) => !atuais.has(u));
  if (sair.length) {
    const r = await sb
      .from("mudanca_aprovadores")
      .delete()
      .eq("tenant_id", ctx.tenantId)
      .eq("mudanca_id", id)
      .in("usuario_id", sair);
    if (r.error) falha(r.error);
  }
  if (entrar.length) {
    const r = await sb
      .from("mudanca_aprovadores")
      .insert(entrar.map((u) => ({ tenant_id: ctx.tenantId, mudanca_id: id, usuario_id: u })));
    if (r.error) falha(r.error);
  }
}

export async function criarMudanca(ctx: ContextoUsuario, d: DadosMudanca): Promise<string> {
  exigirTi(ctx);
  const { data, error } = await getSupabaseServerClient()
    .from("mudancas")
    .insert({ tenant_id: ctx.tenantId, solicitante_id: ctx.id, ...colunas(d) })
    .select("id")
    .single();
  if (error) falha(error);
  const id = data.id as string;
  await definirAprovadores(ctx, id, d.aprovadores);
  return id;
}

export async function atualizarMudanca(
  ctx: ContextoUsuario,
  id: string,
  d: DadosMudanca,
): Promise<void> {
  exigirTi(ctx);
  const { data, error } = await getSupabaseServerClient()
    .from("mudancas")
    .update(colunas(d))
    .eq("tenant_id", ctx.tenantId)
    .eq("id", id)
    .select("id");
  if (error) falha(error);
  if (!data?.length)
    throw new ErroDominio("Só um rascunho ou uma mudança rejeitada pode ser editada.");
  await definirAprovadores(ctx, id, d.aprovadores);
}

export async function vincularChamado(
  ctx: ContextoUsuario,
  mudancaId: string,
  codigo: string,
): Promise<void> {
  exigirTi(ctx);
  const sb = getSupabaseServerClient();
  const { data: c, error } = await sb
    .from("chamados")
    .select("id")
    .eq("tenant_id", ctx.tenantId)
    .eq("codigo", codigo.trim().toUpperCase())
    .is("excluido_em", null)
    .maybeSingle();
  if (error) falha(error);
  if (!c) throw new ErroDominio(`Chamado ${codigo.trim().toUpperCase()} não encontrado.`);
  const r = await sb
    .from("mudanca_chamados")
    .upsert(
      { tenant_id: ctx.tenantId, mudanca_id: mudancaId, chamado_id: c.id as string },
      { onConflict: "mudanca_id,chamado_id", ignoreDuplicates: true },
    );
  if (r.error) falha(r.error);
}

export async function desvincularChamado(
  ctx: ContextoUsuario,
  mudancaId: string,
  chamadoId: string,
): Promise<void> {
  exigirTi(ctx);
  const r = await getSupabaseServerClient()
    .from("mudanca_chamados")
    .delete()
    .eq("tenant_id", ctx.tenantId)
    .eq("mudanca_id", mudancaId)
    .eq("chamado_id", chamadoId);
  if (r.error) falha(r.error);
}

// ------------------------------------------------------------------ fluxo

async function rpc<T>(nome: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabaseServerClient().rpc(nome, args);
  if (error) falha(error);
  return data as T;
}

export const enviarMudanca = (id: string) => rpc<StatusMudanca>("enviar_mudanca", { p_id: id });

export const decidirMudanca = (id: string, aprovar: boolean, comentario: string | null) =>
  rpc<StatusMudanca>("decidir_mudanca", {
    p_id: id,
    p_aprovar: aprovar,
    p_comentario: comentario,
  });

export const iniciarMudanca = (id: string) => rpc<void>("iniciar_mudanca", { p_id: id });

export const concluirMudanca = (id: string, sucesso: boolean, resultado: string) =>
  rpc<void>("concluir_mudanca", { p_id: id, p_sucesso: sucesso, p_resultado: resultado });

export const cancelarMudanca = (id: string, motivo: string) =>
  rpc<void>("cancelar_mudanca", { p_id: id, p_motivo: motivo });
