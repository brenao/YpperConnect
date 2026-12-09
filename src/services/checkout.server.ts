import { getCookie, getRequest, setCookie } from "@tanstack/react-start/server";
import { VERSAO_TERMOS } from "@/models/termos";
import { asaas } from "@/integrations/gateway/asaas.server";
import type { SplitGateway } from "@/integrations/gateway/tipos";
import { ErroDominio } from "@/repositories/tipos";

/**
 * Checkout self-service. SOMENTE SERVIDOR. Sem usuário logado: tudo com
 * a chave de serviço, por funções do banco que só ela executa.
 *
 * Fluxo: conta do administrador → empresa em teste (14 dias) com o plano
 * escolhido → cliente e assinatura no gateway (1ª cobrança no fim do
 * teste) → e-mail de boas-vindas com o link para definir a senha.
 */

export const COOKIE_VISITANTE = "b1_visitante";
const GATEWAY = asaas;

/** Identificador anônimo do navegador, para atribuir a indicação. */
export function visitanteAtual(criar = false): string | null {
  const atual = getCookie(COOKIE_VISITANTE);
  if (atual || !criar) return atual ?? null;
  const novo = crypto.randomUUID();
  setCookie(COOKIE_VISITANTE, novo, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env["NODE_ENV"] === "production",
    maxAge: 60 * 60 * 24 * 180,
  });
  return novo;
}

async function admin() {
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  return getSupabaseAdmin();
}

export async function registrarIndicacao(codigo: string, origem: string | null): Promise<void> {
  const visitante = visitanteAtual(true)!;
  await (
    await admin()
  ).rpc("registrar_indicacao", {
    p_codigo: codigo,
    p_visitante: visitante,
    p_origem: origem,
  });
}

export interface PlanoPublico {
  codigo: string;
  nome: string;
  modulo: string;
  nivel: string;
  anualCentavos: number;
  mensalCentavos: number;
  iaIncluida: boolean;
}

export async function planosPublicos(): Promise<{
  planos: PlanoPublico[];
  addonIa: { anualCentavos: number; mensalCentavos: number };
  parametros: { diasTeste: number; diasGratisAnual: number; mesesDescontoCupom: number };
}> {
  const sb = await admin();
  const [p, a, c] = await Promise.all([
    // Só os pagos: o plano grátis tem caminho próprio na contratação.
    sb.from("planos").select("*").eq("ativo", true).gt("preco_mensal_centavos", 0).order("ordem"),
    sb.from("planos_addons").select("*").eq("codigo", "ia").single(),
    sb
      .from("parametros_comerciais")
      .select("dias_teste, dias_gratis_anual, meses_desconto_cupom")
      .single(),
  ]);
  if (p.error) throw new Error(p.error.message);
  return {
    planos: (p.data ?? []).map((x) => ({
      codigo: x.codigo as string,
      nome: x.nome as string,
      modulo: x.modulo as string,
      nivel: x.nivel as string,
      anualCentavos: Number(x.preco_anual_centavos),
      mensalCentavos: Number(x.preco_mensal_centavos),
      iaIncluida: x.ia_incluida as boolean,
    })),
    addonIa: {
      anualCentavos: Number(a.data?.preco_anual_centavos ?? 0),
      mensalCentavos: Number(a.data?.preco_mensal_centavos ?? 0),
    },
    parametros: {
      diasTeste: Number(c.data?.dias_teste ?? 14),
      diasGratisAnual: Number(c.data?.dias_gratis_anual ?? 60),
      mesesDescontoCupom: Number(c.data?.meses_desconto_cupom ?? 12),
    },
  };
}

export interface DadosCheckout {
  empresa: string;
  slug: string;
  nome: string;
  email: string;
  cpfCnpj: string;
  plano: string;
  ciclo: "mensal" | "anual";
  usuarios: number;
  addonIa: boolean;
  /** Cupom de indicação digitado (vazio = sem cupom). */
  cupom?: string | undefined;
  /** Marcou "Li e aceito os Termos de uso e a Política de privacidade". */
  aceiteTermos: true;
  /** Plano grátis: ITSM Essencial para até 2 analistas, sem cobrança. */
  gratis?: boolean | undefined;
}

/** IP e navegador de quem contrata, para o registro do aceite. */
function origemDaRequisicao(): { ip: string | null; userAgent: string | null } {
  try {
    const h = getRequest().headers;
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || h.get("x-real-ip") || null;
    return { ip, userAgent: h.get("user-agent") };
  } catch {
    return { ip: null, userAgent: null };
  }
}

export interface CupomValidado {
  valido: boolean;
  motivo?: string | undefined;
  codigo?: string | undefined;
  /** Primeiro nome de quem indicou. */
  afiliado?: string | undefined;
  descontoPct?: number | undefined;
}

