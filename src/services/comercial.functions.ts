import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { documentoValido, somenteDigitos } from "@/lib/documento";

/** Server functions do painel comercial (operadores da plataforma). */

async function ctx() {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  return getUsuarioAtual();
}

async function repo() {
  return import("@/repositories/comercial.repo");
}

export const painelComercialFn = createServerFn({ method: "GET" }).handler(async () => {
  const r = await repo();
  const c = await ctx();
  const [assinaturas, planos, afiliados, comissoes, parametros] = await Promise.all([
    r.painelAssinaturas(c),
    r.listarPlanos(c),
    r.listarAfiliados(c),
    r.listarComissoes(c),
    r.lerParametros(c),
  ]);
  return { assinaturas, planos, afiliados, comissoes, parametros };
});

export const atualizarAssinaturaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        tenantId: z.string(),
        plano: z.string(),
        ciclo: z.enum(["mensal", "anual"]),
        usuarios: z.number().int().min(3).max(9999),
        addonIa: z.boolean(),
        status: z.enum([
          "teste",
          "ativa",
          "inadimplente",
          "somente_leitura",
          "suspensa",
          "cancelada",
        ]),
        cortesia: z.boolean(),
        periodoFim: z.string().nullable(),
        afiliadoCodigo: z.string().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await (await repo()).atualizarAssinatura(await ctx(), data);
    return { ok: true };
  });

/** Cancelamento pedido pelo cliente: vale no fim do período já pago. */
export const agendarCancelamentoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ tenantId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => (await repo()).agendarCancelamento(await ctx(), data.tenantId));

export const criarAfiliadoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        codigo: z.string().min(3),
        nome: z.string().trim().min(2, "Informe o nome"),
        email: z.string().trim().email("E-mail inválido"),
        documento: z
          .string()
          .transform(somenteDigitos)
          .refine(documentoValido, "CPF ou CNPJ inválido"),
        tipo: z.enum(["afiliado", "parceiro"]),
        descontoPct: z.number().int().min(0).max(90),
      })
      .parse(d),
  )
  .handler(async ({ data }) => (await repo()).criarAfiliado(await ctx(), data));

export const sugerirCodigoAfiliadoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ nome: z.string(), descontoPct: z.number().int().min(0).max(90) }).parse(d),
  )
  .handler(async ({ data }) => ({
    codigo: await (await repo()).sugerirCodigo(await ctx(), data.nome, data.descontoPct),
  }));

export const codigoAfiliadoEmUsoFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ codigo: z.string() }).parse(d))
  .handler(async ({ data }) => ({
    emUso: (await (await repo()).codigosEmUso(await ctx(), [data.codigo])).length > 0,
  }));

export const marcarComissaoPagaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    await (await repo()).marcarComissaoPaga(await ctx(), data.id);
    return { ok: true };
  });
/** Teste, dias grátis do anual e regras do cupom (o banco valida de novo). */
export const salvarParametrosFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        diasTeste: z.number().int().min(0, "Teste: 0 a 90 dias").max(90, "Teste: 0 a 90 dias"),
        diasGratisAnual: z
          .number()
          .int()
          .min(0, "Dias grátis do anual: 0 a 180")
          .max(180, "Dias grátis do anual: 0 a 180"),
        descontoCupomMax: z
          .number()
          .int()
          .min(0, "Desconto máximo: 0 a 90%")
          .max(90, "Desconto máximo: 0 a 90%"),
        mesesDescontoCupom: z
          .number()
          .int()
          .min(1, "Duração do cupom: 1 a 60 meses")
          .max(60, "Duração do cupom: 1 a 60 meses"),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await (await repo()).salvarParametros(await ctx(), data);
    return { ok: true };
  });

export const atualizarAfiliadoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        id: z.string(),
        descontoPct: z.number().int().min(0).max(90),
        ativo: z.boolean(),
        documento: z
          .string()
          .transform(somenteDigitos)
          .refine((v) => v === "" || documentoValido(v), "CPF ou CNPJ inválido")
          .optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await (await repo()).atualizarAfiliado(await ctx(), data);
    return { ok: true };
  });

