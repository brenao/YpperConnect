import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { rotaNoModulo, SEM_PLANO, type SituacaoPlano } from "@/models/plano";

/**
 * Server functions de sessão: login, logout, troca de empresa e o
 * resumo que a interface usa para montar menu e cabeçalho.
 *
 * O módulo do servidor é importado dentro do handler para o cliente
 * Supabase e os cookies nunca entrarem no bundle do navegador.
 */

async function servidor() {
  return import("@/services/current-user.server");
}

async function souAfiliado(): Promise<boolean> {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const { data } = await getSupabaseServerClient().rpc("sou_afiliado");
  return data === true;
}

/** Como no legado (minhasPermissoesFn): o admin sempre vê estas telas. */
// A Visão diretoria entra para o administrador: os dados dela já são
// liberados a ele (ctx.admin), e o item sumia do menu quando o perfil
// não tinha a tela marcada.
const MODULOS_SEMPRE_DO_ADMIN = ["/administracao", "/permissoes", "/diretoria"];

/**
 * Resumo da sessão para a interface. Formato único (campos nulos em vez
 * de uma união de tipos) porque é o que chega tipado do outro lado da
 * serialização da server function.
 *
 * estado:
 *   anonimo     não está logado
 *   sem_tenant  logou, mas não tem vínculo com nenhuma empresa
 *   ok          logado e trabalhando numa empresa
 */
export interface SessaoResumo {
  estado: "anonimo" | "sem_tenant" | "verificar_2fa" | "cadastrar_2fa" | "ok";
  usuario: { id: string; nome: string; email: string } | null;
  tenant: { id: string; slug: string; nome: string; tipo: "interno" | "cliente" } | null;
  tenants: { id: string; slug: string; nome: string; tipo: "interno" | "cliente" }[];
  admin: boolean;
  adminPlataforma: boolean;
  modulos: string[];
  plano: SituacaoPlano;
  /** Tem portal de afiliado (independe de empresa). */
  afiliado: boolean;
}

const VAZIA: Omit<SessaoResumo, "estado" | "usuario"> = {
  tenant: null,
  tenants: [],
  admin: false,
  adminPlataforma: false,
  modulos: [],
  plano: SEM_PLANO,
  afiliado: false,
};

export const sessaoFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<SessaoResumo> => {
    const { getSessao } = await servidor();
    const sessao = await getSessao();

    if (sessao.estado === "anonimo") return { ...VAZIA, estado: "anonimo", usuario: null };
    const afiliado = await souAfiliado();
    if (sessao.estado === "verificar_2fa" || sessao.estado === "cadastrar_2fa") {
      return {
        ...VAZIA,
        estado: sessao.estado,
        usuario: { id: "", nome: sessao.nome, email: sessao.email },
      };
    }
    if (sessao.estado === "sem_tenant") {
      return {
        ...VAZIA,
        afiliado,
        estado: "sem_tenant",
        usuario: { id: "", nome: sessao.nome, email: sessao.email },
      };
    }

    const { ctx } = sessao;
    // A raiz entra sempre: sem painel inicial não há para onde ir.
    // Perfil de acesso (o que a pessoa pode) ∩ plano (o que a empresa comprou).
    const modulos = [
      ...new Set(["/", ...ctx.modulos, ...(ctx.admin ? MODULOS_SEMPRE_DO_ADMIN : [])]),
    ].filter((m) => rotaNoModulo(m, ctx.plano));

    return {
      estado: "ok",
      usuario: { id: ctx.id, nome: ctx.nome, email: ctx.email },
      tenant: {
        id: ctx.tenantId,
        slug: ctx.tenantSlug,
        nome: ctx.tenantNome,
        tipo: ctx.tipoMembro,
      },
      tenants: ctx.tenants,
      admin: ctx.admin,
      adminPlataforma: ctx.adminPlataforma,
      modulos,
      plano: ctx.plano,
      afiliado,
    };
  },
);

export const entrarFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      email: z.string().trim().toLowerCase().email("Informe um e-mail válido."),
      senha: z.string().min(1, "Informe a senha."),
    }),
  )
  .handler(async ({ data }) => {
    const { entrar } = await servidor();
    return entrar(data.email, data.senha);
  });

export const sairFn = createServerFn({ method: "POST" }).handler(async () => {
  const { sair } = await servidor();
  await sair();
  return { ok: true };
});

export const trocarTenantFn = createServerFn({ method: "POST" })
  .validator(z.object({ slug: z.string().min(1) }))
  .handler(async ({ data }) => {
    const { trocarTenant } = await servidor();
    await trocarTenant(data.slug);
    return { ok: true };
  });

export const entrarMicrosoftFn = createServerFn({ method: "POST" }).handler(async () => {
  const { iniciarLoginMicrosoft } = await servidor();
  return iniciarLoginMicrosoft();
});

export const concluirLoginExternoFn = createServerFn({ method: "POST" })
  .validator(z.object({ code: z.string().min(10).max(500) }))
  .handler(async ({ data }) => {
    const { concluirLoginExterno } = await servidor();
    return concluirLoginExterno(data.code);
  });

