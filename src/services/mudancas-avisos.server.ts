import type { Mudanca } from "@/models/mudancas";
import { RISCO_MUDANCA_LABEL, TIPO_MUDANCA_LABEL } from "@/models/mudancas";
import type { TipoNotificacao } from "@/repositories/notificacoes.repo";

/**
 * Avisos por e-mail das mudanças. SOMENTE SERVIDOR.
 *
 *   evento                  | quem recebe
 *   ------------------------|------------------------------------------
 *   enviada para aprovação  | os aprovadores do nível que vota agora
 *   nível aprovado          | os aprovadores do nível seguinte
 *   aprovada / rejeitada    | o solicitante e o responsável
 *
 * Quem fez a ação não recebe. Falha de e-mail nunca desfaz a ação.
 */

const RODAPE = "\n\n—\nBeagleOne · mensagem automática, não responda este e-mail.";

function janela(m: Mudanca): string {
  const f = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString("pt-BR", {
          dateStyle: "short",
          timeStyle: "short",
          timeZone: "America/Sao_Paulo",
        })
      : "—";
  return `${f(m.inicioPrevisto)} até ${f(m.fimPrevisto)}`;
}

export async function avisarMudanca(
  evento: "enviada" | "aprovada" | "rejeitada",
  m: Mudanca,
  autorId: string,
  comentario?: string | null,
): Promise<void> {
  // Webhooks dos sistemas do cliente (nunca lançam erro).
  if (evento === "aprovada" || evento === "rejeitada") {
    const { dispararWebhookMudanca } = await import("@/services/webhooks.server");
    await dispararWebhookMudanca(
      m.id,
      evento === "aprovada" ? "mudanca.aprovada" : "mudanca.rejeitada",
      comentario,
    );
  }
  try {
    const { urlDoApp } = await import("@/repositories/usuarios.repo");
    const link = `${urlDoApp()}/mudancas?id=${encodeURIComponent(m.id)}`;
    const ref = `[${m.codigo}] ${m.titulo}`;

    let para: string[];
    let tipo: TipoNotificacao;
    let assunto: string;
    let corpo: string;

    if (evento === "enviada") {
      // Só o nível que vota agora (o próximo é avisado quando este terminar).
      const { nivelAtual } = await import("@/models/mudancas");
      const nivel = nivelAtual(m.aprovadores);
      para = m.aprovadores
        .filter((a) => a.decisao === "pendente" && a.ordem === nivel)
        .map((a) => a.usuarioId);
      tipo = "mudanca_aprovacao";
      assunto = `${ref} · aguarda a sua aprovação`;
      corpo =
        `A mudança ${m.codigo} — ${m.titulo} — aguarda a sua aprovação.\n\n` +
        `Tipo: ${TIPO_MUDANCA_LABEL[m.tipo]} · Risco: ${RISCO_MUDANCA_LABEL[m.risco]}\n` +
        `Janela: ${janela(m)}\n\n${m.descricao}\n\n` +
        `Aprove ou rejeite em: ${link}` +
        RODAPE;
    } else {
      para = [m.solicitanteId, ...(m.responsavelId ? [m.responsavelId] : [])];
      tipo = "mudanca_decidida";
      assunto = `${ref} · ${evento === "aprovada" ? "aprovada" : "rejeitada"}`;
      corpo =
        (evento === "aprovada"
          ? `A mudança ${m.codigo} — ${m.titulo} — foi aprovada.\nJanela: ${janela(m)}`
          : `A mudança ${m.codigo} — ${m.titulo} — foi rejeitada.` +
            (comentario ? `\n\nMotivo: ${comentario}` : "") +
            `\n\nAjuste e reenvie para aprovação.`) +
        `\n\n${link}` +
        RODAPE;
    }

    const ids = [...new Set(para)].filter((id) => id && id !== autorId);
    if (ids.length === 0) return;

    const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
    const { data: pessoas } = await getSupabaseAdmin()
      .from("usuarios")
      .select("id, email")
      .in("id", ids)
      .eq("ativo", true);

    const { enfileirar } = await import("@/repositories/notificacoes.repo");
    for (const p of pessoas ?? []) {
      if (!p.email) continue;
      await enfileirar({
        tipo,
        destinatarioId: p.id as string,
        destinatarioEmail: p.email as string,
        assunto,
        corpo,
        referenciaTipo: "mudanca",
        referenciaId: m.id,
      });
    }

    const { processarFila } = await import("@/services/notificacoes.server");
    await processarFila();
  } catch (e) {
    console.error(`Falha ao avisar "${evento}" da mudança ${m.id}`, e);
  }
}
