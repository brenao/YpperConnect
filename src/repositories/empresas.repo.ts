import { getSupabaseServerClient } from "@/integrations/supabase/server";
import { ErroDominio } from "./tipos";
import { documentoValido, somenteDigitos } from "@/lib/documento";
import type { ContextoUsuario } from "@/services/current-user.server";

/**
 * Cadastro de empresas (tenants). SOMENTE SERVIDOR.
 *
 * Só operadores da plataforma. A checagem aqui dá a mensagem certa; quem
 * garante de fato é o banco (as funções recusam quem não é operador).
 */

export interface Empresa {
  id: string;
  nome: string;
  slug: string;
  cnpj: string | null;
  criadoEm: string;
  usuarios: number;
  chamados: number;
  /** Entrada mais recente entre os usuários ativos (null = ninguém entrou). */
  ultimoAcesso: string | null;
  /** Quantos usuários ativos já entraram alguma vez. */
  usuariosAcessaram: number;
}

export interface ResumoEmpresa {
  nome: string;
  slug: string;
  usuarios: number;
  sistemas: number;
  chamados: number;
  projetos: number;
}

function exigirOperador(ctx: ContextoUsuario): void {
  if (!ctx.adminPlataforma) throw new ErroDominio("Somente operadores da plataforma.");
}

function falha(erro: { code?: string; message: string }): never {
  if (erro.code === "23505" || erro.code === "22023") throw new ErroDominio(erro.message);
  if (erro.code === "42501") throw new ErroDominio("Somente operadores da plataforma.");
  if (erro.code === "P0002") throw new ErroDominio("Empresa não encontrada.");
  throw new Error(erro.message);
}

export async function listarEmpresas(ctx: ContextoUsuario): Promise<Empresa[]> {
  exigirOperador(ctx);
  const { data, error } = await getSupabaseServerClient().rpc("listar_empresas");
  if (error) falha(error);
  return ((data ?? []) as Record<string, unknown>[]).map((e) => ({
    id: e["id"] as string,
    nome: e["nome"] as string,
    slug: e["slug"] as string,
    cnpj: (e["cnpj"] as string | null) ?? null,
    criadoEm: e["criado_em"] as string,
    usuarios: Number(e["usuarios"]),
    chamados: Number(e["chamados"]),
    ultimoAcesso: (e["ultimo_acesso"] as string | null) ?? null,
    usuariosAcessaram: Number(e["usuarios_acessaram"] ?? 0),
  }));
}

/** Identificador da empresa (uso interno): minúsculas, números e hífen, de 3 a 50 caracteres. */
export function validarSlug(slug: string): void {
  if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slug)) {
    throw new ErroDominio(
      "Identificador inválido: use de 3 a 50 caracteres, só letras minúsculas, números e hífen.",
    );
  }
}

/**
 * Cria a empresa com o primeiro administrador. Devolve o link de convite
 * dele (ou nenhum, se ele já tem conta e já entrou alguma vez).
 */
export async function criarEmpresa(
  ctx: ContextoUsuario,
  d: { nome: string; slug: string; cnpj: string; adminNome: string; adminEmail: string },
): Promise<{ id: string; link: string | null; emailEnviado: boolean }> {
  exigirOperador(ctx);
  if (d.nome.trim().length < 2) throw new ErroDominio("Informe o nome da empresa");
  const slug = d.slug.trim().toLowerCase();
  validarSlug(slug);
  const cnpj = somenteDigitos(d.cnpj);
  if (!documentoValido(cnpj)) throw new ErroDominio("CNPJ ou CPF inválido.");

  // Antes de criar a conta de login: CNPJ já usado não deixa conta solta.
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const { count } = await getSupabaseAdmin()
    .from("tenants")
    .select("id", { count: "exact", head: true })
    .eq("cnpj", cnpj)
    .is("excluido_em", null);
  if (count) throw new ErroDominio("Já existe uma empresa com este CNPJ/CPF.");

  const { prepararConta } = await import("./usuarios.repo");
  const conta = await prepararConta(d.adminEmail, d.adminNome);

  const { data, error } = await getSupabaseServerClient().rpc("criar_empresa", {
    p_nome: d.nome.trim(),
    p_slug: slug,
    p_admin: conta.id,
    p_cnpj: cnpj,
  });
  if (error) falha(error);

  // O administrador recebe o acesso por e-mail. Falha no envio não desfaz
  // a empresa: o link também volta para a tela e há "Reenviar acesso".
  let emailEnviado = true;
  try {
    const { enviarEmailAcesso } = await import("@/services/acesso.server");
    await enviarEmailAcesso({
      tenantId: data as string,
      empresa: d.nome.trim(),
      usuarioId: conta.id,
      email: d.adminEmail,
      nome: d.adminNome,
      link: conta.link,
    });
  } catch (e) {
    emailEnviado = false;
    console.error("Falha ao enviar o acesso do administrador", e);
  }
  return { id: data as string, link: conta.link, emailEnviado };
}

