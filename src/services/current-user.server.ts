import { paraSituacaoPlano, type SituacaoPlano } from "@/models/plano";
import { MENSAGEM_SENHA_FRACA, senhaForte } from "@/models/senha";
import { deleteCookie, getCookie, getRequest, setCookie } from "@tanstack/react-start/server";
import { getSupabaseServerClient } from "@/integrations/supabase/server";

/**
 * Contexto de identidade da aplicação. SOMENTE SERVIDOR.
 *
 * Quem autentica é o Supabase Auth: a sessão vive em cookies httpOnly
 * gravados pelo @supabase/ssr. Aqui descobrimos QUEM é a pessoa, em QUAL
 * empresa (tenant) ela está trabalhando e O QUE pode fazer nela.
 *
 * O tenant ativo fica no cookie `bo_tenant` (slug). O cookie é só uma
 * preferência: a cada requisição ele é conferido contra os vínculos
 * reais da pessoa no banco, então trocar o valor à mão não dá acesso a
 * empresa nenhuma — o RLS barraria de qualquer jeito.
 */

/**
 * Enxerga o portfólio inteiro, em leitura (visão de diretoria).
 * Chaves de `perfil_features`, iguais às do legado.
 */
export const FEATURE_PROJETOS_DIRETORIA = "projetos.visao_diretoria";
/** Enxerga os projetos da própria equipe, em leitura. */
export const FEATURE_PROJETOS_PORTFOLIO = "projetos.portfolio";

/**
 * Enxerga os projetos da própria ÁREA, em leitura.
 *
 * A área é o departamento da pessoa na empresa, e o recorte é o departamento de
 * quem gerencia cada projeto. Soma-se à participação: quem executa
 * tarefa num projeto de outra área continua enxergando o projeto em que
 * trabalha.
 *
 * Virou permissão depois de ter sido automática. Enquanto bastava ter
 * departamento preenchido, qualquer pessoa cadastrada passava a ver a
 * área inteira — e para o analista isso é o oposto do pretendido: ele
 * trabalha nas tarefas dele, e o portfólio da área não é assunto seu.
 * Ver o que participa é o teto dele, não o piso.
 *
 * Não confundir com a de portfólio: aquela recorta por EQUIPE, que é
 * estrutura de time; esta por DEPARTAMENTO, que é estrutura da empresa.
 * Numa TI que atende a empresa inteira, as duas raramente coincidem.
 */
export const FEATURE_PROJETOS_AREA = "projetos.area";

/**
 * Vê o instrutor de cronograma no detalhe do projeto.
 *
 * Diferente das duas de cima, esta não protege dado nenhum: o painel lê
 * o que a pessoa já está vendo na tela. É preferência de uso — há quem
 * queira a leitura automática do cronograma e há quem considere ruído
 * numa tela já densa —, e por isso é ligada por perfil em vez de por
 * usuário ou por um seletor escondido.
 *
 * Fora do perfil, o painel não aparece. A migration marca a chave nos
 * perfis de sistema para que a mudança não apague um recurso que hoje
 * está em uso.
 */
export const FEATURE_PROJETOS_COACH = "projetos.coach";

export const COOKIE_TENANT = "bo_tenant";

const OPCOES_COOKIE_TENANT = {
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env["NODE_ENV"] === "production",
  maxAge: 60 * 60 * 24 * 365,
};

export interface TenantResumo {
  id: string;
  slug: string;
  nome: string;
  /** interno = equipe de quem presta o serviço; cliente = solicitante externo. */
  tipo: "interno" | "cliente";
}

