import { getSupabaseServerClient } from "@/integrations/supabase/server";
import type { ContextoUsuario } from "@/services/current-user.server";
import type {
  AlvoVinculo,
  Ativo,
  AtivoVinculado,
  DetalheAtivo,
  OpcaoSimples,
  OpcoesAtivo,
  StatusAtivo,
  TipoAtivo,
} from "@/models/ativos";
import { ErroDominio } from "./tipos";

/**
 * Ativos de TI / CMDB. SOMENTE SERVIDOR.
 *
 * Leitura para membros internos; escrita só da TI — quem garante é o
 * RLS do banco. As checagens aqui só dão uma mensagem melhor.
 */

function falha(erro: { code?: string; message: string }): never {
  if (erro.code === "P0002") throw new ErroDominio("Ativo não encontrado.");
  if (erro.code === "42501") throw new ErroDominio("Você não tem permissão para alterar ativos.");
  if (erro.code === "23505") {
    if (erro.message.includes("patrimonio")) {
      throw new ErroDominio("Já existe outro ativo com esse número de patrimônio.");
    }
    if (erro.message.includes("serie")) {
      throw new ErroDominio("Já existe outro ativo com esse número de série.");
    }
    throw new ErroDominio("Esse ativo já está ligado a este registro.");
  }
  if (erro.code === "23503") throw new ErroDominio("Um dos cadastros escolhidos não existe mais.");
  throw new Error(erro.message);
}

/** Pode cadastrar e alterar ativos: administrador ou quem tem equipe (TI). */
export function podeGerirAtivos(ctx: ContextoUsuario): boolean {
  return ctx.admin || ctx.equipeId !== null;
}

type Linha = Record<string, unknown>;
const txt = (v: unknown) => (v as string | null) ?? null;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function paraAtivo(r: Linha): Ativo {
  return {
    id: r["id"] as string,
    codigo: r["codigo"] as string,
    nome: r["nome"] as string,
    tipo: r["tipo"] as TipoAtivo,
    categoria: txt(r["categoria"]),
    status: r["status"] as StatusAtivo,
    fabricante: txt(r["fabricante"]),
    modelo: txt(r["modelo"]),
    numeroSerie: txt(r["numero_serie"]),
    patrimonio: txt(r["patrimonio"]),
    responsavelId: txt(r["responsavel_id"]),
    departamentoId: txt(r["departamento_id"]),
    localidadeId: txt(r["localidade_id"]),
    sistemaId: txt(r["sistema_id"]),
    fornecedorId: txt(r["fornecedor_id"]),
    dataAquisicao: txt(r["data_aquisicao"]),
    valorAquisicao: num(r["valor_aquisicao"]),
    garantiaAte: txt(r["garantia_ate"]),
    vencimento: txt(r["vencimento"]),
    quantidadeLicencas: num(r["quantidade_licencas"]),
    observacoes: txt(r["observacoes"]),
    criadoEm: r["criado_em"] as string,
    atualizadoEm: r["atualizado_em"] as string,
  };
}

export interface AtivoInput {
  nome: string;
  tipo: TipoAtivo;
  categoria: string | null;
  status: StatusAtivo;
  fabricante: string | null;
  modelo: string | null;
  numeroSerie: string | null;
  patrimonio: string | null;
  responsavelId: string | null;
  departamentoId: string | null;
  localidadeId: string | null;
  sistemaId: string | null;
  fornecedorId: string | null;
  dataAquisicao: string | null;
  valorAquisicao: number | null;
  garantiaAte: string | null;
  vencimento: string | null;
  quantidadeLicencas: number | null;
  observacoes: string | null;
}

function paraLinha(d: AtivoInput) {
  return {
    nome: d.nome,
    tipo: d.tipo,
    categoria: d.categoria,
    status: d.status,
    fabricante: d.fabricante,
    modelo: d.modelo,
    numero_serie: d.numeroSerie,
    patrimonio: d.patrimonio,
    responsavel_id: d.responsavelId,
    departamento_id: d.departamentoId,
    localidade_id: d.localidadeId,
    sistema_id: d.sistemaId,
    fornecedor_id: d.fornecedorId,
    data_aquisicao: d.dataAquisicao,
    valor_aquisicao: d.valorAquisicao,
    garantia_ate: d.garantiaAte,
    vencimento: d.vencimento,
    quantidade_licencas: d.quantidadeLicencas,
    observacoes: d.observacoes,
  };
}

