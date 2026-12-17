import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Segurança da empresa: exigir verificação em duas etapas. Só administrador. */

export const segurancaEmpresaFn = createServerFn({ method: "GET" }).handler(async () => {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const ctx = await getUsuarioAtual();
  const sb = getSupabaseServerClient();
  const [exige, membros] = await Promise.all([
    sb.rpc("empresa_exige_2fa", { p_tenant: ctx.tenantId }),
    sb.rpc("situacao_2fa_membros", { p_tenant: ctx.tenantId }),
  ]);
  if (membros.error) {
    throw new Error(membros.error.code === "42501" ? "Só administradores." : membros.error.message);
  }
  return {
    exigir: exige.data === true,
    membros: (
      (membros.data ?? []) as {
        usuario_id: string;
        nome: string;
        email: string | null;
        ativo_2fa: boolean;
      }[]
    ).map((m) => ({ id: m.usuario_id, nome: m.nome, email: m.email, ativo: m.ativo_2fa })),
  };
});

export const definirExigir2faFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ exigir: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    const { getUsuarioAtual, estadoDuasEtapas } = await import("@/services/current-user.server");
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    const ctx = await getUsuarioAtual();
    // Quem liga a exigência precisa já ter ativado: senão trancaria a si mesmo.
    if (data.exigir && (await estadoDuasEtapas()).fatores.length === 0) {
      throw new Error(
        "Ative a verificação em duas etapas na sua conta antes de exigir dos outros.",
      );
    }
    const { error } = await getSupabaseServerClient().rpc("definir_exigir_2fa", {
      p_tenant: ctx.tenantId,
      p_exigir: data.exigir,
    });
    if (error) throw new Error(error.code === "42501" ? "Só administradores." : error.message);
    return { ok: true };
  });

/**
 * Último acesso de cada membro da empresa (Administração › Usuários) e quem
 * ainda está com o convite pendente (nunca entrou nem criou senha). Só administrador.
 */
export const acessosUsuariosFn = createServerFn({ method: "GET" }).handler(async () => {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const ctx = await getUsuarioAtual();
  const { data, error } = await getSupabaseServerClient().rpc("acessos_usuarios", {
    p_tenant: ctx.tenantId,
  });
  if (error) throw new Error(error.code === "42501" ? "Só administradores." : error.message);
  const acessos: Record<string, string | null> = {};
  const pendentes: string[] = [];
  for (const r of (data ?? []) as {
    usuario_id: string;
    ultimo_acesso: string | null;
    convite_pendente: boolean | null;
  }[]) {
    acessos[r.usuario_id] = r.ultimo_acesso;
    if (r.convite_pendente) pendentes.push(r.usuario_id);
  }
  return { acessos, pendentes };
});
