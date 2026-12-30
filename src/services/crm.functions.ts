import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { somenteDigitos } from "@/lib/documento";

/**
 * CRM de vendas (Plataforma › Vendas e portal do afiliado).
 *
 * Tudo passa pela sessão de quem está logado: o RLS do banco decide o que
 * cada um vê. O operador enxerga todos os afiliados; o afiliado, só o dele,
 * e o banco grava o afiliado sozinho (ver 20261231000300_crm_vendas.sql).
 */

export const ENTIDADES_CRM = [
  "leads",
  "contatos",
  "clientes",
  "oportunidades",
  "pedidos",
  "posvenda",
] as const;
export type EntidadeCrm = (typeof ENTIDADES_CRM)[number];

const TABELA: Record<EntidadeCrm, string> = {
  leads: "crm_leads",
  contatos: "crm_contatos",
  clientes: "crm_clientes",
  oportunidades: "crm_oportunidades",
  pedidos: "crm_pedidos",
  posvenda: "crm_posvenda",
};

/** Valor de uma linha do CRM como a tela recebe (nomes do banco). */
export type Registro = Record<string, string | number | boolean | null>;

/** Filtro de afiliado do operador: id, "direta" (sem afiliado) ou todos. */
const filtroAfiliado = z.union([z.string().uuid(), z.literal("direta")]).optional();

const texto = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));
const doc = z
  .string()
  .nullable()
  .optional()
  .transform((v) => (v ? somenteDigitos(v) : null))
  .refine((v) => v === null || v.length === 11 || v.length === 14, "CPF ou CNPJ inválido");
const uuid = z
  .string()
  .uuid()
  .nullable()
  .optional()
  .transform((v) => v ?? null);
const inteiro = z.coerce.number().int().min(0).max(100000).nullable().optional();
const data = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .optional()
  .or(z.literal("").transform(() => null));
const email = z
  .string()
  .trim()
  .max(200)
  .nullable()
  .optional()
  .transform((v) => (v ? v.toLowerCase() : null))
  .refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "E-mail inválido");

const CAMPOS: Record<EntidadeCrm, z.ZodObject> = {
  leads: z.object({
    empresa: z.string().trim().min(2, "Informe a empresa").max(160),
    documento: doc,
    nome_contato: texto(120),
    email,
    telefone: texto(30),
    origem: z.enum(["solicitacao", "indicacao", "evento", "site", "prospeccao", "outro"]),
    etapa: z.enum(["novo", "em_contato", "qualificado", "convertido", "perdido"]),
    usuarios_estimados: inteiro,
    interesse: z.enum(["itsm", "projetos", "suite", "nao_sei"]).nullable().optional(),
    motivo_perda: texto(500),
    observacao: texto(2000),
  }),
  contatos: z.object({
    nome: z.string().trim().min(2, "Informe o nome").max(120),
    cliente_id: uuid,
    cargo: texto(80),
    email,
    telefone: texto(30),
    decisor: z.boolean().optional(),
    aceita_comunicacao: z.boolean().optional(),
    observacao: texto(2000),
  }),
  clientes: z.object({
    nome: z.string().trim().min(2, "Informe o nome").max(160),
    documento: doc,
    segmento: texto(80),
    cidade: texto(80),
    uf: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, "UF com 2 letras")
      .nullable()
      .optional()
      .or(z.literal("").transform(() => null)),
    observacao: texto(2000),
  }),
  oportunidades: z.object({
    cliente_id: z.string().uuid("Escolha o cliente"),
    titulo: z.string().trim().min(2, "Informe o título").max(160),
    plano_codigo: texto(40),
    usuarios: inteiro,
    valor_mensal_centavos: z.coerce.number().int().min(0),
    etapa: z.enum([
      "descoberta",
      "demonstracao",
      "teste",
      "proposta",
      "negociacao",
      "ganha",
      "perdida",
    ]),
    previsao_fechamento: data,
    motivo_perda: texto(500),
    observacao: texto(2000),
  }),
  pedidos: z.object({
    cliente_id: z.string().uuid("Escolha o cliente"),
    oportunidade_id: uuid,
    plano_codigo: texto(40),
    usuarios: inteiro,
    ciclo: z.enum(["mensal", "anual"]),
    valor_mensal_centavos: z.coerce.number().int().min(0),
    situacao: z.enum(["aguardando", "ativo", "cancelado"]),
    data_pedido: data,
    observacao: texto(2000),
  }),
  posvenda: z.object({
    cliente_id: z.string().uuid("Escolha o cliente"),
    pedido_id: uuid,
    tipo: z.enum(["reclamacao", "duvida", "melhoria", "risco_cancelamento", "treinamento"]),
    titulo: z.string().trim().min(2, "Informe o título").max(160),
    descricao: texto(4000),
    prioridade: z.enum(["baixa", "media", "alta"]),
    situacao: z.enum(["aberto", "em_andamento", "resolvido"]),
    prazo: data,
  }),
};