/**
 * Reenvia o acesso aos administradores ativos da empresa. Quem nunca
 * entrou recebe um link novo para criar a senha; quem já entrou recebe
 * o endereço de login.
 */
export async function reenviarAcesso(ctx: ContextoUsuario, tenantId: string): Promise<string[]> {
  exigirOperador(ctx);
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const sb = getSupabaseAdmin();

  const t = await sb.from("tenants").select("nome").eq("id", tenantId).maybeSingle();
  if (t.error) throw new Error(t.error.message);
  if (!t.data) throw new ErroDominio("Empresa não encontrada.");

  const m = await sb
    .from("tenant_membros")
    .select("usuario_id")
    .eq("tenant_id", tenantId)
    .eq("admin", true)
    .eq("ativo", true);
  if (m.error) throw new Error(m.error.message);
  const ids = (m.data ?? []).map((x) => x.usuario_id as string);
  if (ids.length === 0) throw new ErroDominio("A empresa não tem administrador ativo.");

  const u = await sb.from("usuarios").select("id, nome, email").in("id", ids).eq("ativo", true);
  if (u.error) throw new Error(u.error.message);

  const { prepararConta } = await import("./usuarios.repo");
  const { enviarEmailAcesso } = await import("@/services/acesso.server");
  const enviados: string[] = [];
  for (const p of u.data ?? []) {
    if (!p.email) continue;
    const conta = await prepararConta(p.email as string, p.nome as string);
    await enviarEmailAcesso({
      tenantId,
      empresa: t.data.nome as string,
      usuarioId: p.id as string,
      email: p.email as string,
      nome: p.nome as string,
      link: conta.link,
    });
    enviados.push(p.email as string);
  }
  if (enviados.length === 0) throw new ErroDominio("Nenhum administrador com e-mail cadastrado.");
  return enviados;
}

export async function resumoEmpresa(ctx: ContextoUsuario, id: string): Promise<ResumoEmpresa> {
  exigirOperador(ctx);
  const { data, error } = await getSupabaseServerClient()
    .rpc("resumo_empresa", { p_id: id })
    .single();
  if (error) falha(error);
  const r = data as Record<string, unknown>;
  return {
    nome: r["nome"] as string,
    slug: r["slug"] as string,
    usuarios: Number(r["usuarios"]),
    sistemas: Number(r["sistemas"]),
    chamados: Number(r["chamados"]),
    projetos: Number(r["projetos"]),
  };
}

export interface UsuarioEmpresa {
  id: string;
  nome: string;
  email: string | null;
  admin: boolean;
  ativo: boolean;
  ultimoAcesso: string | null;
  /** Convite enviado e ainda não confirmado (nunca entrou nem criou senha). */
  convitePendente: boolean;
  perfil: string | null;
  /** Cargo do perfil: administrador, analista, gerente_projetos, diretoria (ou null). */
  cargo: string | null;
  /** Área do perfil: ti ou negocio (ou null). */
  area: string | null;
  departamento: string | null;
  equipe: string | null;
  cadastradoEm: string;
  perfilId: string | null;
}

/** Usuários da empresa, para a tela de edição da plataforma. */
export async function usuariosEmpresa(
  ctx: ContextoUsuario,
  tenantId: string,
): Promise<UsuarioEmpresa[]> {
  exigirOperador(ctx);
  const { data, error } = await getSupabaseServerClient().rpc("usuarios_empresa_plataforma", {
    p_tenant: tenantId,
  });
  if (error) falha(error);
  return (
    (data ?? []) as {
      usuario_id: string;
      nome: string | null;
      email: string | null;
      admin: boolean;
      ativo: boolean;
      ultimo_acesso: string | null;
      convite_pendente: boolean;
      perfil: string | null;
      cargo: string | null;
      area: string | null;
      departamento: string | null;
      equipe: string | null;
      cadastrado_em: string;
      perfil_id: string | null;
    }[]
  ).map((r) => ({
    id: r.usuario_id,
    nome: r.nome ?? "",
    email: r.email ?? null,
    admin: Boolean(r.admin),
    ativo: Boolean(r.ativo),
    ultimoAcesso: r.ultimo_acesso ?? null,
    convitePendente: Boolean(r.convite_pendente),
    perfil: r.perfil ?? null,
    cargo: r.cargo ?? null,
    area: r.area ?? null,
    departamento: r.departamento ?? null,
    equipe: r.equipe ?? null,
    cadastradoEm: r.cadastrado_em,
    perfilId: r.perfil_id ?? null,
  }));
}

