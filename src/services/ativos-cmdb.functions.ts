import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { STATUS_ATIVO, TIPOS_ATIVO } from "@/models/ativos";

/**
 * CMDB: relações entre ativos, alocação de licenças e importação por
 * planilha. Quem garante leitura (internos) e escrita (TI, plano Pro) é o
 * RLS e os gatilhos do banco; aqui só traduzimos as mensagens.
 */

export const TIPOS_RELACAO = ["depende_de", "hospeda", "conecta_a", "usa", "faz_parte_de"] as const;
export type TipoRelacao = (typeof TIPOS_RELACAO)[number];

export interface Relacao {
  id: string;
  origemId: string;
  destinoId: string;
  tipo: TipoRelacao;
}

export interface Alocacao {
  id: string;
  licencaId: string;
  usuarioId: string | null;
  ativoId: string | null;
}

async function base() {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  return { ctx: await getUsuarioAtual(), sb: getSupabaseServerClient() };
}

function erro(e: { code?: string; message: string }): never {
  if (e.code === "23505") throw new Error("Esse vínculo já existe.");
  if (e.code === "23514") throw new Error("Um ativo não se relaciona com ele mesmo.");
  if (e.code === "42501")
    throw new Error(e.message.includes("Pro") ? e.message : "Só a TI altera o CMDB.");
  throw new Error(e.message);
}

/** Todas as relações e alocações da empresa (para o mapa e os contadores). */
export const mapaCmdbFn = createServerFn({ method: "GET" }).handler(async () => {
  const { ctx, sb } = await base();
  const [r, a] = await Promise.all([
    sb
      .from("ativo_relacoes")
      .select("id, origem_id, destino_id, tipo")
      .eq("tenant_id", ctx.tenantId)
      .limit(10000),
    sb
      .from("ativo_licenca_alocacoes")
      .select("id, licenca_id, usuario_id, ativo_id")
      .eq("tenant_id", ctx.tenantId)
      .limit(20000),
  ]);
  if (r.error) erro(r.error);
  if (a.error) erro(a.error);
  return {
    relacoes: (r.data ?? []).map((x): Relacao => ({
      id: x.id as string,
      origemId: x.origem_id as string,
      destinoId: x.destino_id as string,
      tipo: x.tipo as TipoRelacao,
    })),
    alocacoes: (a.data ?? []).map((x): Alocacao => ({
      id: x.id as string,
      licencaId: x.licenca_id as string,
      usuarioId: (x.usuario_id as string | null) ?? null,
      ativoId: (x.ativo_id as string | null) ?? null,
    })),
  };
});

export const criarRelacaoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        origemId: z.string().uuid(),
        destinoId: z.string().uuid(),
        tipo: z.enum(TIPOS_RELACAO),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { ctx, sb } = await base();
    const { error } = await sb.from("ativo_relacoes").insert({
      tenant_id: ctx.tenantId,
      origem_id: data.origemId,
      destino_id: data.destinoId,
      tipo: data.tipo,
    });
    if (error) erro(error);
    return { ok: true };
  });

export const removerRelacaoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { ctx, sb } = await base();
    const { error } = await sb
      .from("ativo_relacoes")
      .delete()
      .eq("tenant_id", ctx.tenantId)
      .eq("id", data.id);
    if (error) erro(error);
    return { ok: true };
  });

export const alocarLicencaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        licencaId: z.string().uuid(),
        usuarioId: z.string().uuid().nullable(),
        ativoId: z.string().uuid().nullable(),
      })
      .refine(
        (x) => (x.usuarioId === null) !== (x.ativoId === null),
        "Escolha uma pessoa ou um equipamento.",
      )
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { ctx, sb } = await base();
    const { error } = await sb.from("ativo_licenca_alocacoes").insert({
      tenant_id: ctx.tenantId,
      licenca_id: data.licencaId,
      usuario_id: data.usuarioId,
      ativo_id: data.ativoId,
    });
    if (error) erro(error);
    return { ok: true };
  });

export const liberarLicencaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { ctx, sb } = await base();
    const { error } = await sb
      .from("ativo_licenca_alocacoes")
      .delete()
      .eq("tenant_id", ctx.tenantId)
      .eq("id", data.id);
    if (error) erro(error);
    return { ok: true };
  });

// ------------------------------------------------------------ importação

const texto = (max: number) =>
  z
    .string()
    .max(max)
    .optional()
    .nullable()
    .transform((s) => (s && s.trim() ? s.trim() : null));

