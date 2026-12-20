import { asaas } from "@/integrations/gateway/asaas.server";
import type { SplitGateway } from "@/integrations/gateway/tipos";
import type { ContextoUsuario } from "@/services/current-user.server";
import { ErroDominio } from "@/repositories/tipos";

/**
 * Troca de plano pelo administrador da empresa. SOMENTE SERVIDOR.
 *
 * Ordem pensada para o Asaas nunca cobrar diferente do que o banco diz:
 *   1. o banco confere e calcula (sem gravar);
 *   2. quando é preciso uma assinatura nova no Asaas (vinha do grátis,
 *      ainda não tinha cobrança ou mudou o ciclo), ela é criada;
 *   3. o banco grava; se falhar, a assinatura nova é cancelada;
 *   4. valor e split ficam iguais ao que o banco calcula (mesma rotina da
 *      sincronização diária).
 * Mudança de valor vale para as próximas cobranças e as pendentes. No
 * aumento (mesmo ciclo, assinatura ativa), os dias que faltam do período
 * já pago são cobrados à parte (pro rata). Redução não devolve valor.
 */

/** Abaixo disso o Asaas não emite cobrança: a diferença é absorvida. */
const PRO_RATA_MINIMO_CENTAVOS = 500;

const GATEWAY = asaas;

export interface PedidoTroca {
  plano: string;
  ciclo: "mensal" | "anual";
  usuarios: number;
  addonIa: boolean;
  /** Pix ou cartão de crédito (sem boleto). */
  forma: "pix" | "cartao";
  documento: string | null;
}

export interface Simulacao {
  planoNome: string;
  valorCicloCentavos: number;
  ciclo: "mensal" | "anual";
  vinhaGratis: boolean;
  documento: string | null;
  minimoUsuarios: number;
  descontoPct: number;
  /** Data da próxima cobrança (AAAA-MM-DD). */
  proximaCobranca: string;
  /** Cobrança proporcional agora (0 quando não há). */
  proRataCentavos: number;
  diasRestantes: number;
}

type Resposta = Record<string, unknown>;