/** Confere o cupom na hora em que a pessoa digita (sem gravar nada). */
export async function validarCupom(codigo: string, email?: string): Promise<CupomValidado> {
  const { data, error } = await (
    await admin()
  ).rpc("validar_cupom", { p_codigo: codigo, p_email: email?.trim() || null });
  if (error) throw new Error(error.message);
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    valido: r["valido"] === true,
    motivo: (r["motivo"] as string | undefined) ?? undefined,
    codigo: (r["codigo"] as string | undefined) ?? undefined,
    afiliado: (r["afiliado"] as string | undefined) ?? undefined,
    descontoPct: r["desconto_pct"] !== undefined ? Number(r["desconto_pct"]) : undefined,
  };
}

function urlDoApp(): string {
  return (process.env["APP_URL"] ?? "http://localhost:8080").replace(/\/$/, "");
}

const CNPJ_EM_USO =
  "Já existe uma empresa com este CNPJ no BeagleOne. Fale com o administrador dela ou com o nosso suporte.";

export async function criarCheckout(d: DadosCheckout): Promise<{ email: string }> {
  const slug = d.slug.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slug)) {
    throw new ErroDominio(
      "Identificador inválido: 3 a 50 caracteres, minúsculas, números e hífen.",
    );
  }
  const documento = d.cpfCnpj.replace(/\D/g, "");
  if (documento.length !== 11 && documento.length !== 14) {
    throw new ErroDominio("Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).");
  }
  if (!d.gratis && d.usuarios < 3) throw new ErroDominio("O mínimo é de 3 usuários pagantes.");
  if (d.aceiteTermos !== true) {
    throw new ErroDominio("Aceite os Termos de uso e a Política de privacidade.");
  }

  const origem = origemDaRequisicao();
  const sb = await admin();

  // Um CNPJ, uma empresa (o banco garante; aqui a mensagem vem antes de
  // criar a conta de login).
  if (documento.length === 14) {
    const { count } = await sb
      .from("tenants")
      .select("id", { count: "exact", head: true })
      .eq("cnpj", documento)
      .is("excluido_em", null);
    if (count) throw new ErroDominio(CNPJ_EM_USO);
  }

  const { prepararConta } = await import("@/repositories/usuarios.repo");
  const conta = await prepararConta(d.email, d.nome);

  if (d.gratis) {
    // Sem cupom, sem indicação e sem gateway: não há cobrança.
    const { data: tenantGratis, error: erroGratis } = await sb.rpc(
      "checkout_criar_empresa_gratis",
      {
        p_nome: d.empresa.trim(),
        p_slug: slug,
        p_admin: conta.id,
        p_versao_termos: VERSAO_TERMOS,
        p_ip: origem.ip,
        p_user_agent: origem.userAgent,
        p_documento: documento,
      },
    );
    if (erroGratis) {
      if (erroGratis.code === "23505")
        throw new ErroDominio(
          erroGratis.message.includes("ux_tenants_cnpj")
            ? CNPJ_EM_USO
            : "Esse identificador já está em uso. Escolha outro.",
        );
      // CPF/CNPJ que já tem conta grátis.
      if (erroGratis.code === "22023") throw new ErroDominio(erroGratis.message);
      throw new Error(erroGratis.message);
    }
    await enviarBoasVindas(sb, {
      tenantId: tenantGratis as string,
      conta,
      empresa: d.empresa,
      email: d.email,
      plano: "com o plano grátis do ITSM para até 2 analistas",
    });
    return { email: d.email.trim().toLowerCase() };
  }

  const { data: tenantId, error } = await sb.rpc("checkout_criar_empresa", {
    p_nome: d.empresa.trim(),
    p_slug: slug,
    p_admin: conta.id,
    p_plano: d.plano,
    p_ciclo: d.ciclo,
    p_usuarios: d.usuarios,
    p_addon_ia: d.addonIa,
    p_visitante: visitanteAtual(),
    p_cupom: d.cupom?.trim() || null,
    // Aceite gravado na mesma transação que cria a empresa.
    p_versao_termos: VERSAO_TERMOS,
    p_ip: origem.ip,
    p_user_agent: origem.userAgent,
    // Bloqueia o cupom do próprio afiliado pelo CPF/CNPJ.
    p_documento: documento,
  });
  if (error) {
    if (error.code === "23505")
      throw new ErroDominio(
        error.message.includes("ux_tenants_cnpj")
          ? CNPJ_EM_USO
          : "Esse identificador já está em uso. Escolha outro.",
      );
    if (error.code === "P0001") throw new ErroDominio("Plano inválido.");
    // Cupom inexistente, inativo ou do próprio afiliado.
    if (error.code === "22023") throw new ErroDominio(error.message);
    throw new Error(error.message);
  }

  const assinatura = await sb
    .from("assinaturas")
    .select("id, teste_ate")
    .eq("tenant_id", tenantId as string)
    .neq("status", "cancelada")
    .single();

  // Gateway: cliente + assinatura, 1ª cobrança no fim do teste. Sem chave
  // configurada (desenvolvimento), a empresa fica só no teste.
  if (GATEWAY.configurado() && assinatura.data) {
    const { data: mensal } = await sb.rpc("valor_mensal_assinatura", {
      p_assinatura: assinatura.data.id,
    });
    const valor = Number(mensal ?? 0) * (d.ciclo === "anual" ? 12 : 1);
    // Nome do plano na cobrança (o cliente não conhece o código interno).
    const { data: plano } = await sb.from("planos").select("nome").eq("codigo", d.plano).single();
    const nomePlano = (plano?.nome as string | undefined) ?? d.plano;
    const cliente = await GATEWAY.criarCliente({
      nome: d.empresa,
      email: d.email,
      cpfCnpj: documento,
    });
    // Split: comissão direto na carteira do afiliado, se ele já informou.
    const { data: af } = await sb
      .from("assinaturas")
      .select("afiliados(gateway_conta_id, comissao_pct, ativo)")
      .eq("id", assinatura.data.id)
      .single();
    const afiliado = (af?.afiliados ?? null) as {
      gateway_conta_id: string | null;
      comissao_pct: number;
      ativo: boolean;
    } | null;
    let split: SplitGateway | null =
      afiliado?.ativo && afiliado.gateway_conta_id
        ? { carteira: afiliado.gateway_conta_id, pct: Number(afiliado.comissao_pct) }
        : null;

    const dadosAssinatura = {
      cliente,
      valorCentavos: valor,
      ciclo: d.ciclo,
      primeiroVencimento: assinatura.data.teste_ate as string,
      descricao: `BeagleOne · ${nomePlano} · ${d.usuarios} usuários${
        d.cupom?.trim() ? ` · cupom ${d.cupom.trim().toUpperCase()}` : ""
      }`,
      referencia: tenantId as string,
    };
    let idAssinatura: string;
    try {
      idAssinatura = await GATEWAY.criarAssinatura({ ...dadosAssinatura, split });
    } catch (e) {
      // Carteira inválida não pode impedir a venda: cria sem split e a
      // comissão segue pelo pagamento manual.
      if (!split) throw e;
      console.error("Split recusado pelo gateway; assinatura criada sem split:", e);
      split = null;
      idAssinatura = await GATEWAY.criarAssinatura(dadosAssinatura);
    }
    await sb.rpc("vincular_gateway", {
      p_tenant: tenantId,
      p_gateway: GATEWAY.nome,
      p_cliente: cliente,
      p_assinatura: idAssinatura,
    });
    await sb.rpc("registrar_estado_gateway", {
      p_assinatura: assinatura.data.id,
      p_valor: valor,
      p_carteira: split?.carteira ?? null,
      p_pct: split?.pct ?? null,
    });
  }

  const { data: param } = await sb.from("parametros_comerciais").select("dias_teste").single();
  const diasTeste = Number(param?.dias_teste ?? 14);
  await enviarBoasVindas(sb, {
    tenantId: tenantId as string,
    conta,
    empresa: d.empresa,
    email: d.email,
    plano: `com ${diasTeste} dias de teste grátis`,
  });

  return { email: d.email.trim().toLowerCase() };
}