/** Colunas lidas de cada tabela, com o nome do cliente e do afiliado. */
const SELECT: Record<EntidadeCrm, string> = {
  leads: "*, afiliado:afiliados(nome), cliente:crm_clientes(nome)",
  contatos: "*, afiliado:afiliados(nome), cliente:crm_clientes(nome)",
  clientes: "*, afiliado:afiliados(nome)",
  oportunidades: "*, afiliado:afiliados(nome), cliente:crm_clientes(nome)",
  pedidos: "*, afiliado:afiliados(nome), cliente:crm_clientes(nome)",
  posvenda: "*, afiliado:afiliados(nome), cliente:crm_clientes(nome)",
};

async function sb() {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  return getSupabaseServerClient();
}

function erroAmigavel(e: { code?: string; message: string }): Error {
  if (e.code === "42501") return new Error("Sem permissão para este registro.");
  if (e.code === "23503") return new Error("Registro relacionado não encontrado.");
  return new Error(e.message);
}

function achatar(r: Record<string, unknown>): Registro {
  const saida: Registro = {};
  for (const [k, v] of Object.entries(r)) {
    if (k === "afiliado" || k === "cliente") {
      saida[`${k}_nome`] = (v as { nome?: string } | null)?.nome ?? null;
    } else if (v === null || ["string", "number", "boolean"].includes(typeof v)) {
      saida[k] = v as string | number | boolean | null;
    }
  }
  return saida;
}

export const listarCrmFn = createServerFn({ method: "GET" })
  .validator((d: unknown) =>
    z.object({ entidade: z.enum(ENTIDADES_CRM), afiliado: filtroAfiliado }).parse(d),
  )
  .handler(async ({ data }): Promise<Registro[]> => {
    let q = (await sb())
      .from(TABELA[data.entidade])
      .select(SELECT[data.entidade])
      .eq("ativo", true)
      .order("criado_em", { ascending: false })
      .limit(1000);
    if (data.afiliado === "direta") q = q.is("afiliado_id", null);
    else if (data.afiliado) q = q.eq("afiliado_id", data.afiliado);
    const { data: linhas, error } = await q;
    if (error) throw erroAmigavel(error);
    return ((linhas ?? []) as unknown as Record<string, unknown>[]).map(achatar);
  });

export const salvarCrmFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        entidade: z.enum(ENTIDADES_CRM),
        id: z.string().uuid().optional(),
        dados: z.record(z.string(), z.unknown()),
        /** Só o operador: afiliado do registro ("direta" = sem afiliado). */
        afiliado: filtroAfiliado,
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const resultado = CAMPOS[data.entidade].safeParse(data.dados);
    if (!resultado.success) {
      throw new Error(resultado.error.issues[0]?.message ?? "Dados inválidos.");
    }
    const linha: Record<string, unknown> = { ...resultado.data };
    // O afiliado escolhido só vale para quem não herda do cliente; o banco
    // ignora a escolha quando quem grava é o próprio afiliado.
    if (
      data.afiliado !== undefined &&
      (data.entidade === "leads" || data.entidade === "clientes")
    ) {
      linha["afiliado_id"] = data.afiliado === "direta" ? null : data.afiliado;
    }
    const tabela = (await sb()).from(TABELA[data.entidade]);
    const { data: salvo, error } = data.id
      ? await tabela.update(linha).eq("id", data.id).select("id").single()
      : await tabela.insert(linha).select("id").single();
    if (error) throw erroAmigavel(error);
    return { id: (salvo as { id: string }).id };
  });