export interface ContextoUsuario {
  id: string;
  nome: string;
  /** Vazio só em conta sem e-mail; mantido `string` como no legado. */
  email: string;
  admin: boolean;
  perfilId: string | null;
  equipeId: string | null;
  /**
   * Departamento da pessoa nesta empresa (tenant_membros.departamento_id).
   *
   * Entra no contexto porque a visibilidade de portfólio pode somar o
   * departamento à participação — mas só para quem tem a permissão
   * `projetos.area`. Sozinho, o campo não amplia nada.
   *
   * Nulo quando o cadastro está incompleto, e aí a pessoa fica na visão
   * de participação mesmo tendo a permissão: não há área de onde
   * ampliar.
   */
  departamentoId: string | null;
  /** Chaves de `perfil_features` do perfil do usuário. */
  funcionalidades: string[];
  /** Chaves de `perfil_modulos` do perfil do usuário. */
  modulos: string[];
  /** O que o plano contratado pela empresa libera. */
  plano: SituacaoPlano;
  /** Atalhos dos papéis de projeto, para não espalhar string mágica. */
  visaoDiretoriaProjetos: boolean;
  gestorPortfolio: boolean;
  /**
   * Enxerga o portfólio da própria área, além do que participa.
   *
   * Depende também do departamento estar preenchido: a permissão diz
   * que a pessoa PODE ver a área, e o cadastro diz QUAL área é.
   */
  verAreaProjetos: boolean;
  /**
   * Instrutor de cronograma ligado.
   *
   * O administrador vê sempre: ele é quem configura a chave, e um
   * recurso que ele não consegue enxergar é um recurso que ele não
   * consegue avaliar antes de liberar para os outros.
   */
  coachProjetos: boolean;

  // ------------------------------------------------------------------
  // Multi-empresa
  // ------------------------------------------------------------------
  /** Empresa em que a pessoa está trabalhando agora. */
  tenantId: string;
  tenantSlug: string;
  tenantNome: string;
  tipoMembro: "interno" | "cliente";
  /** Todas as empresas a que a pessoa tem acesso (para o seletor). */
  tenants: TenantResumo[];
  /** Operador da plataforma (equipe Ypper Tech). */
  adminPlataforma: boolean;
}

export type Sessao =
  | { estado: "anonimo" }
  | { estado: "sem_tenant"; nome: string; email: string }
  /** Tem verificação em duas etapas e ainda não digitou o código. */
  | { estado: "verificar_2fa"; nome: string; email: string }
  /** A empresa exige duas etapas e a pessoa ainda não ativou. */
  | { estado: "cadastrar_2fa"; nome: string; email: string }
  | { estado: "ok"; ctx: ContextoUsuario };

export class NaoAutenticadoError extends Error {
  constructor(mensagem = "Sessão expirada. Entre novamente.") {
    super(mensagem);
    this.name = "NaoAutenticadoError";
  }
}

/**
 * Uma leitura de sessão por requisição.
 *
 * Várias funções do servidor perguntam "quem é e em qual empresa?" na
 * mesma requisição — o motor de calendário, por exemplo, a cada cálculo.
 * Sem isto, cada pergunta custaria quatro idas ao Supabase. A chave é o
 * próprio objeto Request, que o WeakMap solta quando a requisição acaba.
 */
const sessaoPorRequisicao = new WeakMap<Request, Promise<Sessao>>();

/**
 * Lê a sessão sem lançar erro. Usada pelo guarda de rotas e pela tela
 * de login, que precisam distinguir "não logou" de "logou mas não tem
 * empresa".
 */
export function getSessao(): Promise<Sessao> {
  const requisicao = getRequest();
  const pronta = sessaoPorRequisicao.get(requisicao);
  if (pronta) return pronta;
  const nova = lerSessao();
  sessaoPorRequisicao.set(requisicao, nova);
  // Falha não fica guardada: a próxima pergunta tenta de novo.
  nova.catch(() => sessaoPorRequisicao.delete(requisicao));
  return nova;
}