export async function listarAtivos(ctx: ContextoUsuario): Promise<Ativo[]> {
  const { data, error } = await getSupabaseServerClient()
    .from("ativos")
    .select("*")
    .eq("tenant_id", ctx.tenantId)
    .order("numero", { ascending: false })
    .limit(5000);
  if (error) falha(error);
  return (data ?? []).map(paraAtivo);
}

export async function opcoesAtivo(ctx: ContextoUsuario): Promise<OpcoesAtivo> {
  const sb = getSupabaseServerClient();
  const nomes = (r: { data: Linha[] | null; error: { message: string } | null }) => {
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []).map((x): OpcaoSimples => ({
      id: x["id"] as string,
      nome: x["nome"] as string,
    }));
  };
  const [dep, loc, sis, forn] = await Promise.all([
    sb
      .from("departamentos")
      .select("id, nome")
      .eq("tenant_id", ctx.tenantId)
      .eq("ativo", true)
      .is("excluido_em", null)
      .order("nome"),
    sb
      .from("localidades")
      .select("id, nome")
      .eq("tenant_id", ctx.tenantId)
      .eq("ativo", true)
      .order("nome"),
    sb
      .from("sistemas")
      .select("id, nome")
      .eq("tenant_id", ctx.tenantId)
      .eq("ativo", true)
      .order("nome"),
    sb
      .from("fornecedores")
      .select("id, nome")
      .eq("tenant_id", ctx.tenantId)
      .eq("ativo", true)
      .order("nome"),
  ]);
  return {
    departamentos: nomes(dep),
    localidades: nomes(loc),
    sistemas: nomes(sis),
    fornecedores: nomes(forn),
  };
}

export async function criarAtivo(ctx: ContextoUsuario, d: AtivoInput): Promise<Ativo> {
  if (!podeGerirAtivos(ctx)) throw new ErroDominio("Só a TI cadastra ativos.");
  const { data, error } = await getSupabaseServerClient()
    .from("ativos")
    .insert({ tenant_id: ctx.tenantId, ...paraLinha(d) })
    .select("*")
    .single();
  if (error) falha(error);
  return paraAtivo(data);
}

export async function atualizarAtivo(
  ctx: ContextoUsuario,
  id: string,
  d: AtivoInput,
): Promise<Ativo> {
  if (!podeGerirAtivos(ctx)) throw new ErroDominio("Só a TI altera ativos.");
  const { data, error } = await getSupabaseServerClient()
    .from("ativos")
    .update(paraLinha(d))
    .eq("tenant_id", ctx.tenantId)
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) falha(error);
  if (!data) throw new ErroDominio("Ativo não encontrado.");
  return paraAtivo(data);
}

export async function excluirAtivo(ctx: ContextoUsuario, id: string): Promise<void> {
  if (!podeGerirAtivos(ctx)) throw new ErroDominio("Só a TI exclui ativos.");
  const { error } = await getSupabaseServerClient().rpc("excluir_ativo", { p_id: id });
  if (error) falha(error);
}