/**
 * Boas-vindas por e-mail (nunca o link na tela: quem digitou o e-mail
 * pode não ser o dono dele).
 */
async function enviarBoasVindas(
  sb: Awaited<ReturnType<typeof admin>>,
  b: {
    tenantId: string;
    conta: { id: string; link: string | null };
    empresa: string;
    email: string;
    plano: string;
  },
): Promise<void> {
  const corpo = b.conta.link
    ? `Sua empresa ${b.empresa} foi criada no BeagleOne, ${b.plano}.\n\n` +
      `Defina sua senha e entre:\n${b.conta.link}\n\n—\nBeagleOne`
    : `Sua empresa ${b.empresa} foi criada no BeagleOne, ${b.plano}.\n\n` +
      `Entre com a sua conta de sempre:\n${urlDoApp()}/login\n\n—\nBeagleOne`;
  await sb.from("notificacoes").insert({
    tenant_id: b.tenantId,
    tipo: "boas_vindas",
    destinatario_id: b.conta.id,
    destinatario_email: b.email.trim().toLowerCase(),
    assunto: `Bem-vindo ao BeagleOne · ${b.empresa}`,
    corpo,
  });
  try {
    const { processarFila } = await import("@/services/notificacoes.server");
    await processarFila();
  } catch (e) {
    console.error("Boas-vindas ficou na fila para nova tentativa:", e);
  }
}

/** Webhook: autentica, normaliza e aplica (idempotente no banco). */
export async function receberWebhook(headers: Headers, corpo: unknown): Promise<number> {
  if (!GATEWAY.webhookAutentico(headers)) return 401;
  const ev = GATEWAY.normalizarEvento(corpo);
  if (!ev) return 200;
  const { error } = await (
    await admin()
  ).rpc("processar_evento_gateway", {
    p_gateway: GATEWAY.nome,
    p_evento_id: ev.eventoId,
    p_tipo: ev.tipo,
    p_payload: ev.payload,
  });
  if (error) {
    console.error("Falha ao processar evento do gateway:", error.message);
    return 500;
  }
  return 200;
}