async function lerSessao(): Promise<Sessao> {
  const supabase = getSupabaseServerClient();

  // getUser() confere o token no servidor do Auth. getSession() apenas
  // leria o cookie, que o navegador pode ter adulterado.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { estado: "anonimo" };

  // Duas etapas: com o fator cadastrado, a sessão só vale depois do
  // código (nível aal2). Até lá, nada de dados — só a tela do código.
  const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const confirmou2fa = nivel?.currentLevel === "aal2";
  if (nivel?.nextLevel === "aal2" && !confirmou2fa) {
    return { estado: "verificar_2fa", nome: user.email ?? "", email: user.email ?? "" };
  }

  const [perfil, tenantsRes, adminRes] = await Promise.all([
    supabase.from("usuarios").select("nome, email").eq("id", user.id).maybeSingle(),
    supabase.rpc("meus_tenants"),
    supabase.rpc("sou_admin_plataforma"),
  ]);

  if (tenantsRes.error) {
    throw new Error(`Falha ao carregar as empresas do usuário: ${tenantsRes.error.message}`);
  }

  const nome = (perfil.data?.nome as string | undefined) ?? user.email ?? "Usuário";
  const email = (perfil.data?.email as string | undefined) ?? user.email ?? "";
  const tenants = (tenantsRes.data ?? []) as TenantResumo[];

  if (tenants.length === 0) return { estado: "sem_tenant", nome, email };

  const preferido = getCookie(COOKIE_TENANT);
  const tenant = tenants.find((t) => t.slug === preferido) ?? tenants[0]!;
  if (tenant.slug !== preferido) setCookie(COOKIE_TENANT, tenant.slug, OPCOES_COOKIE_TENANT);

  const [acessoRes, planoRes, exigeRes] = await Promise.all([
    supabase.rpc("meu_acesso", { p_tenant: tenant.id }),
    supabase.rpc("situacao_assinatura", { p_tenant: tenant.id }),
    // Só pergunta se a empresa exige duas etapas a quem ainda não confirmou.
    confirmou2fa
      ? Promise.resolve({ data: false })
      : supabase.rpc("empresa_exige_2fa", { p_tenant: tenant.id }),
  ]);
  // Empresa que exige duas etapas: quem ainda não ativou vai para o
  // cadastro antes de qualquer outra tela.
  if (exigeRes.data === true) return { estado: "cadastrar_2fa", nome, email };
  if (acessoRes.error) {
    throw new Error(`Falha ao carregar o perfil de acesso: ${acessoRes.error.message}`);
  }
  const acesso = (acessoRes.data ?? {}) as {
    admin?: boolean;
    perfil_id?: string | null;
    equipe_id?: string | null;
    departamento_id?: string | null;
    modulos?: string[];
    funcionalidades?: string[];
  };

  const admin = acesso.admin === true;
  const funcionalidades = acesso.funcionalidades ?? [];

  return {
    estado: "ok",
    ctx: {
      id: user.id,
      nome,
      email,
      admin,
      perfilId: acesso.perfil_id ?? null,
      equipeId: acesso.equipe_id ?? null,
      departamentoId: acesso.departamento_id ?? null,
      funcionalidades,
      modulos: acesso.modulos ?? [],
      plano: paraSituacaoPlano(planoRes.data as Record<string, unknown> | null),
      visaoDiretoriaProjetos: funcionalidades.includes(FEATURE_PROJETOS_DIRETORIA),
      gestorPortfolio: funcionalidades.includes(FEATURE_PROJETOS_PORTFOLIO),
      // Admin entra sempre: ele é quem cadastra os perfis, e precisaria
      // dar a si mesmo uma permissão para enxergar o que está liberando.
      verAreaProjetos: admin || funcionalidades.includes(FEATURE_PROJETOS_AREA),
      coachProjetos: admin || funcionalidades.includes(FEATURE_PROJETOS_COACH),
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      tenantNome: tenant.nome,
      tipoMembro: tenant.tipo,
      tenants,
      adminPlataforma: adminRes.data === true,
    },
  };
}