/** Chamados e mudanças ligados ao ativo, do mais recente ao mais antigo. */
export async function detalheAtivo(ctx: ContextoUsuario, id: string): Promise<DetalheAtivo> {
  const sb = getSupabaseServerClient();
  const [ca, ma] = await Promise.all([
    sb.from("chamado_ativos").select("chamado_id").eq("tenant_id", ctx.tenantId).eq("ativo_id", id),
    sb.from("mudanca_ativos").select("mudanca_id").eq("tenant_id", ctx.tenantId).eq("ativo_id", id),
  ]);
  if (ca.error) falha(ca.error);
  if (ma.error) falha(ma.error);
  const idsC = (ca.data ?? []).map((r) => r.chamado_id as string);
  const idsM = (ma.data ?? []).map((r) => r.mudanca_id as string);

  const [cs, ms] = await Promise.all([
    idsC.length
      ? sb
          .from("chamados")
          .select("id, codigo, titulo, status, criado_em")
          .eq("tenant_id", ctx.tenantId)
          .in("id", idsC)
          .order("criado_em", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    idsM.length
      ? sb
          .from("mudancas")
          .select("id, codigo, titulo, status, criado_em")
          .eq("tenant_id", ctx.tenantId)
          .in("id", idsM)
          .order("criado_em", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (cs.error) falha(cs.error);
  if (ms.error) falha(ms.error);
  const ligado = (r: Linha) => ({
    id: r["id"] as string,
    codigo: r["codigo"] as string,
    titulo: r["titulo"] as string,
    status: r["status"] as string,
    criadoEm: r["criado_em"] as string,
  });
  return {
    chamados: ((cs.data ?? []) as Linha[]).map(ligado),
    mudancas: ((ms.data ?? []) as Linha[]).map(ligado),
  };
}

// ---------------------------------------------------------------- vínculos

const TABELA: Record<AlvoVinculo, { tabela: string; coluna: string }> = {
  chamado: { tabela: "chamado_ativos", coluna: "chamado_id" },
  mudanca: { tabela: "mudanca_ativos", coluna: "mudanca_id" },
};

const ABERTOS = ["novo", "triagem", "em_andamento", "aguardando"];

/**
 * Ativos ligados a um chamado ou mudança, cada um com quantos chamados
 * em aberto ele tem (fora o próprio chamado): é o impacto da mudança e
 * o sinal de que o problema é maior que este chamado.
 */
export async function ativosVinculados(
  ctx: ContextoUsuario,
  alvo: AlvoVinculo,
  alvoId: string,
): Promise<AtivoVinculado[]> {
  const sb = getSupabaseServerClient();
  const { tabela, coluna } = TABELA[alvo];
  const v = await sb
    .from(tabela)
    .select("ativo_id")
    .eq("tenant_id", ctx.tenantId)
    .eq(coluna, alvoId);
  if (v.error) falha(v.error);
  const ids = (v.data ?? []).map((r) => (r as Linha)["ativo_id"] as string);
  if (!ids.length) return [];

  const [as, ca] = await Promise.all([
    sb
      .from("ativos")
      .select("id, codigo, nome, tipo, status")
      .eq("tenant_id", ctx.tenantId)
      .in("id", ids)
      .order("numero"),
    sb
      .from("chamado_ativos")
      .select("ativo_id, chamado_id")
      .eq("tenant_id", ctx.tenantId)
      .in("ativo_id", ids),
  ]);
  if (as.error) falha(as.error);
  if (ca.error) falha(ca.error);

  // Quais desses chamados ainda estão em aberto.
  const idsChamados = [
    ...new Set(((ca.data ?? []) as Linha[]).map((r) => r["chamado_id"] as string)),
  ];
  const emAberto = new Set<string>();
  if (idsChamados.length) {
    const st = await sb
      .from("chamados")
      .select("id")
      .eq("tenant_id", ctx.tenantId)
      .in("id", idsChamados)
      .in("status", ABERTOS);
    if (st.error) falha(st.error);
    for (const r of st.data ?? []) emAberto.add(r.id as string);
  }

  const abertos = new Map<string, number>();
  for (const r of (ca.data ?? []) as Linha[]) {
    if (!emAberto.has(r["chamado_id"] as string)) continue;
    if (alvo === "chamado" && r["chamado_id"] === alvoId) continue;
    const a = r["ativo_id"] as string;
    abertos.set(a, (abertos.get(a) ?? 0) + 1);
  }
  return ((as.data ?? []) as Linha[]).map((r) => ({
    id: r["id"] as string,
    codigo: r["codigo"] as string,
    nome: r["nome"] as string,
    tipo: r["tipo"] as TipoAtivo,
    status: r["status"] as StatusAtivo,
    chamadosAbertos: abertos.get(r["id"] as string) ?? 0,
  }));
}

export async function vincularAtivo(
  ctx: ContextoUsuario,
  alvo: AlvoVinculo,
  alvoId: string,
  ativoId: string,
): Promise<void> {
  if (!podeGerirAtivos(ctx)) throw new ErroDominio("Só a TI liga ativos.");
  const { tabela, coluna } = TABELA[alvo];
  const { error } = await getSupabaseServerClient()
    .from(tabela)
    .insert({ tenant_id: ctx.tenantId, [coluna]: alvoId, ativo_id: ativoId });
  if (error) falha(error);
}

export async function desvincularAtivo(
  ctx: ContextoUsuario,
  alvo: AlvoVinculo,
  alvoId: string,
  ativoId: string,
): Promise<void> {
  if (!podeGerirAtivos(ctx)) throw new ErroDominio("Só a TI desliga ativos.");
  const { tabela, coluna } = TABELA[alvo];
  const { error } = await getSupabaseServerClient()
    .from(tabela)
    .delete()
    .eq("tenant_id", ctx.tenantId)
    .eq(coluna, alvoId)
    .eq("ativo_id", ativoId);
  if (error) falha(error);
}
