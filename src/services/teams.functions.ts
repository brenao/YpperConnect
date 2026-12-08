import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { EVENTOS_TEAMS, PRIORIDADES_TEAMS } from "@/models/teams";

/**
 * Server functions dos avisos no Teams (Administração > Notificações).
 * Só o administrador usa; o repositório e o RLS conferem de novo.
 */

async function ctx() {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  return getUsuarioAtual();
}

const CanalSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome").max(80),
  equipeId: z.string().uuid().nullable(),
  webhookUrl: z.string().trim().max(2048).optional(),
  eventos: z.array(z.enum(EVENTOS_TEAMS)).min(1, "Escolha pelo menos um evento"),
  prioridades: z.array(z.enum(PRIORIDADES_TEAMS)).nullable(),
  ativo: z.boolean(),
});
export type CanalTeamsInput = z.infer<typeof CanalSchema>;

export const listarCanaisTeamsFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarCanaisTeams } = await import("@/repositories/canais-teams.repo");
  return listarCanaisTeams(await ctx());
});

export const criarCanalTeamsFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => CanalSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarCanalTeams } = await import("@/repositories/canais-teams.repo");
    return { id: await criarCanalTeams(await ctx(), data) };
  });

export const atualizarCanalTeamsFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => CanalSchema.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { atualizarCanalTeams } = await import("@/repositories/canais-teams.repo");
    const { id, ...dados } = data;
    await atualizarCanalTeams(await ctx(), id, dados);
    return { ok: true };
  });

export const excluirCanalTeamsFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { excluirCanalTeams } = await import("@/repositories/canais-teams.repo");
    await excluirCanalTeams(await ctx(), data.id);
    return { ok: true };
  });

/** Publica um cartão de teste no canal e grava o resultado. */
export const testarCanalTeamsFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const c = await ctx();
    const { linkDoCanal } = await import("@/repositories/canais-teams.repo");
    const { publicar, mensagemDeTeste, registrarEnvio } = await import("@/services/teams.server");
    const canal = await linkDoCanal(c, data.id);
    try {
      await publicar(canal.url, mensagemDeTeste(c.tenantNome, canal.nome));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await registrarEnvio(data.id, msg).catch(() => {});
      throw new Error(msg);
    }
    await registrarEnvio(data.id, null);
    return { ok: true };
  });