/** Contexto obrigatório. Usado pelas server functions de negócio. */
export async function getUsuarioAtual(): Promise<ContextoUsuario> {
  const sessao = await getSessao();
  if (sessao.estado === "anonimo") throw new NaoAutenticadoError();
  if (sessao.estado === "verificar_2fa" || sessao.estado === "cadastrar_2fa") {
    throw new NaoAutenticadoError("Conclua a verificação em duas etapas para continuar.");
  }
  if (sessao.estado === "sem_tenant") {
    throw new Error(
      "Seu usuário não está vinculado a nenhuma empresa. Peça acesso ao administrador.",
    );
  }
  return sessao.ctx;
}

export async function entrar(email: string, senha: string): Promise<{ erro: string | null }> {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (!error) return { erro: null };
  if (error.code === "invalid_credentials") return { erro: "E-mail ou senha incorretos." };
  if (error.code === "email_not_confirmed") return { erro: "Confirme seu e-mail antes de entrar." };
  return { erro: error.message };
}

/**
 * Login com a conta Microsoft (Entra ID), pelo provedor "azure" do
 * Supabase. Devolve o endereço da Microsoft para onde o navegador vai.
 * O fluxo é PKCE: o verificador fica num cookie desta sessão e só quem
 * começou o login consegue concluí-lo em /auth/callback.
 */
export async function iniciarLoginMicrosoft(): Promise<{ url: string }> {
  const { urlDoApp } = await import("@/repositories/usuarios.repo");
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "azure",
    options: {
      redirectTo: `${urlDoApp()}/auth/callback`,
      scopes: "email",
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) {
    throw new Error(error?.message ?? "Não foi possível iniciar o login com a Microsoft.");
  }
  return { url: data.url };
}

/**
 * Volta da Microsoft: troca o código pela sessão.
 *
 * Só entra quem já tem acesso (membro de uma empresa, operador da
 * plataforma ou afiliado). Conta Microsoft sem convite sai na hora, e a
 * conta de login criada agora nesse caminho é apagada: o BeagleOne não
 * acumula cadastros de quem só clicou no botão.
 */
export async function concluirLoginExterno(code: string): Promise<{ erro: string | null }> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return {
      erro:
        error?.code === "bad_code_verifier" || error?.code === "flow_state_not_found"
          ? "O login demorou ou foi aberto em outra janela. Tente de novo."
          : (error?.message ?? "Não foi possível concluir o login."),
    };
  }

  const u = data.user;
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const admin = getSupabaseAdmin();
  const [membro, operador, afiliado] = await Promise.all([
    admin
      .from("tenant_membros")
      .select("tenant_id", { count: "exact", head: true })
      .eq("usuario_id", u.id)
      .eq("ativo", true),
    admin
      .from("plataforma_admins")
      .select("usuario_id", { count: "exact", head: true })
      .eq("usuario_id", u.id),
    admin.from("afiliados").select("id", { count: "exact", head: true }).eq("usuario_id", u.id),
  ]);
  if ((membro.count ?? 0) + (operador.count ?? 0) + (afiliado.count ?? 0) > 0) {
    return { erro: null };
  }

  await supabase.auth.signOut();
  // Conta nascida agora, só com a identidade Microsoft: apagar.
  const nova = Date.now() - Date.parse(u.created_at) < 10 * 60 * 1000;
  const soMicrosoft = (u.identities ?? []).every((i) => i.provider === "azure");
  if (nova && soMicrosoft) await admin.auth.admin.deleteUser(u.id).catch(() => {});

  return {
    erro:
      `A conta Microsoft ${u.email ?? ""} não tem acesso ao BeagleOne. ` +
      `Peça ao administrador da sua empresa um convite para este e-mail.`,
  };
}

export async function sair(): Promise<void> {
  const supabase = getSupabaseServerClient();
  await supabase.auth.signOut();
  deleteCookie(COOKIE_TENANT, { path: "/" });
}