const LinhaImportacao = z.object({
  nome: z.string().trim().min(2).max(200),
  tipo: z.enum(TIPOS_ATIVO),
  status: z.enum(STATUS_ATIVO).default("em_uso"),
  categoria: texto(80),
  fabricante: texto(120),
  modelo: texto(120),
  numeroSerie: texto(120),
  patrimonio: texto(60),
  responsavelEmail: texto(200),
  departamento: texto(200),
  localidade: texto(200),
  sistema: texto(200),
  fornecedor: texto(200),
  dataAquisicao: texto(10),
  valorAquisicao: z.number().min(0).nullable().optional(),
  garantiaAte: texto(10),
  vencimento: texto(10),
  quantidadeLicencas: z.number().int().min(1).nullable().optional(),
  observacoes: texto(5000),
});
export type LinhaImportacaoAtivo = z.input<typeof LinhaImportacao>;

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Importa até 2.000 ativos. Departamento, localidade, sistema e
 * fornecedor são achados pelo nome; o responsável, pelo e-mail. O que não
 * for achado fica em branco e vira aviso. Linha com erro não entra.
 */
export const importarAtivosFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ linhas: z.array(z.unknown()).min(1).max(2000) }).parse(d))
  .handler(async ({ data }) => {
    const { ctx, sb } = await base();
    const nomes = async (tabela: string) => {
      const { data: r } = await sb.from(tabela).select("id, nome").eq("tenant_id", ctx.tenantId);
      return new Map((r ?? []).map((x) => [String(x.nome).trim().toLowerCase(), x.id as string]));
    };
    const [dep, loc, sis, forn] = await Promise.all([
      nomes("departamentos"),
      nomes("localidades"),
      nomes("sistemas"),
      nomes("fornecedores"),
    ]);
    const { data: membros } = await sb
      .from("tenant_membros")
      .select("usuario_id")
      .eq("tenant_id", ctx.tenantId);
    const ids = (membros ?? []).map((m) => m.usuario_id as string);
    const porEmail = new Map<string, string>();
    if (ids.length) {
      const { data: us } = await sb.from("usuarios").select("id, email").in("id", ids);
      for (const u of us ?? []) {
        if (u.email) porEmail.set(String(u.email).toLowerCase(), u.id as string);
      }
    }

    const erros: string[] = [];
    const avisos: string[] = [];
    const registros: Record<string, unknown>[] = [];
    data.linhas.forEach((bruta, i) => {
      const n = i + 2; // linha 1 é o cabeçalho
      const p = LinhaImportacao.safeParse(bruta);
      if (!p.success) {
        erros.push(
          `Linha ${n}: ${p.error.issues[0]?.path.join(".") ?? ""} ${p.error.issues[0]?.message ?? "inválida"}`,
        );
        return;
      }
      const l = p.data;
      const achar = (mapa: Map<string, string>, valor: string | null, rotulo: string) => {
        if (!valor) return null;
        const idAchado = mapa.get(valor.toLowerCase());
        if (!idAchado)
          avisos.push(`Linha ${n}: ${rotulo} "${valor}" não cadastrado(a); ficou em branco.`);
        return idAchado ?? null;
      };
      const dataOk = (v: string | null, rotulo: string) => {
        if (!v) return null;
        if (!DATA.test(v)) {
          avisos.push(`Linha ${n}: ${rotulo} "${v}" fora do formato AAAA-MM-DD; ficou em branco.`);
          return null;
        }
        return v;
      };
      registros.push({
        tenant_id: ctx.tenantId,
        nome: l.nome,
        tipo: l.tipo,
        status: l.status,
        categoria: l.categoria,
        fabricante: l.fabricante,
        modelo: l.modelo,
        numero_serie: l.numeroSerie,
        patrimonio: l.patrimonio,
        responsavel_id: achar(porEmail, l.responsavelEmail, "Responsável"),
        departamento_id: achar(dep, l.departamento, "Departamento"),
        localidade_id: achar(loc, l.localidade, "Localidade"),
        sistema_id: achar(sis, l.sistema, "Sistema"),
        fornecedor_id: achar(forn, l.fornecedor, "Fornecedor"),
        data_aquisicao: dataOk(l.dataAquisicao, "Aquisição"),
        valor_aquisicao: l.valorAquisicao ?? null,
        garantia_ate: dataOk(l.garantiaAte, "Garantia"),
        vencimento: dataOk(l.vencimento, "Vencimento"),
        quantidade_licencas: l.quantidadeLicencas ?? null,
        observacoes: l.observacoes,
      });
    });

    let importados = 0;
    for (let i = 0; i < registros.length; i += 200) {
      const lote = registros.slice(i, i + 200);
      const { error } = await sb.from("ativos").insert(lote);
      if (!error) {
        importados += lote.length;
        continue;
      }
      // Lote recusado (ex.: patrimônio repetido): tenta um a um.
      for (const r of lote) {
        const { error: e1 } = await sb.from("ativos").insert(r);
        if (e1) {
          erros.push(
            `"${String(r["nome"])}": ${e1.code === "23505" ? "patrimônio ou número de série já existe" : e1.message}`,
          );
        } else importados++;
      }
    }
    return { importados, erros: erros.slice(0, 50), avisos: avisos.slice(0, 50) };
  });
