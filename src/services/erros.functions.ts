import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Registro das falhas de tela.
 *
 * A página de erro mostra um código (BO-XXXX-XXXX) para a pessoa colar no
 * chamado; aqui o código vai para o log do servidor (Vercel › Logs) junto
 * com a mensagem, a pilha e o endereço. Para achar a falha, busque o
 * código nos logs. Aberta sem login de propósito: a tela pode quebrar
 * antes de a sessão carregar. Os tamanhos são limitados.
 */
const entrada = z.object({
  codigo: z.string().regex(/^BO-[0-9A-F]{4}-[0-9A-F]{4}$/),
  mensagem: z.string().max(500),
  pilha: z.string().max(4000).optional(),
  endereco: z.string().max(500),
});

export const registrarErroTelaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => entrada.parse(d))
  .handler(async ({ data }) => {
    console.error(
      `[erro-tela] ${data.codigo}`,
      JSON.stringify({
        codigo: data.codigo,
        mensagem: data.mensagem,
        endereco: data.endereco,
        pilha: data.pilha,
        em: new Date().toISOString(),
      }),
    );
    // Grava para a busca pelo código (Plataforma › Erros). Limite global
    // por minuto: a rota é aberta e não pode virar porta de spam.
    try {
      const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
      const admin = getSupabaseAdmin();
      const { count } = await admin
        .from("erros_tela")
        .select("id", { count: "exact", head: true })
        .gte("criado_em", new Date(Date.now() - 60_000).toISOString());
      if ((count ?? 0) < 60) {
        let usuarioId: string | null = null;
        try {
          const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
          const { data: u } = await getSupabaseServerClient().auth.getUser();
          usuarioId = u.user?.id ?? null;
        } catch {
          /* sem sessão */
        }
        await admin.from("erros_tela").insert({
          codigo: data.codigo,
          mensagem: data.mensagem,
          pilha: data.pilha ?? null,
          endereco: data.endereco,
          usuario_id: usuarioId,
        });
      }
    } catch (e) {
      console.error("Falha ao gravar o erro de tela:", e);
    }
    return { ok: true };
  });

export interface ErroTela {
  id: string;
  codigo: string;
  mensagem: string;
  pilha: string | null;
  endereco: string;
  usuario: string | null;
  criadoEm: string;
}

/** Busca de falhas pelo código, mensagem ou endereço (operador). */
export const buscarErrosTelaFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ termo: z.string().trim().max(100) }).parse(d))
  .handler(async ({ data }): Promise<ErroTela[]> => {
    const { getUsuarioAtual } = await import("@/services/current-user.server");
    const ctx = await getUsuarioAtual();
    if (!ctx.adminPlataforma) throw new Error("Só operadores da plataforma.");
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    let q = getSupabaseServerClient()
      .from("erros_tela")
      .select("id, codigo, mensagem, pilha, endereco, usuario_id, criado_em")
      .order("criado_em", { ascending: false })
      .limit(100);
    const t = data.termo.replace(/[%,()]/g, "");
    if (t) {
      q = /^BO-/i.test(t)
        ? q.ilike("codigo", `${t.toUpperCase()}%`)
        : q.or(`mensagem.ilike.%${t}%,endereco.ilike.%${t}%`);
    }
    const { data: linhas, error } = await q;
    if (error) throw new Error(error.message);
    const ids = [...new Set((linhas ?? []).map((l) => l.usuario_id).filter(Boolean))] as string[];
    const nomes = new Map<string, string>();
    if (ids.length) {
      const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
      const { data: us } = await getSupabaseAdmin()
        .from("usuarios")
        .select("id, nome, email")
        .in("id", ids);
      for (const u of us ?? [])
        nomes.set(u.id as string, (u.nome as string) || (u.email as string));
    }
    return (linhas ?? []).map((l) => ({
      id: l.id as string,
      codigo: l.codigo as string,
      mensagem: l.mensagem as string,
      pilha: (l.pilha as string | null) ?? null,
      endereco: l.endereco as string,
      usuario: l.usuario_id ? (nomes.get(l.usuario_id as string) ?? null) : null,
      criadoEm: l.criado_em as string,
    }));
  });
