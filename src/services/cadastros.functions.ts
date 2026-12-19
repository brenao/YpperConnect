import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { VALORES_CARGO } from "@/models/cargos";

/**
 * Server functions dos cadastros: leitura e escrita de catálogo,
 * sistemas, categorias, equipes, usuários e perfis.
 *
 * Os repositórios são importados dinamicamente dentro do handler para
 * o driver pg nunca entrar no bundle do navegador.
 */

const ESCOPOS = ["chamado", "servico", "artigo", "sistema"] as const;
const TIPOS = ["incidente", "requisicao", "melhoria", "problema", "tarefa"] as const;
const CRITICIDADES = ["alta", "media", "baixa"] as const;

async function ctx() {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  return getUsuarioAtual();
}

// ------------------------------------------------------------------ leitura

export const usuarioAtualFn = createServerFn({ method: "GET" }).handler(async () => ctx());

export const listarEquipesFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarEquipes } = await import("@/repositories/equipes.repo");
  return listarEquipes(false);
});

export const listarUsuariosFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarUsuarios } = await import("@/repositories/usuarios.repo");
  return listarUsuarios(false);
});

/** Somente quem pode receber atribuição de chamado: usuários com equipe. */
export const listarAtendentesFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarAtendentes } = await import("@/repositories/usuarios.repo");
  return listarAtendentes();
});

export const listarPerfisFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarPerfis } = await import("@/repositories/perfis.repo");
  return listarPerfis();
});

export const listarServicosFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarServicos } = await import("@/repositories/catalogo.repo");
  return listarServicos();
});

/** Inclui inativos: a tela de catálogo precisa mostrar e reativar. */
export const listarServicosAdminFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarServicos } = await import("@/repositories/catalogo.repo");
  return listarServicos(false);
});

export const listarSistemasFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarSistemas } = await import("@/repositories/catalogo.repo");
  return listarSistemas();
});

export const listarSistemasAdminFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarSistemas } = await import("@/repositories/catalogo.repo");
  return listarSistemas(false);
});

export const listarCategoriasFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ escopo: z.enum(ESCOPOS).optional() }).parse(d ?? {}))
  .handler(async ({ data }) => {
    const { listarCategorias } = await import("@/repositories/catalogo.repo");
    return listarCategorias(data.escopo);
  });

// ------------------------------------------------------------------ serviços

const ServicoSchema = z.object({
  nome: z.string().min(3).max(200),
  categoriaId: z.string().nullable().optional(),
  descricao: z.string().max(1000).nullable().optional(),
  tipoPadrao: z.enum(TIPOS),
  slaHoras: z.number().int().positive().max(9999),
  equipeId: z.string().nullable().optional(),
});

export type ServicoInput = z.infer<typeof ServicoSchema>;

export const criarServicoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => ServicoSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarServico } = await import("@/repositories/catalogo.repo");
    return { id: await criarServico(await ctx(), data) };
  });

const ServicoUpdateSchema = ServicoSchema.extend({ id: z.string() });
export type ServicoUpdateInput = z.infer<typeof ServicoUpdateSchema>;

export const atualizarServicoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => ServicoUpdateSchema.parse(d))
  .handler(async ({ data }) => {
    const { atualizarServico } = await import("@/repositories/catalogo.repo");
    const { id, ...dados } = data;
    await atualizarServico(await ctx(), id, dados);
    return { ok: true };
  });

const AtivoSchema = z.object({ id: z.string(), ativo: z.boolean() });
export type AtivoInput = z.infer<typeof AtivoSchema>;

export const definirServicoAtivoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => AtivoSchema.parse(d))
  .handler(async ({ data }) => {
    const { definirServicoAtivo } = await import("@/repositories/catalogo.repo");
    await definirServicoAtivo(await ctx(), data.id, data.ativo);
    return { ok: true };
  });

// ------------------------------------------------------------------ sistemas

const SistemaSchema = z.object({
  nome: z.string().min(2).max(200),
  tipo: z.enum(["aplicacao", "infraestrutura"]).optional(),
  descricao: z.string().max(1000).nullable().optional(),
  categoriaId: z.string().nullable().optional(),
  criticidade: z.enum(CRITICIDADES),
  equipeId: z.string().nullable().optional(),
  responsavelId: z.string().nullable().optional(),
  atribuicaoId: z.string().nullable().optional(),
});

export type SistemaInput = z.infer<typeof SistemaSchema>;