/** Troca o tenant ativo, desde que a pessoa tenha vínculo com ele. */
export async function trocarTenant(slug: string): Promise<void> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase.rpc("meus_tenants");
  if (error) throw new Error(error.message);
  const existe = ((data ?? []) as TenantResumo[]).some((t) => t.slug === slug);
  if (!existe) throw new Error("Você não tem acesso a esta empresa.");
  setCookie(COOKIE_TENANT, slug, OPCOES_COOKIE_TENANT);
}

/**
 * Troca o token do link (convite ou acesso) por uma sessão.
 * O link leva token_hash, e não a sessão pronta: assim ele só vale uma
 * vez e expira, e quem abre o e-mail não recebe cookie nenhum sem clicar.
 */
export async function confirmarLink(
  tokenHash: string,
  tipo: "invite" | "email" | "recovery",
): Promise<{ erro: string | null }> {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: tipo });
  if (!error) return { erro: null };
  if (error.code === "otp_expired") {
    return {
      erro: "Este link expirou ou já foi usado. Peça um link novo: ele chega no seu e-mail em instantes.",
    };
  }
  console.error("[confirmar-link]", error.code, error.message);
  return {
    erro: "Este link não é mais válido. Peça um link novo: ele chega no seu e-mail em instantes.",
  };
}

export async function definirSenha(senha: string): Promise<{ erro: string | null }> {
  const supabase = getSupabaseServerClient();
  // Senha forte: a mesma regra da tela (src/models/senha.ts).
  const { data: eu } = await supabase.auth.getUser();
  if (!senhaForte(senha, eu.user?.email ?? "")) return { erro: MENSAGEM_SENHA_FRACA };
  const { error } = await supabase.auth.updateUser({ password: senha });
  if (!error) {
    // Senha nova encerra as outras sessões abertas (outro aparelho, ou
    // quem tenha usado a senha antiga); a atual continua.
    await supabase.auth.signOut({ scope: "others" });
    return { erro: null };
  }
  if (error.code === "same_password") return { erro: null };
  if (error.code === "weak_password") return { erro: MENSAGEM_SENHA_FRACA };
  return { erro: error.message };
}

// ------------------------------------------------------------ duas etapas

export interface FatorTotp {
  id: string;
  nome: string;
  criadoEm: string;
}

/** Situação das duas etapas da pessoa logada. */
export async function estadoDuasEtapas(): Promise<{
  fatores: FatorTotp[];
  confirmado: boolean;
  exigido: boolean;
}> {
  const supabase = getSupabaseServerClient();
  const [{ data: lista }, { data: nivel }, { data: tenants }] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.rpc("meus_tenants"),
  ]);
  const ids = ((tenants ?? []) as { id: string }[]).map((t) => t.id);
  const exigencias = await Promise.all(
    ids.map((id) => supabase.rpc("empresa_exige_2fa", { p_tenant: id })),
  );
  return {
    fatores: (lista?.totp ?? [])
      .filter((f) => f.status === "verified")
      .map((f) => ({
        id: f.id,
        nome: f.friendly_name ?? "Aplicativo autenticador",
        criadoEm: f.created_at,
      })),
    confirmado: nivel?.currentLevel === "aal2",
    exigido: exigencias.some((r) => r.data === true),
  };
}

/** Começa o cadastro: devolve o QR code e o segredo para o aplicativo. */
export async function iniciarCadastroDuasEtapas(): Promise<{
  fatorId: string;
  qrCode: string;
  segredo: string;
}> {
  const supabase = getSupabaseServerClient();
  // Cadastro começado e abandonado ocupa o nome: limpa antes.
  const { data: lista } = await supabase.auth.mfa.listFactors();
  for (const f of lista?.all ?? []) {
    if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `BeagleOne ${new Date().toLocaleDateString("pt-BR")}`,
    issuer: "BeagleOne",
  });
  if (error || !data) throw new Error(error?.message ?? "Não foi possível iniciar o cadastro.");
  return { fatorId: data.id, qrCode: data.totp.qr_code, segredo: data.totp.secret };
}