/** Nada é apagado: o registro sai das listas (ativo = false). */
export const desativarCrmFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ entidade: z.enum(ENTIDADES_CRM), id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { error } = await (
      await sb()
    )
      .from(TABELA[data.entidade])
      .update({ ativo: false })
      .eq("id", data.id);
    if (error) throw erroAmigavel(error);
    return { ok: true };
  });

export const converterLeadFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { data: cliente, error } = await (
      await sb()
    ).rpc("crm_converter_lead", { p_lead: data.id });
    if (error) throw erroAmigavel(error);
    return { clienteId: cliente as string };
  });

export interface ResumoCrm {
  leads_abertos: number;
  leads_sem_contato: number;
  contatos: number;
  contatos_sem_email: number;
  clientes: number;
  clientes_sem_pedido: number;
  oportunidades_abertas: number;
  pipeline_centavos: number;
  oportunidades_atrasadas: number;
  pedidos_ativos: number;
  pedidos_aguardando: number;
  mrr_centavos: number;
  posvenda_abertos: number;
  posvenda_atrasados: number;
}

export const resumoCrmFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ afiliado: filtroAfiliado }).parse(d))
  .handler(async ({ data }): Promise<ResumoCrm> => {
    const { data: r, error } = await (
      await sb()
    ).rpc("crm_resumo", {
      p_afiliado: data.afiliado && data.afiliado !== "direta" ? data.afiliado : null,
      p_direta: data.afiliado === "direta",
    });
    if (error) throw erroAmigavel(error);
    return r as ResumoCrm;
  });

export interface DesempenhoAfiliado {
  afiliadoId: string | null;
  afiliado: string;
  leads: number;
  leadsConvertidos: number;
  leadsPerdidos: number;
  oportunidadesAbertas: number;
  oportunidadesGanhas: number;
  oportunidadesPerdidas: number;
  pipelineCentavos: number;
  pedidosAtivos: number;
  mrrCentavos: number;
  comissaoAPagarCentavos: number;
  diasAteFechar: number | null;
  posvendaAbertos: number;
}

export const desempenhoCrmFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<DesempenhoAfiliado[]> => {
    const { data, error } = await (await sb()).rpc("crm_desempenho");
    if (error) throw erroAmigavel(error);
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      afiliadoId: (r["afiliado_id"] as string | null) ?? null,
      afiliado: String(r["afiliado"] ?? ""),
      leads: Number(r["leads"] ?? 0),
      leadsConvertidos: Number(r["leads_convertidos"] ?? 0),
      leadsPerdidos: Number(r["leads_perdidos"] ?? 0),
      oportunidadesAbertas: Number(r["oportunidades_abertas"] ?? 0),
      oportunidadesGanhas: Number(r["oportunidades_ganhas"] ?? 0),
      oportunidadesPerdidas: Number(r["oportunidades_perdidas"] ?? 0),
      pipelineCentavos: Number(r["pipeline_centavos"] ?? 0),
      pedidosAtivos: Number(r["pedidos_ativos"] ?? 0),
      mrrCentavos: Number(r["mrr_centavos"] ?? 0),
      comissaoAPagarCentavos: Number(r["comissao_a_pagar_centavos"] ?? 0),
      diasAteFechar: r["dias_ate_fechar"] == null ? null : Number(r["dias_ate_fechar"]),
      posvendaAbertos: Number(r["posvenda_abertos"] ?? 0),
    }));
  },
);

export const afiliadosCrmFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ id: string; nome: string }[]> => {
    const { data, error } = await (await sb()).rpc("crm_afiliados");
    if (error) throw erroAmigavel(error);
    return (data ?? []) as { id: string; nome: string }[];
  },
);

export const planosCrmFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ codigo: string; nome: string }[]> => {
    const { data, error } = await (await sb()).from("planos").select("codigo, nome").order("ordem");
    if (error) throw erroAmigavel(error);
    return (data ?? []) as { codigo: string; nome: string }[];
  },
);