export const criarSistemaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => SistemaSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarSistema } = await import("@/repositories/catalogo.repo");
    return { id: await criarSistema(await ctx(), data) };
  });

const SistemaUpdateSchema = SistemaSchema.extend({ id: z.string() });
export type SistemaUpdateInput = z.infer<typeof SistemaUpdateSchema>;

export const atualizarSistemaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => SistemaUpdateSchema.parse(d))
  .handler(async ({ data }) => {
    const { atualizarSistema } = await import("@/repositories/catalogo.repo");
    const { id, ...dados } = data;
    await atualizarSistema(await ctx(), id, dados);
    return { ok: true };
  });

export const definirSistemaAtivoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => AtivoSchema.parse(d))
  .handler(async ({ data }) => {
    const { definirSistemaAtivo } = await import("@/repositories/catalogo.repo");
    await definirSistemaAtivo(await ctx(), data.id, data.ativo);
    return { ok: true };
  });

/** Chamados e projetos vinculados, mostrados antes de confirmar a exclusão. */
export const vinculosSistemaFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { vinculosSistema } = await import("@/repositories/catalogo.repo");
    return vinculosSistema(await ctx(), data.id);
  });

/** Exclui sistema (exclusão lógica, depois da confirmação do usuário). */
export const excluirSistemaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { excluirSistema } = await import("@/repositories/catalogo.repo");
    await excluirSistema(await ctx(), data.id);
    return { ok: true };
  });

// ---------------------------------------------------------------- categorias

const CategoriaSchema = z.object({
  nome: z.string().min(2).max(120),
  escopo: z.enum(ESCOPOS),
});

export type CategoriaInput = z.infer<typeof CategoriaSchema>;

export const criarCategoriaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => CategoriaSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarCategoria } = await import("@/repositories/catalogo.repo");
    return { id: await criarCategoria(await ctx(), data) };
  });

// ------------------------------------------------------------------ equipes

const EquipeSchema = z.object({ nome: z.string().min(2).max(120) });
export type EquipeInput = z.infer<typeof EquipeSchema>;

export const criarEquipeFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => EquipeSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarEquipe } = await import("@/repositories/equipes.repo");
    const id = crypto.randomUUID();
    await criarEquipe(await ctx(), { id, nome: data.nome });
    return { id };
  });

// ------------------------------------------------------------ departamentos

export const listarDepartamentosFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarDepartamentos } = await import("@/repositories/departamentos.repo");
  return listarDepartamentos(await ctx());
});

const DepartamentoSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome").max(80),
  ti: z.boolean(),
});
export type DepartamentoInput = z.infer<typeof DepartamentoSchema>;

export const criarDepartamentoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => DepartamentoSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarDepartamento } = await import("@/repositories/departamentos.repo");
    return { id: await criarDepartamento(await ctx(), data) };
  });

const DepartamentoUpdateSchema = DepartamentoSchema.partial().extend({ id: z.string() });
export type DepartamentoUpdateInput = z.infer<typeof DepartamentoUpdateSchema>;

export const atualizarDepartamentoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => DepartamentoUpdateSchema.parse(d))
  .handler(async ({ data }) => {
    const { atualizarDepartamento } = await import("@/repositories/departamentos.repo");
    const { id, ...dados } = data;
    await atualizarDepartamento(await ctx(), id, dados);
    return { ok: true };
  });

export const definirDepartamentoAtivoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => AtivoSchema.parse(d))
  .handler(async ({ data }) => {
    const { definirDepartamentoAtivo } = await import("@/repositories/departamentos.repo");
    await definirDepartamentoAtivo(await ctx(), data.id, data.ativo);
    return { ok: true };
  });

export const vinculosDepartamentoFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { vinculosDepartamento } = await import("@/repositories/departamentos.repo");
    return { pessoas: await vinculosDepartamento(await ctx(), data.id) };
  });

/** Exclusão lógica, depois da confirmação na tela. */
export const excluirDepartamentoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { excluirDepartamento } = await import("@/repositories/departamentos.repo");
    await excluirDepartamento(await ctx(), data.id);
    return { ok: true };
  });

// ----------------------------------------------------------------- usuários

// O login é o e-mail. O perfil sai da combinação departamento + cargo.
const UsuarioSchema = z.object({
  nome: z.string().min(3).max(200),
  email: z.string().email().max(320),
  departamentoId: z.string().uuid("Escolha o departamento"),
  cargo: z.enum(VALORES_CARGO),
  equipeId: z.string().nullable().optional(),
  admin: z.boolean().optional(),
});

