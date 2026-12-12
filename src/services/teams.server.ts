import type { Chamado } from "@/repositories/chamados.repo";
import { linkTeamsValido, type EventoTeams } from "@/models/teams";
import { PRIORITY_LABEL, STATUS_LABEL, TYPE_LABEL } from "@/models/itsm-types";

/**
 * Envio de avisos para canais do Microsoft Teams. SOMENTE SERVIDOR.
 *
 * O administrador cria no canal um fluxo do app Workflows ("Enviar
 * alertas de webhook para um canal") e cola o link no BeagleOne. Cada
 * evento de chamado vira um cartão (Adaptive Card) no canal.
 *
 * Sem Azure, sem app registrado e sem custo: o Teams publica o que o
 * fluxo recebe.
 *
 * Falha aqui nunca desfaz a ação no chamado: tudo dentro de try/catch,
 * e o erro fica gravado no canal para o administrador ver na tela.
 */

const TIMEOUT_MS = 8000;
const LIMITE_TEXTO = 600;

type Fato = { title: string; value: string };

interface Cartao {
  titulo: string;
  subtitulo: string;
  texto?: string | undefined;
  fatos: Fato[];
  link?: string | undefined;
  urgente?: boolean;
}

function cortar(s: string | null | undefined, n = LIMITE_TEXTO): string {
  const t = (s ?? "").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

function dataHora(d: Date | null): string {
  if (!d) return "—";
  return d.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });
}

/** Corpo que o gatilho do Workflows espera: mensagem com o cartão anexo. */
export function montarMensagem(c: Cartao): unknown {
  const body: unknown[] = [
    {
      type: "TextBlock",
      text: c.titulo,
      weight: "Bolder",
      size: "Medium",
      wrap: true,
      ...(c.urgente ? { color: "Attention" } : {}),
    },
    { type: "TextBlock", text: c.subtitulo, wrap: true, spacing: "Small", isSubtle: true },
  ];
  if (c.texto) body.push({ type: "TextBlock", text: c.texto, wrap: true });
  if (c.fatos.length) body.push({ type: "FactSet", facts: c.fatos });

  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        contentUrl: null,
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          msteams: { width: "Full" },
          body,
          ...(c.link
            ? { actions: [{ type: "Action.OpenUrl", title: "Abrir no BeagleOne", url: c.link }] }
            : {}),
        },
      },
    ],
  };
}

export function cartaoDoEvento(
  evento: EventoTeams,
  c: Chamado,
  extra: { texto?: string | undefined; autorNome?: string | undefined },
  link: string,
): Cartao {
  const ref = `${c.codigo} · ${c.titulo}`;
  const base: Fato[] = [
    { title: "Prioridade", value: PRIORITY_LABEL[c.prioridade] ?? c.prioridade },
    { title: "Status", value: STATUS_LABEL[c.status] ?? c.status },
    { title: "Equipe", value: c.equipeNome ?? "—" },
    { title: "Responsável", value: c.responsavelNome ?? "Sem responsável" },
  ];
  const urgente = c.prioridade === "P1";

  switch (evento) {
    case "aberto":
      return {
        titulo: `Novo chamado ${c.codigo}`,
        subtitulo: c.titulo,
        texto: cortar(c.descricao, 300),
        fatos: [
          { title: "Tipo", value: TYPE_LABEL[c.tipo] ?? c.tipo },
          ...base.slice(0, 1),
          { title: "Solicitante", value: c.solicitanteNome },
          base[2]!,
          { title: "Prazo de solução", value: dataHora(c.prazoSla) },
        ],
        link,
        urgente,
      };
    case "atribuido":
      return {
        titulo: `${c.codigo} atribuído a ${c.responsavelNome ?? "—"}`,
        subtitulo: ref,
        fatos: [...base, { title: "Prazo de solução", value: dataHora(c.prazoSla) }],
        link,
        urgente,
      };
    case "atividade":
      return {
        titulo: `Nova atividade em ${c.codigo}`,
        subtitulo: `${ref} · por ${extra.autorNome ?? "alguém"}`,
        texto: cortar(extra.texto),
        fatos: base,
        link,
      };
    case "resolvido":
      return {
        titulo: `${c.codigo} resolvido`,
        subtitulo: ref,
        texto: c.descricaoEncerramento ? `Solução: ${cortar(c.descricaoEncerramento)}` : undefined,
        fatos: base,
        link,
      };
    case "reaberto":
      return {
        titulo: `${c.codigo} reaberto pelo solicitante`,
        subtitulo: ref,
        texto: extra.texto ? `Motivo: ${cortar(extra.texto)}` : undefined,
        fatos: base,
        link,
        urgente: true,
      };
  }
}