export const confirmarLinkFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      tokenHash: z.string().min(10),
      tipo: z.enum(["invite", "email", "recovery"]),
    }),
  )
  .handler(async ({ data }) => {
    const { confirmarLink } = await servidor();
    return confirmarLink(data.tokenHash, data.tipo);
  });

export const definirSenhaFn = createServerFn({ method: "POST" })
  .validator(z.object({ senha: z.string().min(1).max(200) }))
  .handler(async ({ data }) => {
    const { definirSenha } = await servidor();
    return definirSenha(data.senha);
  });

/** Primeiro acesso, passo 1: e-mail + CNPJ da empresa. Resposta sempre igual. */
export const primeiroAcessoCodigoFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      email: z.string().trim().toLowerCase().email("E-mail inválido"),
      cnpj: z.string().trim().min(14, "Informe o CNPJ da empresa").max(20),
    }),
  )
  .handler(async ({ data }) => {
    const { enviarCodigoPrimeiroAcesso } = await import("@/services/primeiro-acesso.server");
    await enviarCodigoPrimeiroAcesso(data.email, data.cnpj);
    return { ok: true };
  });

/** Primeiro acesso, passo 2: código do e-mail + senha forte. */
export const primeiroAcessoConcluirFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      email: z.string().trim().toLowerCase().email(),
      codigo: z
        .string()
        .trim()
        .regex(/^\d{6}$/, "O código tem 6 números."),
      senha: z.string().min(1).max(200),
    }),
  )
  .handler(async ({ data }) => {
    const { concluirPrimeiroAcesso } = await import("@/services/primeiro-acesso.server");
    return concluirPrimeiroAcesso(data.email, data.codigo, data.senha);
  });
/**
 * Esqueci minha senha. A resposta é sempre a mesma, exista a conta ou
 * não, para a tela não revelar quais e-mails têm cadastro.
 */
export const esqueciSenhaFn = createServerFn({ method: "POST" })
  .validator(z.object({ email: z.string().trim().toLowerCase().email("E-mail inválido") }))
  .handler(async ({ data }) => {
    const { solicitarRecuperacao } = await import("@/services/recuperacao.server");
    await solicitarRecuperacao(data.email);
    return { ok: true };
  });

// ------------------------------------------------------------ duas etapas

const Codigo = z.object({
  codigo: z.string().regex(/^\d{6}$/, "Digite os 6 números do aplicativo."),
});

export const estadoDuasEtapasFn = createServerFn({ method: "GET" }).handler(async () => {
  const { estadoDuasEtapas } = await servidor();
  return estadoDuasEtapas();
});

export const iniciarCadastroDuasEtapasFn = createServerFn({ method: "POST" }).handler(async () => {
  const { iniciarCadastroDuasEtapas } = await servidor();
  return iniciarCadastroDuasEtapas();
});

export const confirmarCadastroDuasEtapasFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => Codigo.extend({ fatorId: z.string().min(1).max(100) }).parse(d))
  .handler(async ({ data }) => {
    const { confirmarCadastroDuasEtapas } = await servidor();
    await confirmarCadastroDuasEtapas(data.fatorId, data.codigo);
    return { ok: true };
  });

export const verificarDuasEtapasFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => Codigo.parse(d))
  .handler(async ({ data }) => {
    const { verificarDuasEtapas } = await servidor();
    await verificarDuasEtapas(data.codigo);
    return { ok: true };
  });

export const removerDuasEtapasFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ fatorId: z.string().min(1).max(100) }).parse(d))
  .handler(async ({ data }) => {
    const { removerDuasEtapas } = await servidor();
    await removerDuasEtapas(data.fatorId);
    return { ok: true };
  });

/** A pessoa já viu (ou concluiu) a apresentação do sistema? */
export const apresentacaoFn = createServerFn({ method: "GET" }).handler(async () => {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const { data } = await getSupabaseServerClient().auth.getUser();
  const meta = (data.user?.user_metadata ?? {}) as Record<string, unknown>;
  return { vista: typeof meta["apresentacao_vista_em"] === "string" };
});

/** Marca a apresentação como vista (fica na conta: vale em qualquer aparelho). */
export const marcarApresentacaoFn = createServerFn({ method: "POST" }).handler(async () => {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const { error } = await getSupabaseServerClient().auth.updateUser({
    data: { apresentacao_vista_em: new Date().toISOString() },
  });
  if (error) throw new Error(error.message);
  return { ok: true };
});

export const gerarCodigosRecuperacaoFn = createServerFn({ method: "POST" }).handler(async () => {
  const { gerarCodigosRecuperacao } = await servidor();
  return gerarCodigosRecuperacao();
});

export const codigosRecuperacaoRestantesFn = createServerFn({ method: "GET" }).handler(async () => {
  const { codigosRecuperacaoRestantes } = await servidor();
  return codigosRecuperacaoRestantes();
});

export const usarCodigoRecuperacaoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ codigo: z.string().trim().min(10).max(20) }).parse(d))
  .handler(async ({ data }) => {
    const { usarCodigoRecuperacao } = await servidor();
    await usarCodigoRecuperacao(data.codigo);
    return { ok: true };
  });