export type UsuarioInput = z.infer<typeof UsuarioSchema>;

export const criarUsuarioFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => UsuarioSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarUsuario } = await import("@/repositories/usuarios.repo");
    const c = await ctx();
    // Devolve o link de convite: sem AD, é assim que a pessoa cria a senha.
    const r = await criarUsuario(c, { id: crypto.randomUUID(), ...data });

    // Convite também por e-mail. Se o envio falhar, o cadastro vale do
    // mesmo jeito: a tela avisa e o link continua disponível para copiar.
    let emailEnviado = false;
    try {
      const { enviarConvite } = await import("@/services/convite.server");
      await enviarConvite(c, { id: r.id, nome: data.nome, email: data.email, link: r.link });
      emailEnviado = true;
    } catch (e) {
      console.error("Convite por e-mail ficou na fila para nova tentativa:", e);
    }
    return { ...r, emailEnviado, email: data.email.trim().toLowerCase() };
  });

// perfilId: atribuição direta pela tela Perfis de acesso.
const UsuarioUpdateSchema = UsuarioSchema.partial().extend({
  id: z.string(),
  perfilId: z.string().nullable().optional(),
});
export type UsuarioUpdateInput = z.infer<typeof UsuarioUpdateSchema>;

export const atualizarUsuarioFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => UsuarioUpdateSchema.parse(d))
  .handler(async ({ data }) => {
    const { atualizarUsuario } = await import("@/repositories/usuarios.repo");
    const { id, ...dados } = data;
    await atualizarUsuario(await ctx(), id, dados);
    return { ok: true };
  });

export const definirUsuarioAtivoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => AtivoSchema.parse(d))
  .handler(async ({ data }) => {
    const { definirUsuarioAtivo } = await import("@/repositories/usuarios.repo");
    await definirUsuarioAtivo(await ctx(), data.id, data.ativo);
    return { ok: true };
  });

/** Link de acesso avulso: primeiro acesso ou senha esquecida. */
export const gerarLinkAcessoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { gerarLinkDeAcesso } = await import("@/repositories/usuarios.repo");
    return { link: await gerarLinkDeAcesso(await ctx(), data.id) };
  });

/** Reenvia o convite a quem ainda não confirmou (nunca entrou nem criou senha). */
export const reenviarConviteFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { buscarUsuario } = await import("@/repositories/usuarios.repo");
    const { ErroDominio } = await import("@/repositories/tipos");
    const c = await ctx();
    if (!c.admin) throw new ErroDominio("Somente administradores podem reenviar convites");
    const u = await buscarUsuario(data.id);
    if (!u) throw new ErroDominio("Esta pessoa não é usuária desta empresa.");
    if (!u.ativo) throw new ErroDominio("Reative o usuário antes de reenviar o convite.");
    if (!u.email) throw new ErroDominio("Este usuário não tem e-mail.");
    const { enviarLembreteConvite } = await import("@/services/convite.server");
    await enviarLembreteConvite({
      tenantId: c.tenantId,
      empresa: c.tenantNome,
      usuarioId: u.id,
      nome: u.nome,
      email: u.email,
    });
    return { email: u.email };
  });

// ------------------------------------------------------------------- perfis

const PermissoesSchema = z.object({
  perfilId: z.string(),
  modulos: z.array(z.string()).max(50),
  funcionalidades: z.array(z.string()).max(50),
});

export type PermissoesInput = z.infer<typeof PermissoesSchema>;

export const salvarPermissoesFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => PermissoesSchema.parse(d))
  .handler(async ({ data }) => {
    const { salvarPermissoes } = await import("@/repositories/perfis.repo");
    await salvarPermissoes(await ctx(), data.perfilId, data.modulos, data.funcionalidades);
    return { ok: true };
  });

// --------------------------------------------------------- perfis (escrita)

const PerfilSchema = z.object({
  nome: z.string().min(3).max(120),
  descricao: z.string().max(500).nullable().optional(),
});

export type PerfilInput = z.infer<typeof PerfilSchema>;

export const criarPerfilFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => PerfilSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarPerfil } = await import("@/repositories/perfis.repo");
    return { id: await criarPerfil(await ctx(), data) };
  });

const PerfilUpdateSchema = z.object({
  id: z.string(),
  nome: z.string().min(3).max(120).optional(),
  descricao: z.string().max(500).nullable().optional(),
  ativo: z.boolean().optional(),
});

export type PerfilUpdateInput = z.infer<typeof PerfilUpdateSchema>;