function erroCodigo(msg: string): string {
  return /invalid|expired|code/i.test(msg)
    ? "Código inválido ou expirado. Confira o relógio do celular e tente o código atual."
    : msg;
}

/** Confere o primeiro código: o fator passa a valer e a sessão sobe para aal2. */
export async function confirmarCadastroDuasEtapas(fatorId: string, codigo: string): Promise<void> {
  const { error } = await getSupabaseServerClient().auth.mfa.challengeAndVerify({
    factorId: fatorId,
    code: codigo,
  });
  if (error) throw new Error(erroCodigo(error.message));
}

/** Código no login (sessão aal1 → aal2). */
export async function verificarDuasEtapas(codigo: string): Promise<void> {
  const supabase = getSupabaseServerClient();
  const { data: lista } = await supabase.auth.mfa.listFactors();
  const fator = (lista?.totp ?? []).find((f) => f.status === "verified");
  if (!fator) throw new Error("Nenhum aplicativo autenticador cadastrado.");
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: fator.id,
    code: codigo,
  });
  if (error) throw new Error(erroCodigo(error.message));
}

/** Remove o fator. Recusa se alguma empresa da pessoa exige duas etapas. */
export async function removerDuasEtapas(fatorId: string): Promise<void> {
  const estado = await estadoDuasEtapas();
  if (estado.exigido && estado.fatores.length <= 1) {
    throw new Error("Sua empresa exige verificação em duas etapas: não dá para desativar.");
  }
  const { error } = await getSupabaseServerClient().auth.mfa.unenroll({ factorId: fatorId });
  if (error) throw new Error(error.message);
}

// --- Códigos de recuperação do 2FA --------------------------------------

const ALFABETO_RECUPERACAO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function normalizarCodigoRecuperacao(c: string): string {
  return c.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function hashCodigo(c: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(normalizarCodigoRecuperacao(c)).digest("hex");
}

/** Gera 10 códigos novos (substitui os anteriores). Só aparecem desta vez. */
export async function gerarCodigosRecuperacao(): Promise<string[]> {
  const { randomInt } = await import("node:crypto");
  const codigos = Array.from({ length: 10 }, () => {
    const s = Array.from(
      { length: 10 },
      () => ALFABETO_RECUPERACAO[randomInt(ALFABETO_RECUPERACAO.length)],
    ).join("");
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  });
  const hashes = await Promise.all(codigos.map(hashCodigo));
  const { error } = await getSupabaseServerClient().rpc("gerar_codigos_recuperacao", {
    p_hashes: hashes,
  });
  if (error) throw new Error(error.message);
  return codigos;
}

export async function codigosRecuperacaoRestantes(): Promise<number> {
  const { data } = await getSupabaseServerClient().rpc("codigos_recuperacao_restantes");
  return Number(data ?? 0);
}

/**
 * Entra com um código de recuperação: remove o aplicativo autenticador da
 * conta (a pessoa cadastra de novo em Minha conta).
 */
export async function usarCodigoRecuperacao(codigo: string): Promise<void> {
  const supabase = getSupabaseServerClient();
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Entre com e-mail e senha primeiro.");
  const { data: valeu, error } = await supabase.rpc("usar_codigo_recuperacao", {
    p_hash: await hashCodigo(codigo),
  });
  if (error) throw new Error(error.message);
  if (!valeu) throw new Error("Código de recuperação inválido ou já usado.");

  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const admin = getSupabaseAdmin();
  const { data: fatores } = await admin.auth.admin.mfa.listFactors({ userId: u.user.id });
  for (const f of fatores?.factors ?? []) {
    await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: u.user.id });
  }
  // A sessão atual (aal1) passa a valer sem o segundo nível; renova o token.
  await supabase.auth.refreshSession();
}