function hojeSp(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

function traduzir(erro: { code?: string; message: string }): never {
  if (["42501", "22023", "P0002"].includes(erro.code ?? "")) throw new ErroDominio(erro.message);
  if (erro.code === "23505") {
    throw new ErroDominio("Esse CNPJ já está em outra empresa no BeagleOne. Fale com o suporte.");
  }
  throw new Error(erro.message);
}

function proximaCobranca(r: Resposta): string {
  const hoje = hojeSp();
  const teste = r["teste_ate"] as string | null;
  const periodo = r["periodo_fim"] as string | null;
  if (r["status"] === "teste" && teste && teste >= hoje) return teste;
  if (!r["vinha_gratis"] && periodo && periodo > hoje) return periodo;
  return hoje;
}

async function rpc(ctx: ContextoUsuario, d: PedidoTroca, aplicar: boolean): Promise<Resposta> {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const { data, error } = await getSupabaseServerClient().rpc("alterar_plano_cliente", {
    p_tenant: ctx.tenantId,
    p_plano: d.plano,
    p_ciclo: d.ciclo,
    p_usuarios: d.usuarios,
    p_addon_ia: d.addonIa,
    p_documento: d.documento,
    p_aplicar: aplicar,
  });
  if (error) traduzir(error);
  return data as Resposta;
}

async function proRata(
  ctx: ContextoUsuario,
  d: PedidoTroca,
): Promise<{ valor: number; dias: number }> {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const { data, error } = await getSupabaseServerClient().rpc("pro_rata_troca", {
    p_tenant: ctx.tenantId,
    p_plano: d.plano,
    p_ciclo: d.ciclo,
    p_usuarios: d.usuarios,
    p_addon_ia: d.addonIa,
  });
  if (error) traduzir(error);
  const r = (data ?? {}) as Resposta;
  const valor = Number(r["valor_centavos"] ?? 0);
  return {
    valor: valor >= PRO_RATA_MINIMO_CENTAVOS ? valor : 0,
    dias: Number(r["dias_restantes"] ?? 0),
  };
}

export async function simularTroca(ctx: ContextoUsuario, d: PedidoTroca): Promise<Simulacao> {
  const r = await rpc(ctx, d, false);
  const pr = r["ciclo_mudou"] === true ? { valor: 0, dias: 0 } : await proRata(ctx, d);
  return {
    planoNome: r["plano_nome"] as string,
    valorCicloCentavos: Number(r["valor_ciclo_centavos"]),
    ciclo: r["ciclo"] as "mensal" | "anual",
    vinhaGratis: r["vinha_gratis"] === true,
    documento: (r["documento"] as string | null) ?? null,
    minimoUsuarios: Number(r["minimo_usuarios"]),
    descontoPct: Number(r["desconto_pct"] ?? 0),
    proximaCobranca: proximaCobranca(r),
    proRataCentavos: pr.valor,
    diasRestantes: pr.dias,
  };
}

export async function aplicarTroca(
  ctx: ContextoUsuario,
  d: PedidoTroca,
): Promise<{
  planoNome: string;
  valorCicloCentavos: number;
  proximaCobranca: string;
  semGateway: boolean;
  proRataCentavos: number;
  proRataLink: string | null;
}> {
  const r = await rpc(ctx, d, false);
  // Calculado antes de gravar: depois, o plano "atual" já é o novo.
  const pr = r["ciclo_mudou"] === true ? { valor: 0, dias: 0 } : await proRata(ctx, d);
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const admin = getSupabaseAdmin();
  const vencimento = proximaCobranca(r);
  const antiga = (r["gateway_assinatura_id"] as string | null) ?? null;
  const precisaNova = !antiga || r["ciclo_mudou"] === true;

  let cliente = (r["gateway_cliente_id"] as string | null) ?? null;
  let nova: string | null = null;

  if (GATEWAY.configurado() && precisaNova) {
    cliente ??= await GATEWAY.criarCliente({
      nome: r["empresa"] as string,
      email: ctx.email,
      cpfCnpj: r["documento"] as string,
    });
    nova = await GATEWAY.criarAssinatura({
      cliente,
      forma: d.forma,
      valorCentavos: Number(r["valor_ciclo_centavos"]),
      ciclo: d.ciclo,
      primeiroVencimento: vencimento,
      descricao: `BeagleOne · ${String(r["plano_nome"])} · ${d.usuarios} usuários`,
      referencia: ctx.tenantId,
    });
  }

  // Mesma assinatura: só a forma de pagamento pode ter mudado.
  if (GATEWAY.configurado() && !precisaNova && antiga) {
    await GATEWAY.alterarFormaPagamento(antiga, d.forma).catch((e: unknown) =>
      console.error("Asaas recusou a troca da forma de pagamento:", e),
    );
  }

  try {
    await rpc(ctx, d, true);
  } catch (e) {
    if (nova) await GATEWAY.cancelarAssinatura(nova).catch(() => undefined);
    throw e;
  }

  if (nova && cliente) {
    if (antiga) {
      // Ciclo mudou: a assinatura velha para de cobrar.
      await GATEWAY.cancelarAssinatura(antiga).catch((e: unknown) =>
        console.error(`Falha ao cancelar a assinatura antiga ${antiga} no Asaas:`, e),
      );
    }
    await admin.rpc("vincular_gateway", {
      p_tenant: ctx.tenantId,
      p_gateway: GATEWAY.nome,
      p_cliente: cliente,
      p_assinatura: nova,
    });
  }

  // Valor e split iguais ao que o banco calcula (afiliado, cupom).
  if (GATEWAY.configurado()) {
    const { data: estado } = await admin.rpc("estado_gateway_desejado", {
      p_assinatura: r["assinatura_id"] as string,
    });
    const e = ((estado ?? []) as Resposta[])[0];
    if (e) {
      const split: SplitGateway | null = e["split_carteira"]
        ? { carteira: e["split_carteira"] as string, pct: Number(e["split_pct"]) }
        : null;
      if (e["mudou"] === true || (nova && split)) {
        try {
          await GATEWAY.atualizarAssinatura(e["gateway_assinatura_id"] as string, {
            valorCentavos: Number(e["valor_ciclo_centavos"]),
            split,
          });
        } catch (erro) {
          // Split recusado não pode travar a troca: segue sem split; a
          // sincronização diária tenta de novo.
          console.error("Asaas recusou a atualização da assinatura:", erro);
        }
      }
      await admin.rpc("registrar_estado_gateway", {
        p_assinatura: r["assinatura_id"] as string,
        p_valor: Number(e["valor_ciclo_centavos"]),
        p_carteira: split?.carteira ?? null,
        p_pct: split?.pct ?? null,
      });
    }
  }

  // Pro rata: só quando a assinatura continua a mesma no gateway.
  let proRataCentavos = 0;
  let proRataLink: string | null = null;
  if (GATEWAY.configurado() && pr.valor > 0 && !nova && cliente) {
    const amanha = new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", {
      timeZone: "America/Sao_Paulo",
    });
    const descricao = `BeagleOne · proporcional de ${pr.dias} dia(s) · ${String(r["plano_nome"])} · ${d.usuarios} usuários`;
    try {
      const c = await GATEWAY.criarCobranca({
        cliente,
        forma: d.forma,
        valorCentavos: pr.valor,
        vencimento: amanha,
        descricao,
        referencia: ctx.tenantId,
      });
      proRataCentavos = pr.valor;
      proRataLink = c.link;
      await admin.from("cobrancas_avulsas").insert({
        tenant_id: ctx.tenantId,
        assinatura_id: r["assinatura_id"] as string,
        motivo: "pro_rata",
        valor_centavos: pr.valor,
        descricao,
        gateway: GATEWAY.nome,
        gateway_id: c.id,
        link: c.link,
      });
    } catch (e) {
      // A troca já valeu: a cobrança proporcional falhar não desfaz o plano.
      console.error("Falha ao criar a cobrança proporcional:", e);
    }
  }

  return {
    planoNome: r["plano_nome"] as string,
    valorCicloCentavos: Number(r["valor_ciclo_centavos"]),
    proximaCobranca: vencimento,
    semGateway: !GATEWAY.configurado(),
    proRataCentavos,
    proRataLink,
  };
}