/** Reenvia o convite (Primeiro acesso) a um usuário que ainda não criou a senha. */
export async function reenviarConviteUsuario(
  ctx: ContextoUsuario,
  tenantId: string,
  usuarioId: string,
): Promise<string> {
  exigirOperador(ctx);
  const u = (await usuariosEmpresa(ctx, tenantId)).find((x) => x.id === usuarioId);
  if (!u) throw new ErroDominio("Esta pessoa não é usuária desta empresa.");
  if (!u.ativo) throw new ErroDominio("O usuário está inativo na empresa.");
  if (!u.email) throw new ErroDominio("Este usuário não tem e-mail.");
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const t = await getSupabaseAdmin()
    .from("tenants")
    .select("nome")
    .eq("id", tenantId)
    .maybeSingle();
  if (t.error) throw new Error(t.error.message);
  if (!t.data) throw new ErroDominio("Empresa não encontrada.");
  const { enviarLembreteConvite } = await import("@/services/convite.server");
  await enviarLembreteConvite({
    tenantId,
    empresa: t.data.nome as string,
    usuarioId: u.id,
    nome: u.nome,
    email: u.email,
  });
  return u.email;
}

/** Nome e CNPJ. O identificador não muda (é a chave da empresa na sessão). */
export async function atualizarEmpresa(
  ctx: ContextoUsuario,
  id: string,
  d: { nome: string; cnpj: string },
): Promise<void> {
  exigirOperador(ctx);
  if (d.nome.trim().length < 2) throw new ErroDominio("Informe o nome da empresa");
  const cnpj = somenteDigitos(d.cnpj);
  if (!documentoValido(cnpj)) throw new ErroDominio("CNPJ ou CPF inválido.");
  const { error } = await getSupabaseServerClient().rpc("atualizar_empresa", {
    p_id: id,
    p_nome: d.nome.trim(),
    p_cnpj: cnpj,
  });
  if (error) falha(error);
}

/** Exclusão lógica. `confirmacao` precisa ser o identificador (slug) da empresa. */
export async function excluirEmpresa(
  ctx: ContextoUsuario,
  id: string,
  confirmacao: string,
): Promise<void> {
  exigirOperador(ctx);
  if (id === ctx.tenantId) {
    throw new ErroDominio("Você está trabalhando nesta empresa agora. Troque de empresa antes.");
  }
  const { error } = await getSupabaseServerClient().rpc("excluir_empresa", {
    p_id: id,
    p_confirmacao: confirmacao,
  });
  if (error) {
    if (error.message.includes("Confirmacao")) {
      throw new ErroDominio("A confirmação não confere com o identificador da empresa.");
    }
    falha(error);
  }
}

export interface PerfilEmpresa {
  id: string;
  nome: string;
  cargo: string | null;
  area: string | null;
}

/** Perfis de acesso de uma empresa (operador). */
export async function perfisEmpresa(
  ctx: ContextoUsuario,
  tenantId: string,
): Promise<PerfilEmpresa[]> {
  exigirOperador(ctx);
  const { data, error } = await getSupabaseServerClient().rpc("perfis_empresa_plataforma", {
    p_tenant: tenantId,
  });
  if (error) falha(error);
  return (
    (data ?? []) as { id: string; nome: string; cargo: string | null; area: string | null }[]
  ).map((p) => ({ id: p.id, nome: p.nome, cargo: p.cargo ?? null, area: p.area ?? null }));
}

/** Operador altera administrador e perfil de um usuário (fica na auditoria). */
export async function definirAcessoUsuario(
  ctx: ContextoUsuario,
  d: { tenantId: string; usuarioId: string; admin: boolean; perfilId: string | null },
): Promise<void> {
  exigirOperador(ctx);
  const { error } = await getSupabaseServerClient().rpc("plataforma_definir_acesso", {
    p_tenant: d.tenantId,
    p_usuario: d.usuarioId,
    p_admin: d.admin,
    p_perfil: d.perfilId,
  });
  if (error) falha(error);
}
