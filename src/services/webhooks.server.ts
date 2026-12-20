import { createHmac, randomBytes } from "node:crypto";
import type { EventoWebhook } from "@/models/integracoes";

/**
 * Webhooks de saída. SOMENTE SERVIDOR.
 *
 * Cada evento vira uma entrega registrada (webhook_entregas) e é enviado
 * na hora. O que falhar é tentado de novo pela rotina diária, até 5
 * vezes. Nada aqui lança erro: integração do cliente fora do ar não pode
 * travar o chamado.
 *
 * Assinatura: cabeçalho X-BeagleOne-Assinatura = "sha256=" + HMAC-SHA256
 * do texto "<timestamp>.<corpo>" com o segredo do webhook. O timestamp
 * vai em X-BeagleOne-Timestamp (segundos), para o receptor recusar
 * reenvios antigos.
 */

const TIMEOUT_MS = 8000;
const MAX_TENTATIVAS = 5;

export function novoSegredo(): string {
  return `whsec_${randomBytes(24).toString("base64url")}`;
}

function admin() {
  return import("@/integrations/supabase/admin.server").then((m) => m.getSupabaseAdmin());
}

function urlApp(): string {
  return (process.env["APP_URL"] ?? "https://app.beagleone.com.br").replace(/\/$/, "");
}

interface Destino {
  id: string;
  url: string;
  segredo: string;
}

interface Envio {
  status: number | null;
  erro: string | null;
}

async function enviar(
  d: Destino,
  entregaId: string,
  evento: string,
  payload: unknown,
): Promise<Envio> {
  const corpo = JSON.stringify({
    id: entregaId,
    evento,
    criadoEm: new Date().toISOString(),
    dados: payload,
  });
  const ts = Math.floor(Date.now() / 1000).toString();
  const assinatura = createHmac("sha256", d.segredo).update(`${ts}.${corpo}`).digest("hex");
  try {
    const r = await fetch(d.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "BeagleOne-Webhooks/1.0",
        "x-beagleone-evento": evento,
        "x-beagleone-entrega": entregaId,
        "x-beagleone-timestamp": ts,
        "x-beagleone-assinatura": `sha256=${assinatura}`,
      },
      body: corpo,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return r.ok ? { status: r.status, erro: null } : { status: r.status, erro: `HTTP ${r.status}` };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      status: null,
      erro: msg.includes("timeout") ? "Sem resposta em 8 s" : msg.slice(0, 300),
    };
  }
}

/** Grava o resultado na entrega e no webhook (último envio, falhas seguidas). */
async function registrar(
  tenantId: string,
  webhookId: string,
  entregaId: string,
  tentativas: number,
  r: Envio,
): Promise<void> {
  const sb = await admin();
  const ok = r.erro === null;
  await sb
    .from("webhook_entregas")
    .update({
      status: ok ? "enviado" : "erro",
      tentativas,
      resposta_status: r.status,
      erro: r.erro,
      enviado_em: ok ? new Date().toISOString() : null,
    })
    .eq("id", entregaId);
  const { data: w } = await sb
    .from("webhooks")
    .select("falhas_seguidas")
    .eq("tenant_id", tenantId)
    .eq("id", webhookId)
    .maybeSingle();
  await sb
    .from("webhooks")
    .update({
      ultimo_envio_em: new Date().toISOString(),
      ultimo_status: r.status,
      falhas_seguidas: ok ? 0 : ((w?.falhas_seguidas as number | undefined) ?? 0) + 1,
    })
    .eq("tenant_id", tenantId)
    .eq("id", webhookId);
}

/** Dispara um evento para os webhooks ativos da empresa que o assinam. */
export async function dispararWebhook(
  tenantId: string,
  evento: EventoWebhook,
  dados: Record<string, unknown>,
): Promise<void> {
  try {
    const sb = await admin();
    // Webhooks são do plano Pro: no Essencial, nada é enviado.
    const pro = await sb.rpc("empresa_pro", { p_tenant: tenantId });
    if (pro.data !== true) return;
    const { data: ws, error } = await sb
      .from("webhooks")
      .select("id, url, segredo")
      .eq("tenant_id", tenantId)
      .eq("ativo", true)
      .contains("eventos", [evento]);
    if (error || !ws?.length) return;

    await Promise.all(
      ws.map(async (w) => {
        const { data: e } = await sb
          .from("webhook_entregas")
          .insert({ tenant_id: tenantId, webhook_id: w.id, evento, payload: dados })
          .select("id")
          .single();
        if (!e) return;
        const r = await enviar(w as Destino, e.id as string, evento, dados);
        await registrar(tenantId, w.id as string, e.id as string, 1, r);
      }),
    );
  } catch (e) {
    console.error(`Falha ao disparar webhook "${evento}"`, e);
  }
}

// ------------------------------------------------------------ payloads