/** Uso de IA no mês de uma empresa (operador). */
export const situacaoIaEmpresaFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ tenantId: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const c = await ctx();
    if (!c.adminPlataforma) throw new Error("Só operadores da plataforma.");
    const { situacaoIa } = await import("@/services/ia-cota.server");
    return situacaoIa(data.tenantId);
  });

/** Cota mensal de IA de uma empresa (operador). */
export const definirCotaIaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ tenantId: z.string(), cota: z.number().int().min(0).max(100000) }).parse(d),
  )
  .handler(async ({ data }) => {
    const c = await ctx();
    if (!c.adminPlataforma) throw new Error("Só operadores da plataforma.");
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    const { error } = await getSupabaseServerClient().rpc("definir_cota_ia", {
      p_tenant: data.tenantId,
      p_cota: data.cota,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Uso de IA no mês da empresa em que a pessoa está (tela Assinatura). */
export const minhaSituacaoIaFn = createServerFn({ method: "GET" }).handler(async () => {
  const c = await ctx();
  const { situacaoIa } = await import("@/services/ia-cota.server");
  return situacaoIa(c.tenantId);
});

export interface MetricasIa {
  usos: number;
  tokensEntrada: number;
  tokensSaida: number;
  /** Custo estimado no mês, em dólares, pelo preço do modelo configurado. */
  custoUsd: number;
  porRecurso: Record<string, number>;
  evitados30d: number;
  abertos30d: number;
  problemasSugeridos30d: number;
}

// gpt-6-luna: US$ 0,10 por milhão de tokens de entrada e US$ 0,50 de saída.
const PRECO_ENTRADA_USD = 0.1 / 1_000_000;
const PRECO_SAIDA_USD = 0.5 / 1_000_000;

/**
 * Métricas de IA no mês: usos, tokens, custo estimado e chamados evitados.
 * Sem tenantId: a empresa atual (administrador). Com tenantId: operador.
 */
export const metricasIaFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ tenantId: z.string().optional() }).parse(d ?? {}))
  .handler(async ({ data }): Promise<MetricasIa> => {
    const c = await ctx();
    if (data.tenantId && !c.adminPlataforma) throw new Error("Só operadores da plataforma.");
    const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
    const { data: r, error } = await getSupabaseServerClient().rpc("metricas_ia", {
      p_tenant: data.tenantId ?? c.tenantId,
    });
    if (error) throw new Error(error.message);
    const o = (r ?? {}) as Record<string, unknown>;
    const entrada = Number(o["tokens_entrada"] ?? 0);
    const saida = Number(o["tokens_saida"] ?? 0);
    const por = (o["por_recurso"] ?? {}) as Record<string, unknown>;
    return {
      usos: Number(o["usos"] ?? 0),
      tokensEntrada: entrada,
      tokensSaida: saida,
      custoUsd: entrada * PRECO_ENTRADA_USD + saida * PRECO_SAIDA_USD,
      porRecurso: Object.fromEntries(Object.entries(por).map(([k, v]) => [k, Number(v)])),
      evitados30d: Number(o["evitados_30d"] ?? 0),
      abertos30d: Number(o["abertos_30d"] ?? 0),
      problemasSugeridos30d: Number(o["problemas_sugeridos_30d"] ?? 0),
    };
  });

/** Cancelamento pelo administrador da empresa (fim do período já pago). */
export const cancelarAssinaturaClienteFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ motivo: z.string().trim().max(1000) }).parse(d))
  .handler(async ({ data }) => (await repo()).cancelarPeloCliente(await ctx(), data.motivo));

export const listarFaixasFn = createServerFn({ method: "GET" }).handler(async () =>
  (await repo()).listarFaixas(),
);

export const definirFaixasFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        faixas: z
          .array(
            z.object({
              ate: z.number().int().positive().nullable(),
              descontoPct: z.number().min(0).max(99.99),
            }),
          )
          .min(1)
          .max(8),
      })
      .parse(d),
  )
  .handler(async ({ data }) => (await repo()).definirFaixas(await ctx(), data.faixas));
