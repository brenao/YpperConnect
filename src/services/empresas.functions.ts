import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { documentoValido } from "@/lib/documento";

/** Server functions do cadastro de empresas (operadores da plataforma). */

async function ctx() {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  return getUsuarioAtual();
}

async function repo() {
  return import("@/repositories/empresas.repo");
}

export const listarEmpresasFn = createServerFn({ method: "GET" }).handler(async () =>
  (await repo()).listarEmpresas(await ctx()),
);

export const criarEmpresaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        nome: z.string().trim().min(2, "Informe o nome da empresa"),
        slug: z.string().trim().toLowerCase(),
        cnpj: z.string().trim().refine(documentoValido, "CNPJ ou CPF inválido"),
        adminNome: z.string().trim().min(2, "Informe o nome do administrador"),
        adminEmail: z.string().trim().toLowerCase().email("E-mail do administrador inválido"),
      })
      .parse(d),
  )
  .handler(async ({ data }) => (await repo()).criarEmpresa(await ctx(), data));

export const reenviarAcessoEmpresaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => ({
    enviados: await (await repo()).reenviarAcesso(await ctx(), data.id),
  }));

export const usuariosEmpresaFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => (await repo()).usuariosEmpresa(await ctx(), data.id));

export const reenviarConviteUsuarioFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ tenantId: z.string(), usuarioId: z.string() }).parse(d))
  .handler(async ({ data }) => ({
    email: await (await repo()).reenviarConviteUsuario(await ctx(), data.tenantId, data.usuarioId),
  }));

export const atualizarEmpresaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        id: z.string(),
        nome: z.string().trim().min(2, "Informe o nome da empresa"),
        cnpj: z.string().trim().refine(documentoValido, "CNPJ ou CPF inválido"),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await (
      await repo()
    ).atualizarEmpresa(await ctx(), data.id, { nome: data.nome, cnpj: data.cnpj });
    return { ok: true };
  });

export const resumoEmpresaFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => (await repo()).resumoEmpresa(await ctx(), data.id));

export const excluirEmpresaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string(), confirmacao: z.string() }).parse(d))
  .handler(async ({ data }) => {
    await (await repo()).excluirEmpresa(await ctx(), data.id, data.confirmacao);
    return { ok: true };
  });

export const perfisEmpresaFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ tenantId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => (await repo()).perfisEmpresa(await ctx(), data.tenantId));

export const definirAcessoUsuarioFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        tenantId: z.string().uuid(),
        usuarioId: z.string().uuid(),
        admin: z.boolean(),
        perfilId: z.string().uuid().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => (await repo()).definirAcessoUsuario(await ctx(), data));