/** Chamado como sai no webhook e na API. */
export function chamadoParaApi(r: Record<string, unknown>): Record<string, unknown> {
  return {
    id: r["id"],
    codigo: r["codigo"],
    titulo: r["titulo"],
    descricao: r["descricao"],
    tipo: r["tipo"],
    status: r["status"],
    prioridade: r["prioridade"],
    impacto: r["impacto"],
    urgencia: r["urgencia"],
    origem: r["origem"],
    sistema: r["sistema_nome"] ?? null,
    servico: r["servico_nome"] ?? null,
    categoria: r["categoria_nome"] ?? null,
    solicitante: r["solicitante_nome"] ?? null,
    responsavel: r["responsavel_nome"] ?? null,
    equipe: r["equipe_nome"] ?? null,
    criadoEm: r["criado_em"],
    atualizadoEm: r["atualizado_em"] ?? null,
    prazoSla: r["prazo_sla"] ?? null,
    resolvidoEm: r["resolvido_em"] ?? null,
    fechadoEm: r["fechado_em"] ?? null,
    solucao: r["descricao_encerramento"] ?? null,
    url: `${urlApp()}/chamados?id=${String(r["id"])}`,
  };
}

export async function dispararWebhookChamado(
  chamadoId: string,
  evento: EventoWebhook,
): Promise<void> {
  try {
    const sb = await admin();
    const { data: c } = await sb.from("chamados_v").select("*").eq("id", chamadoId).maybeSingle();
    if (!c) return;
    await dispararWebhook(c.tenant_id as string, evento, chamadoParaApi(c));
  } catch (e) {
    console.error("Falha ao montar webhook do chamado", e);
  }
}

export async function dispararWebhookMudanca(
  mudancaId: string,
  evento: "mudanca.aprovada" | "mudanca.rejeitada",
  comentario?: string | null,
): Promise<void> {
  try {
    const sb = await admin();
    const { data: m } = await sb
      .from("mudancas")
      .select(
        "id, tenant_id, codigo, titulo, tipo, risco, impacto, status, inicio_previsto, fim_previsto, criado_em",
      )
      .eq("id", mudancaId)
      .maybeSingle();
    if (!m) return;
    await dispararWebhook(m.tenant_id as string, evento, {
      id: m.id,
      codigo: m.codigo,
      titulo: m.titulo,
      tipo: m.tipo,
      risco: m.risco,
      impacto: m.impacto,
      status: m.status,
      inicioPrevisto: m.inicio_previsto,
      fimPrevisto: m.fim_previsto,
      comentario: comentario ?? null,
      url: `${urlApp()}/mudancas?id=${String(m.id)}`,
    });
  } catch (e) {
    console.error("Falha ao montar webhook da mudança", e);
  }
}

// ------------------------------------------------------------ teste e fila

/** Envio de teste ("ping") pelo painel. Devolve o resultado. */
export async function testarWebhook(tenantId: string, webhookId: string): Promise<Envio> {
  const sb = await admin();
  const { data: w } = await sb
    .from("webhooks")
    .select("id, url, segredo")
    .eq("tenant_id", tenantId)
    .eq("id", webhookId)
    .maybeSingle();
  if (!w) return { status: null, erro: "Webhook não encontrado." };
  const dados = { mensagem: "Teste de integração do BeagleOne." };
  const { data: e } = await sb
    .from("webhook_entregas")
    .insert({ tenant_id: tenantId, webhook_id: w.id, evento: "ping", payload: dados })
    .select("id")
    .single();
  const entregaId = (e?.id as string | undefined) ?? "teste";
  const r = await enviar(w as Destino, entregaId, "ping", dados);
  // O teste não conta para a fila: não é reenviado se falhar.
  if (e) {
    await registrar(tenantId, w.id as string, entregaId, MAX_TENTATIVAS, r);
  }
  return r;
}

/** Reenvio das entregas que falharam (rotina diária). */
export async function reenviarWebhooksPendentes(): Promise<{ reenviadas: number; ok: number }> {
  const sb = await admin();
  const { data: lista } = await sb
    .from("webhook_entregas")
    .select("id, tenant_id, webhook_id, evento, payload, tentativas, webhooks(url, segredo, ativo)")
    .in("status", ["pendente", "erro"])
    .lt("tentativas", MAX_TENTATIVAS)
    .neq("evento", "ping")
    .order("criado_em")
    .limit(200);
  let ok = 0;
  for (const e of lista ?? []) {
    const w = e.webhooks as unknown as { url: string; segredo: string; ativo: boolean } | null;
    if (!w?.ativo) continue;
    const r = await enviar(
      { id: e.webhook_id as string, url: w.url, segredo: w.segredo },
      e.id as string,
      e.evento as string,
      e.payload,
    );
    await registrar(
      e.tenant_id as string,
      e.webhook_id as string,
      e.id as string,
      (e.tentativas as number) + 1,
      r,
    );
    if (!r.erro) ok += 1;
  }
  return { reenviadas: lista?.length ?? 0, ok };
}

/** Envia os webhooks enfileirados pelo banco (ex.: fechamento automático). */
export async function enviarWebhooksEnfileirados(): Promise<number> {
  const sb = await admin();
  const { data } = await sb
    .from("webhook_pendentes")
    .select("id, evento, chamado_id")
    .is("enviado_em", null)
    .order("criado_em")
    .limit(500);
  let total = 0;
  for (const p of data ?? []) {
    await dispararWebhookChamado(p.chamado_id as string, p.evento as EventoWebhook);
    await sb
      .from("webhook_pendentes")
      .update({ enviado_em: new Date().toISOString() })
      .eq("id", p.id);
    total++;
  }
  return total;
}
