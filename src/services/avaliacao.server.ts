import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Link de avaliação do atendimento. SOMENTE SERVIDOR.
 *
 * O link vai no e-mail de chamado resolvido e funciona sem login: quem
 * garante que só o solicitante avalia é a assinatura (HMAC) sobre o
 * chamado e o solicitante. Sem banco extra: a assinatura é refeita na
 * hora de conferir.
 */

function segredo(): string {
  const s = process.env["AVALIACAO_SEGREDO"] ?? process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!s) throw new Error("Sem segredo para assinar o link de avaliação.");
  return s;
}

function assinar(chamadoId: string, solicitanteId: string): string {
  return createHmac("sha256", segredo())
    .update(`avaliacao:${chamadoId}:${solicitanteId}`)
    .digest("base64url")
    .slice(0, 32);
}

function urlApp(): string {
  return (process.env["APP_URL"] ?? "https://app.beagleone.com.br").replace(/\/$/, "");
}

export function linkAvaliacao(chamadoId: string, solicitanteId: string): string {
  return `${urlApp()}/avaliar?t=${chamadoId}.${assinar(chamadoId, solicitanteId)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ChamadoParaAvaliar {
  chamadoId: string;
  solicitanteId: string;
  codigo: string;
  titulo: string;
  empresa: string;
  status: string;
  nota: number | null;
  comentario: string | null;
}

/** Confere o link e devolve o chamado; null se o link não vale. */
export async function conferirLink(token: string): Promise<ChamadoParaAvaliar | null> {
  const [chamadoId, assinatura] = token.split(".");
  if (!chamadoId || !assinatura || !UUID.test(chamadoId)) return null;

  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const admin = getSupabaseAdmin();
  const { data: c } = await admin
    .from("chamados")
    .select("id, tenant_id, codigo, titulo, status, solicitante_id")
    .eq("id", chamadoId)
    .is("excluido_em", null)
    .maybeSingle();
  if (!c) return null;

  const esperado = Buffer.from(assinar(c.id as string, c.solicitante_id as string));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;

  const [{ data: a }, { data: t }] = await Promise.all([
    admin
      .from("chamado_avaliacoes")
      .select("nota, comentario")
      .eq("tenant_id", c.tenant_id as string)
      .eq("chamado_id", c.id as string)
      .maybeSingle(),
    admin
      .from("tenants")
      .select("nome")
      .eq("id", c.tenant_id as string)
      .maybeSingle(),
  ]);
  const empresa = (t?.nome as string | undefined) ?? "";
  return {
    chamadoId: c.id as string,
    solicitanteId: c.solicitante_id as string,
    codigo: c.codigo as string,
    titulo: c.titulo as string,
    empresa,
    status: c.status as string,
    nota: (a?.nota as number | undefined) ?? null,
    comentario: (a?.comentario as string | null | undefined) ?? null,
  };
}
