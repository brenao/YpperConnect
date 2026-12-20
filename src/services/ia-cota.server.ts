import type { ContextoUsuario } from "@/services/current-user.server";

/**
 * Cota mensal de IA por empresa. SOMENTE SERVIDOR.
 *
 * Toda chamada paga à IA confere a cota antes e registra o uso depois.
 * Respostas prontas (barreira) não passam por aqui e não contam.
 */
export type RecursoIa =
  | "assistente"
  | "instrutor"
  | "triagem"
  | "catalogo"
  | "conhecimento"
  | "atendimento"
  | "problemas"
  | "projetos"
  | "diretoria"
  | "outro";

export interface SituacaoIa {
  cota: number;
  usadas: number;
  restam: number;
  renovaEm: string;
}

export async function situacaoIa(tenantId: string): Promise<SituacaoIa> {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const { data, error } = await getSupabaseServerClient().rpc("situacao_ia", {
    p_tenant: tenantId,
  });
  if (error) throw new Error(error.message);
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    cota: Number(r["cota"] ?? 0),
    usadas: Number(r["usadas"] ?? 0),
    restam: Number(r["restam"] ?? 0),
    renovaEm: String(r["renova_em"] ?? ""),
  };
}

function dataBr(iso: string): string {
  const [a, m, d] = iso.split("-");
  return a && m && d ? `${d}/${m}/${a}` : iso;
}

/** Mensagem educada de cota esgotada, ou null se ainda há saldo. */
export async function cotaEsgotada(ctx: ContextoUsuario): Promise<string | null> {
  try {
    const s = await situacaoIa(ctx.tenantId);
    if (s.restam > 0) return null;
    return (
      `A cota mensal de IA da empresa ${ctx.tenantNome} foi atingida (${s.cota} usos). ` +
      `Ela renova em ${dataBr(s.renovaEm)}. Até lá, você continua usando o BeagleOne normalmente; ` +
      `para ampliar a cota, fale com o administrador da sua empresa.`
    );
  } catch (e) {
    // Falha ao ler a cota não pode derrubar o recurso: libera e registra.
    console.error("[ia-cota] não foi possível ler a cota:", e);
    return null;
  }
}

/** Lança erro amigável quando a cota acabou (para as funções que não fazem streaming). */
export async function exigirCotaIa(ctx: ContextoUsuario): Promise<void> {
  const msg = await cotaEsgotada(ctx);
  if (msg) throw new Error(msg);
}

/** Registra uma chamada feita. Nunca lança erro. */
export async function registrarUsoIa(
  ctx: ContextoUsuario,
  recurso: RecursoIa,
  uso?: { inputTokens?: number | undefined; outputTokens?: number | undefined } | null,
): Promise<void> {
  try {
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    const { error } = await getSupabaseServerClient().rpc("registrar_uso_ia", {
      p_tenant: ctx.tenantId,
      p_recurso: recurso,
      p_entrada: Math.round(uso?.inputTokens ?? 0),
      p_saida: Math.round(uso?.outputTokens ?? 0),
    });
    if (error) console.error("[ia-cota] falha ao registrar uso:", error.message);
  } catch (e) {
    console.error("[ia-cota] falha ao registrar uso:", e);
  }
}

/**
 * Porta de entrada das funções de IA: exige login, IA no plano e cota.
 * Sem isso, qualquer um na internet chamaria a função e gastaria a chave.
 */
export async function iaAutorizada(): Promise<ContextoUsuario> {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  const ctx = await getUsuarioAtual();
  if (!ctx.plano.ia) {
    throw new Error("A IA faz parte do plano Pro ou do add-on de IA.");
  }
  await exigirCotaIa(ctx);
  return ctx;
}