/** Publica no canal. Lança erro legível se o Teams recusar. */
export async function publicar(url: string, mensagem: unknown): Promise<void> {
  if (!linkTeamsValido(url)) throw new Error("Link do Teams inválido.");
  let r: Response;
  try {
    r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(mensagem),
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const nome = e instanceof Error ? e.name : "";
    throw new Error(
      nome === "TimeoutError"
        ? "O Teams não respondeu a tempo."
        : "Não foi possível falar com o Teams.",
    );
  }
  if (r.status >= 200 && r.status < 300) return;
  const corpo = (await r.text().catch(() => "")).slice(0, 200);
  if (r.status === 401 || r.status === 403 || r.status === 404)
    throw new Error(
      `O Teams recusou o link (${r.status}). O fluxo pode ter sido apagado ou desligado.`,
    );
  if (r.status === 429)
    throw new Error("O Teams limitou os envios (429). Tente de novo em instantes.");
  throw new Error(`Teams ${r.status}${corpo ? `: ${corpo}` : ""}`);
}

/** Grava o resultado do envio no canal (visto na tela de Notificações). */
export async function registrarEnvio(id: string, erro: string | null): Promise<void> {
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  await getSupabaseAdmin()
    .from("canais_teams")
    .update(
      erro
        ? { ultimo_erro: erro.slice(0, 300) }
        : { ultimo_envio_em: new Date().toISOString(), ultimo_erro: null },
    )
    .eq("id", id);
}

/**
 * Avisa os canais do Teams da empresa sobre um evento do chamado.
 *
 * Recebe: o canal geral (sem equipe) e o canal da equipe do chamado,
 * cada um se estiver ativo, com o evento marcado e a prioridade no
 * filtro. Nunca lança erro.
 */
export async function avisarTeams(
  evento: EventoTeams,
  c: Chamado,
  extra: { texto?: string | undefined; autorNome?: string | undefined } = {},
  /** Empresa do chamado, quando não há sessão (API). */
  tenantDoServico?: string,
): Promise<void> {
  try {
    const tenantId =
      tenantDoServico ??
      (await (await import("@/services/current-user.server")).getUsuarioAtual()).tenantId;

    // O link é segredo do administrador: lido com a chave de serviço,
    // sempre filtrado pela empresa do chamado.
    const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
    const { data, error } = await getSupabaseAdmin()
      .from("canais_teams")
      .select("id, equipe_id, webhook_url, eventos, prioridades")
      .eq("tenant_id", tenantId)
      .eq("ativo", true);
    if (error) throw new Error(error.message);

    const canais = (data ?? []).filter(
      (k) =>
        (k.equipe_id === null || k.equipe_id === c.equipeId) &&
        (k.eventos as string[]).includes(evento) &&
        (k.prioridades === null || (k.prioridades as string[]).includes(c.prioridade)),
    );
    if (canais.length === 0) return;

    const { urlDoApp } = await import("@/repositories/usuarios.repo");
    const link = `${urlDoApp()}/chamados?id=${encodeURIComponent(c.id)}`;
    const mensagem = montarMensagem(cartaoDoEvento(evento, c, extra, link));

    await Promise.all(
      canais.map(async (k) => {
        try {
          await publicar(k.webhook_url as string, mensagem);
          await registrarEnvio(k.id as string, null);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          console.error(`Falha ao avisar o Teams (canal ${k.id})`, msg);
          await registrarEnvio(k.id as string, msg).catch(() => {});
        }
      }),
    );
  } catch (e) {
    console.error(`Falha ao avisar o Teams sobre "${evento}" do chamado ${c.id}`, e);
  }
}

/** Cartão de teste, enviado pelo botão "Testar" da tela. */
export function mensagemDeTeste(empresa: string, canal: string): unknown {
  return montarMensagem({
    titulo: "BeagleOne conectado a este canal",
    subtitulo: `${empresa} · ${canal}`,
    texto: "Os avisos de chamados escolhidos na Administração vão aparecer aqui.",
    fatos: [{ title: "Enviado em", value: dataHora(new Date()) }],
  });
}