export const atualizarPerfilFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => PerfilUpdateSchema.parse(d))
  .handler(async ({ data }) => {
    const { atualizarPerfil } = await import("@/repositories/perfis.repo");
    const { id, ...dados } = data;
    await atualizarPerfil(await ctx(), id, dados);
    return { ok: true };
  });

export const desativarPerfilFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { desativarPerfil } = await import("@/repositories/perfis.repo");
    await desativarPerfil(await ctx(), data.id);
    return { ok: true };
  });

// ------------------------------------------------------------ notificações

export const listarNotificacoesFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarNotificacoes, contarPorStatus } = await import("@/repositories/notificacoes.repo");
  const [lista, contagem] = await Promise.all([listarNotificacoes(100), contarPorStatus()]);
  return { lista, contagem };
});

// ------------------------------------------------------- fila de e-mail

export const processarFilaEmailFn = createServerFn({ method: "POST" }).handler(async () => {
  const c = await ctx();
  if (!c.admin) throw new Error("Somente administradores podem processar a fila");
  const { processarFila } = await import("@/services/notificacoes.server");
  return processarFila();
});

/**
 * Gera os lembretes de projeto e despacha a fila, na ordem.
 *
 * É a mesma rotina que o cron chama; existe aqui como botão para o
 * administrador conseguir rodar sob demanda e ver o resultado.
 */
export const executarRotinasFn = createServerFn({ method: "POST" }).handler(async () => {
  const c = await ctx();
  if (!c.admin) throw new Error("Somente administradores podem executar as rotinas");

  const { gerarLembretesProjeto } = await import("@/services/lembretes.server");
  const { processarFila } = await import("@/services/notificacoes.server");

  const lembretes = await gerarLembretesProjeto();
  const fila = await processarFila();
  return { lembretes, fila };
});

export const testarSmtpFn = createServerFn({ method: "POST" }).handler(async () => {
  const c = await ctx();
  if (!c.admin) throw new Error("Somente administradores podem testar o SMTP");
  const { testarConexao } = await import("@/services/notificacoes.server");
  await testarConexao();
  return { ok: true };
});

// ------------------------------------------------- permissões do usuário

/**
 * Menus que o administrador enxerga sempre, independentemente do perfil.
 *
 * São as duas telas que devolvem o controle: é por elas que se conserta
 * um perfil mal configurado e se atribui perfil a alguém. Sem esta
 * garantia, um administrador cujo perfil não inclui "Perfis de acesso"
 * ficaria sem caminho para corrigir o próprio erro — e a única saída
 * seria um UPDATE direto no banco.
 *
 * A trava fica aqui, na leitura, e não no formulário de perfis. Travar o
 * formulário protegeria apenas o perfil que está sendo editado naquele
 * momento; não protege o administrador que caiu num perfil já existente
 * sem a chave, nem o que está sem perfil nenhum.
 */
// A Visão diretoria entra para o administrador: os dados dela já são
// liberados a ele (ctx.admin), e o item sumia do menu quando o perfil
// não tinha a tela marcada.
const MODULOS_SEMPRE_DO_ADMIN = ["/administracao", "/permissoes", "/diretoria"];

/**
 * Módulos e funcionalidades do perfil do usuário atual.
 *
 * Substitui o `canAccess` do store antigo, que lia papel do
 * localStorage.
 *
 * O administrador passou a seguir o próprio perfil, como todo mundo.
 * Antes ele recebia a união dos módulos de todos os perfis, o que
 * tornava impossível testar uma configuração: quem desenha o perfil
 * precisa ver o resultado do que desenhou. O acréscimo acima é a única
 * exceção, e existe para não haver estado do qual não se saia.
 */
export const minhasPermissoesFn = createServerFn({ method: "GET" }).handler(async () => {
  const c = await ctx();
  const { listarPerfis } = await import("@/repositories/perfis.repo");
  const perfis = await listarPerfis();

  const meu = perfis.find((p) => p.id === c.perfilId && p.ativo);

  // A raiz entra sempre: ela é desvio para a primeira tela que a pessoa
  // pode ver, e tirá-la deixaria o endereço inicial sem destino.
  const modulos = ["/", ...(meu?.modulos ?? [])];
  if (c.admin) modulos.push(...MODULOS_SEMPRE_DO_ADMIN);

  return {
    modulos: [...new Set(modulos)],
    funcionalidades: meu?.funcionalidades ?? [],
    admin: c.admin,
  };
});
