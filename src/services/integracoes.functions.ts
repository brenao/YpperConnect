import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ESCOPOS_API, EVENTOS_WEBHOOK } from "@/models/integracoes";

/**
 * Server functions de integrações (chaves de API e webhooks) e da
 * pesquisa de satisfação. Repositórios importados dentro do handler.
 */

async function ctx() {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  return getUsuarioAtual();
}

const id = z.string().uuid();

// ------------------------------------------------------------ chaves

export const listarChavesFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarChaves } = await import("@/repositories/integracoes.repo");
  return listarChaves(await ctx());
});

export const criarChaveFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        nome: z.string().trim().min(2, "Dê um nome à chave").max(80),
        escopos: z.array(z.enum(ESCOPOS_API)).min(1, "Escolha ao menos uma permissão"),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { criarChave } = await import("@/repositories/integracoes.repo");
    return criarChave(await ctx(), data.nome, [...new Set(data.escopos)]);
  });

export const revogarChaveFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data }) => {
    const { revogarChave } = await import("@/repositories/integracoes.repo");
    await revogarChave(await ctx(), data.id);
    return { ok: true };
  });

// ------------------------------------------------------------ webhooks

export const listarWebhooksFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarWebhooks } = await import("@/repositories/integracoes.repo");
  return listarWebhooks(await ctx());
});

export const salvarWebhookFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        id: id.nullable(),
        nome: z.string().trim().min(2, "Dê um nome ao webhook").max(80),
        url: z.string().trim().url("Endereço inválido").max(1000),
        eventos: z.array(z.enum(EVENTOS_WEBHOOK)).min(1, "Escolha ao menos um evento"),
        ativo: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { salvarWebhook } = await import("@/repositories/integracoes.repo");
    const { id: wid, ...resto } = data;
    await salvarWebhook(await ctx(), wid, { ...resto, eventos: [...new Set(resto.eventos)] });
    return { ok: true };
  });

export const excluirWebhookFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data }) => {
    const { excluirWebhook } = await import("@/repositories/integracoes.repo");
    await excluirWebhook(await ctx(), data.id);
    return { ok: true };
  });

export const trocarSegredoWebhookFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data }) => {
    const { trocarSegredoWebhook } = await import("@/repositories/integracoes.repo");
    await trocarSegredoWebhook(await ctx(), data.id);
    return { ok: true };
  });

export const testarWebhookFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data }) => {
    const c = await ctx();
    if (!c.admin) throw new Error("Só administradores testam webhooks.");
    const { testarWebhook } = await import("@/services/webhooks.server");
    return testarWebhook(c.tenantId, data.id);
  });

// ------------------------------------------------------------ satisfação

export const satisfacaoFn = createServerFn({ method: "GET" })
  .validator((d: unknown) =>
    z.object({ dias: z.number().int().min(7).max(365) }).parse(d ?? { dias: 90 }),
  )
  .handler(async ({ data }) => {
    const { indicadorSatisfacao } = await import("@/repositories/integracoes.repo");
    return indicadorSatisfacao(await ctx(), data.dias);
  });

export const avaliacaoChamadoFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data }) => {
    const { avaliacaoDoChamado } = await import("@/repositories/integracoes.repo");
    return avaliacaoDoChamado(await ctx(), data.id);
  });

const Nota = z.object({
  nota: z.number().int().min(1).max(5),
  comentario: z
    .string()
    .max(2000)
    .nullable()
    .transform((s) => (s && s.trim() ? s.trim() : null)),
});

export const avaliarChamadoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => Nota.extend({ id }).parse(d))
  .handler(async ({ data }) => {
    const { avaliarChamado } = await import("@/repositories/integracoes.repo");
    await avaliarChamado(await ctx(), data.id, data.nota, data.comentario);
    return { ok: true };
  });

// Link do e-mail: sem login. A assinatura do link é a credencial.
const Token = z.string().min(40).max(120);

export const dadosAvaliacaoLinkFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ t: Token }).parse(d))
  .handler(async ({ data }) => {
    const { conferirLink } = await import("@/services/avaliacao.server");
    const c = await conferirLink(data.t);
    if (!c) return null;
    return {
      codigo: c.codigo,
      titulo: c.titulo,
      empresa: c.empresa,
      podeAvaliar: c.status === "resolvido" || c.status === "fechado",
      nota: c.nota,
      comentario: c.comentario,
    };
  });

export const enviarAvaliacaoLinkFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => Nota.extend({ t: Token }).parse(d))
  .handler(async ({ data }) => {
    const { conferirLink } = await import("@/services/avaliacao.server");
    const c = await conferirLink(data.t);
    if (!c) throw new Error("Link inválido ou expirado.");
    const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
    const { error } = await getSupabaseAdmin().rpc("avaliar_chamado_por_link", {
      p_chamado: c.chamadoId,
      p_usuario: c.solicitanteId,
      p_nota: data.nota,
      p_comentario: data.comentario,
    });
    if (error) {
      const { traduzir } = await import("@/repositories/integracoes.repo");
      throw new Error(traduzir(error.message));
    }
    return { ok: true };
  });
