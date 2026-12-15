import { consultar, consultarUm } from "@/integrations/postgres/client.server";
import { paraBool } from "./tipos";

/**
 * Indicadores agregados do painel.
 *
 * As contagens são feitas em SQL, não no cliente: puxar centenas de
 * chamados para contar no navegador desperdiça banda e fica lento
 * quando a base crescer.
 */

export interface ResumoPainel {
  totalChamados: number;
  abertos: number;
  criticos: number;
  vencidos: number;
  /** % de chamados abertos ainda dentro do prazo. */
  aderenciaSla: number;
  artigos: number;
  artigosPendentes: number;
  projetosEmExecucao: number;
  comProblemaVinculado: number;
}

export interface ContagemPrioridade {
  prioridade: string;
  total: number;
}

export interface ContagemTipo {
  tipo: string;
  total: number;
}

export interface VolumeDia {
  dia: string;
  incidentes: number;
  requisicoes: number;
  outros: number;
}

/**
 * Projeto que já foi decidido.
 *
 * O backlog é fila de priorização: contá-lo como projeto infla todo
 * indicador de carteira com o que ninguém aprovou ainda, e a diretoria
 * lê "23 projetos" quando 15 são ideias. Onde a contagem quer dizer
 * "trabalho assumido", o backlog fica fora.
 */
const DECIDIDO = `status <> 'backlog'`;

// ---------------------------------------------------------------------
// Chamados: no Supabase, por empresa. As contas são as mesmas do legado
// e moram em funções do banco (ind_*), que respeitam o RLS.
// ---------------------------------------------------------------------

async function tenantAtual(): Promise<string> {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  return (await getUsuarioAtual()).tenantId;
}

async function rpc<T>(nome: string, args: Record<string, unknown>): Promise<T> {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const { data, error } = await getSupabaseServerClient().rpc(nome, args);
  if (error) throw new Error(`Falha ao calcular indicador (${nome}): ${error.message}`);
  return data as T;
}

const n = (v: unknown): number => Number(v ?? 0);

export async function resumoPainel(): Promise<ResumoPainel> {
  const tenant = await tenantAtual();
  const [r, a] = await Promise.all([
    rpc<Record<string, unknown>>("ind_resumo_chamados", { p_tenant: tenant }),
    rpc<Record<string, unknown>>("ind_resumo_artigos", { p_tenant: tenant }),
  ]);

  const abertos = n(r["abertos"]);
  const vencidos = n(r["vencidos"]);

  return {
    totalChamados: n(r["total"]),
    abertos,
    criticos: n(r["criticos"]),
    vencidos,
    aderenciaSla: abertos === 0 ? 100 : Math.round(((abertos - vencidos) / abertos) * 100),
    artigos: n(a["total"]),
    artigosPendentes: n(a["pendentes"]),
    // Zero até Projetos migrar para o Supabase.
    projetosEmExecucao: 0,
    comProblemaVinculado: n(r["com_problema"]),
  };
}

/** Chamados abertos por prioridade. Prioridade sem nenhum não some. */
export async function abertosPorPrioridade(): Promise<ContagemPrioridade[]> {
  const linhas = await rpc<{ prioridade: string; total: number }[]>("ind_abertos_por_prioridade", {
    p_tenant: await tenantAtual(),
  });
  const mapa = new Map((linhas ?? []).map((l) => [l.prioridade, n(l.total)]));
  return ["P1", "P2", "P3", "P4"].map((p) => ({ prioridade: p, total: mapa.get(p) ?? 0 }));
}

export async function totalPorTipo(): Promise<ContagemTipo[]> {
  const linhas = await rpc<{ tipo: string; total: number }[]>("ind_total_por_tipo", {
    p_tenant: await tenantAtual(),
  });
  return (linhas ?? []).map((l) => ({ tipo: l.tipo, total: n(l.total) }));
}

/**
 * Volume dos últimos 7 dias. Dias sem chamado aparecem como zero — sem
 * isso o gráfico "pula" dias e dá impressão errada de continuidade.
 * "Hoje" é hoje no fuso da empresa.
 */
export async function volumeUltimos7Dias(): Promise<VolumeDia[]> {
  const linhas = await rpc<Record<string, unknown>[]>("ind_volume_7_dias", {
    p_tenant: await tenantAtual(),
  });
  return (linhas ?? []).map((l) => ({
    dia: l["dia"] as string,
    incidentes: n(l["incidentes"]),
    requisicoes: n(l["requisicoes"]),
    outros: n(l["outros"]),
  }));
}

export interface ChamadoResumido {
  id: string;
  codigo: string;
  titulo: string;
  tipo: string;
  prioridade: string;
  status: string;
  prazoSla: Date;
  criadoEm: Date;
  responsavelNome: string | null;
}

/** Fila prioritária: os mais críticos e mais antigos primeiro. */
export async function filaPrioritaria(limite = 5): Promise<ChamadoResumido[]> {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const { data, error } = await getSupabaseServerClient()
    .from("chamados_v")
    .select("id, codigo, titulo, tipo, prioridade, status, prazo_sla, criado_em, responsavel_nome")
    .eq("tenant_id", await tenantAtual())
    .not("status", "in", "(resolvido,fechado)")
    .order("prioridade")
    .order("prazo_sla")
    .limit(limite);
  if (error) throw new Error(`Falha ao carregar a fila prioritária: ${error.message}`);

  return (data ?? []).map((c) => ({
    id: c.id as string,
    codigo: c.codigo as string,
    titulo: c.titulo as string,
    tipo: c.tipo as string,
    prioridade: c.prioridade as string,
    status: c.status as string,
    prazoSla: new Date(c.prazo_sla as string),
    criadoEm: new Date(c.criado_em as string),
    responsavelNome: (c.responsavel_nome as string | null) ?? null,
  }));
}

export interface Recorrencia {
  sistemaNome: string;
  total: number;
}

/** Sistemas com 3+ incidentes abertos — candidatos a análise de causa raiz. */
export async function sistemasRecorrentes(): Promise<Recorrencia[]> {
  const linhas = await rpc<{ sistema_nome: string; total: number }[]>("ind_sistemas_recorrentes", {
    p_tenant: await tenantAtual(),
  });
  return (linhas ?? []).map((l) => ({ sistemaNome: l.sistema_nome, total: n(l.total) }));
}

export interface PeriodoFiltro {
  de?: Date | undefined;
  ate?: Date | undefined;
}

export interface MetricasChamados {
  criados: number;
  atendidos: number;
  backlog: number;
  vencidos: number;
  comPrimeiroRetorno: number;
  dentroSla: number;
  /** % dos atendidos que fecharam dentro do prazo. */
  aderencia: number;
  /** Tempo médio de solução, em horas de relógio. */
  tempoMedioSolucaoH: number;
}

export interface SerieDia {
  dia: string;
  criados: number;
  atendidos: number;
}

export interface ContagemChave {
  chave: string;
  total: number;
  atendidos: number;
}

/**
 * Recorte de período. Sem datas, considera tudo.
 *
 * O filtro incide sobre criado_em: "chamados do período" significa
 * abertos no período, não encerrados nele. Misturar os dois critérios
 * produz indicador que ninguém consegue reconciliar.
 */
function argsPeriodo(p: PeriodoFiltro) {
  return { p_de: p.de?.toISOString() ?? null, p_ate: p.ate?.toISOString() ?? null };
}

export async function metricasChamados(p: PeriodoFiltro = {}): Promise<MetricasChamados> {
  const r = await rpc<Record<string, unknown>>("ind_metricas_chamados", {
    p_tenant: await tenantAtual(),
    ...argsPeriodo(p),
  });

  const atendidos = n(r["atendidos"]);
  const dentroSla = n(r["dentro_sla"]);

  return {
    criados: n(r["criados"]),
    atendidos,
    backlog: n(r["backlog"]),
    vencidos: n(r["vencidos"]),
    comPrimeiroRetorno: n(r["com_retorno"]),
    dentroSla,
    aderencia: atendidos === 0 ? 100 : Math.round((dentroSla / atendidos) * 100),
    tempoMedioSolucaoH: Math.round(n(r["media_horas"]) * 10) / 10,
  };
}

/** Série diária de criados x atendidos no período (máx. 90 dias). */
export async function serieCriadosAtendidos(p: PeriodoFiltro = {}): Promise<SerieDia[]> {
  const de = p.de ?? new Date(Date.now() - 29 * 86_400_000);
  const ate = p.ate ?? new Date();
  const dias = Math.min(
    90,
    Math.max(1, Math.ceil((ate.getTime() - de.getTime()) / 86_400_000) + 1),
  );

  const linhas = await rpc<Record<string, unknown>[]>("ind_serie_criados_atendidos", {
    p_tenant: await tenantAtual(),
    p_de: de.toISOString().slice(0, 10),
    p_qtd: dias,
  });
  return (linhas ?? []).map((l) => ({
    dia: l["dia"] as string,
    criados: n(l["criados"]),
    atendidos: n(l["atendidos"]),
  }));
}

/** Agrupa por prioridade, tipo, status ou equipe, com criados e atendidos. */
async function agrupar(
  por: "prioridade" | "tipo" | "status" | "equipe",
  p: PeriodoFiltro,
): Promise<ContagemChave[]> {
  const linhas = await rpc<Record<string, unknown>[]>("ind_agrupar_chamados", {
    p_tenant: await tenantAtual(),
    p_por: por,
    ...argsPeriodo(p),
  });
  return (linhas ?? []).map((l) => ({
    chave: l["chave"] as string,
    total: n(l["total"]),
    atendidos: n(l["atendidos"]),
  }));
}

export const chamadosPorPrioridade = (p: PeriodoFiltro = {}) => agrupar("prioridade", p);
export const chamadosPorTipo = (p: PeriodoFiltro = {}) => agrupar("tipo", p);
export const chamadosPorStatus = (p: PeriodoFiltro = {}) => agrupar("status", p);
export const chamadosPorEquipe = (p: PeriodoFiltro = {}) => agrupar("equipe", p);

// ---------------------------------------------------------------------
// Projetos: ainda no banco legado; migram com o módulo de Projetos.
// ---------------------------------------------------------------------

export interface MetricasProjetos {
  /**
   * Em andamento: planejamento e execução.
   *
   * Era "tudo que não é backlog", e isso somava paralisados,
   * concluídos e cancelados — a diretoria lia 27 enquanto o menu
   * mostrava 21, e os dois estavam certos para perguntas diferentes.
   * Aqui vale a mesma régua das outras telas: a carteira que consome
   * gente hoje.
   */
  total: number;
  emExecucao: number;
  planejamento: number;
  paralisados: number;
  cancelados: number;
  concluidos: number;
  atrasados: number;
  /** Fila de priorização. Contado à parte, nunca somado ao total. */
  backlog: number;
}

/**
 * Números do portfólio.
 *
 * `total` conta só o que foi decidido. O backlog vem numa chave própria
 * porque é outra pergunta — "quanto trabalho assumimos" e "quanto está
 * esperando decisão" são grandezas diferentes, e somá-las produzia um
 * número que a diretoria lia como compromisso.
 *
 * Cancelado saiu de "parados": paralisado é projeto que pode voltar,
 * cancelado é projeto que acabou. Agrupá-los escondia quanto da carteira
 * simplesmente morreu.
 */
export async function metricasProjetos(): Promise<MetricasProjetos> {
  const r = await consultarUm<MetricasProjetos>(
    `SELECT COUNT(CASE WHEN status IN ('planejamento','execucao') THEN 1 END) AS total,
            COUNT(CASE WHEN status = 'execucao' THEN 1 END) AS em_execucao,
            COUNT(CASE WHEN status = 'planejamento' THEN 1 END) AS planejamento,
            COUNT(CASE WHEN status = 'paralisado' THEN 1 END) AS paralisados,
            COUNT(CASE WHEN status = 'cancelado' THEN 1 END) AS cancelados,
            COUNT(CASE WHEN status = 'concluido' THEN 1 END) AS concluidos,
            COUNT(CASE WHEN status IN ('execucao','planejamento')
                        AND fim < CURRENT_DATE THEN 1 END) AS atrasados,
            COUNT(CASE WHEN status = 'backlog' THEN 1 END) AS backlog
       FROM projetos`,
  );
  return (
    r ?? {
      total: 0,
      emExecucao: 0,
      planejamento: 0,
      paralisados: 0,
      cancelados: 0,
      concluidos: 0,
      atrasados: 0,
      backlog: 0,
    }
  );
}

// -------------------------------------------------- carteira de projetos

export interface MesCarteira {
  /** MM/AA, pronto para o eixo do gráfico. */
  rotulo: string;
  /** true no mês corrente: separa realizado de previsto. */
  atual: boolean;
  /** Concluídos com término naquele mês. */
  entregues: number;
  /** Em planejamento ou execução com término previsto naquele mês. */
  previstos: number;
  /** Cancelados naquele mês. */
  cancelados: number;
}

/** Booleano é SMALLINT 0/1 no schema. */
interface LinhaMesCarteira extends Omit<MesCarteira, "atual"> {
  atual: number;
}

/**
 * Curva da carteira: o que saiu nos últimos meses e o que está previsto
 * para os próximos.
 *
 * Entregue e previsto saem os dois da data `fim` do projeto — é a data
 * que o gerente informou e é contra ela que a diretoria cobra. Usar
 * `atualizado_em` para o entregue faria o projeto pular de mês a cada
 * edição posterior.
 *
 * Projeto ativo com `fim` no passado é contado no mês corrente: ele não
 * foi entregue, então somar no passado inflaria a barra de entregas de
 * um mês que não teve entrega nenhuma.
 *
 * Backlog não entra em "previstos": a data dele é o dia do cadastro, não
 * uma promessa de entrega, e apareceria como um monte de entregas
 * previstas para este mês.
 *
 * Cancelado usa `atualizado_em` por falta de coluna própria — para um
 * projeto cancelado, a última alteração é quase sempre o cancelamento.
 */
export async function carteiraProjetos(mesesAtras = 3, mesesFrente = 6): Promise<MesCarteira[]> {
  const linhas = await consultar<LinhaMesCarteira>(
    `WITH meses AS (
       SELECT generate_series(
                date_trunc('month', CURRENT_DATE) - make_interval(months => :atras::int),
                date_trunc('month', CURRENT_DATE) + make_interval(months => :frente::int),
                INTERVAL '1 month'
              ) AS mes
     )
     SELECT TO_CHAR(m.mes, 'MM/YY') AS rotulo,
            CASE WHEN m.mes = date_trunc('month', CURRENT_DATE) THEN 1 ELSE 0 END AS atual,
            (SELECT COUNT(*) FROM projetos p
              WHERE p.status = 'concluido'
                AND date_trunc('month', p.fim) = m.mes) AS entregues,
            (SELECT COUNT(*) FROM projetos p
              WHERE p.status IN ('planejamento', 'execucao')
                AND GREATEST(
                      date_trunc('month', p.fim),
                      date_trunc('month', CURRENT_DATE)
                    ) = m.mes) AS previstos,
            (SELECT COUNT(*) FROM projetos p
              WHERE p.status = 'cancelado'
                AND date_trunc('month', p.atualizado_em) = m.mes) AS cancelados
       FROM meses m
      ORDER BY m.mes`,
    { atras: mesesAtras, frente: mesesFrente },
  );
  return linhas.map((l) => ({ ...l, atual: paraBool(l.atual) }));
}

export interface CargaGerente {
  gerenteId: string | null;
  gerenteNome: string;
  /** Aguardando decisão: ainda não pesa na agenda, mas é compromisso futuro. */
  backlog: number;
  /** Planejamento e execução: o que a pessoa está tocando agora. */
  emAndamento: number;
  /** Começou e parou. Cada um é uma decisão pendente. */
  paralisados: number;
  /** Dos que andam: com data de término já vencida. */
  atrasados: number;
  /** Dos que andam: sem atualização há mais de 7 dias. */
  semAcompanhamento: number;
}

/**
 * Quantos projetos cada gerente carrega, e em que estado.
 *
 * Projeto sem gerente vira uma linha "Sem gerente" em vez de sumir: é
 * exatamente o caso que a diretoria precisa enxergar.
 *
 * Cancelado e backlog ficam de fora: a tabela responde "quanto cada um
 * está carregando agora", e nem o que morreu nem o que ainda não
 * começou pesam na agenda de ninguém.
 */
export async function projetosPorGerente(): Promise<CargaGerente[]> {
  return consultar<CargaGerente>(
    `SELECT p.gerente_id,
            COALESCE(u.nome, 'Sem gerente') AS gerente_nome,
            COUNT(CASE WHEN p.status = 'backlog' THEN 1 END) AS backlog,
            COUNT(CASE WHEN p.status IN ('planejamento','execucao') THEN 1 END) AS em_andamento,
            COUNT(CASE WHEN p.status = 'paralisado' THEN 1 END) AS paralisados,
            COUNT(CASE WHEN p.status IN ('planejamento', 'execucao')
                        AND p.fim < CURRENT_DATE THEN 1 END) AS atrasados,
            COUNT(CASE WHEN p.status IN ('planejamento', 'execucao')
                        AND CURRENT_DATE - COALESCE(a.ultima, p.criado_em::date) > 7
                       THEN 1 END) AS sem_acompanhamento
       FROM projetos p
       LEFT JOIN usuarios u ON u.id = p.gerente_id
       LEFT JOIN (SELECT projeto_id, MAX(data_ref) AS ultima
                    FROM projeto_atualizacoes GROUP BY projeto_id) a
              ON a.projeto_id = p.id
      -- O backlog entra agora: ele é coluna própria, e um gerente com
      -- oito demandas na fila carrega um compromisso que a tabela
      -- escondia. Encerrados continuam fora — não pesam na agenda de
      -- ninguém.
      WHERE p.status NOT IN ('cancelado', 'concluido')
      GROUP BY p.gerente_id, u.nome
      ORDER BY COUNT(CASE WHEN p.status IN ('planejamento','execucao') THEN 1 END) DESC,
               COUNT(*) DESC`,
  );
}

export interface FiltroPortfolio {
  gerenteId?: string | undefined;
  nome?: string | undefined;
  status?: string | undefined;
}

export interface ProjetoPortfolio {
  id: string;
  nome: string;
  status: string;
  gerenteNome: string | null;
  inicio: Date;
  fim: Date;
  progresso: number;
  /** Progresso esperado hoje, pela última baseline (ou pelas datas, sem baseline). */
  esperado: number;
  capex: number | string | null;
  custoRealizado: number | string | null;
  moeda: string | null;
  diasSemAtualizar: number | null;
  atrasado: boolean;
}

/** Booleano é SMALLINT 0/1 no schema. */
interface LinhaProjetoPortfolio extends Omit<ProjetoPortfolio, "atrasado"> {
  atrasado: number;
}

/**
 * Lista filtrável do portfólio, para a diretoria descer do número
 * agregado até o projeto que o explica.
 *
 * O backlog só aparece se pedido explicitamente pelo filtro de situação.
 * Fora isso, a lista precisa bater com o total dos indicadores acima —
 * uma tabela com mais linhas do que o número que ela detalha é o tipo de
 * incoerência que faz a diretoria desconfiar do painel inteiro.
 *
 * A ordem é a da atenção que cada situação merece, não a alfabética:
 * `ORDER BY p.status` colocava "cancelado" no topo.
 */
export async function portfolio(f: FiltroPortfolio = {}): Promise<ProjetoPortfolio[]> {
  const cond: string[] = [];
  const binds: Record<string, unknown> = {};

  if (f.gerenteId) {
    cond.push(`p.gerente_id = :gerenteId`);
    binds["gerenteId"] = f.gerenteId;
  }
  if (f.status) {
    cond.push(`p.status = :status`);
    binds["status"] = f.status;
  } else {
    cond.push(`p.${DECIDIDO}`);
  }
  if (f.nome) {
    // ILIKE: busca por nome não deve depender de maiúscula.
    cond.push(`p.nome ILIKE :nome`);
    binds["nome"] = `%${f.nome}%`;
  }

  const where = cond.length ? `WHERE ${cond.join(" AND ")}` : "";

  const linhas = await consultar<LinhaProjetoPortfolio>(
    `SELECT p.id, p.nome, p.status, u.nome AS gerente_nome, p.inicio, p.fim,
            COALESCE(ROUND(t.media), 0) AS progresso,
            COALESCE(ROUND(e.esperado), 0) AS esperado,
            p.capex, p.custo_realizado, p.moeda,
            CURRENT_DATE - COALESCE(a.ultima, p.criado_em::date) AS dias_sem_atualizar,
            CASE WHEN p.status IN ('planejamento', 'execucao') AND p.fim < CURRENT_DATE
                 THEN 1 ELSE 0 END AS atrasado
       FROM projetos p
       LEFT JOIN usuarios u ON u.id = p.gerente_id
       -- Ponderado pela duração e só das folhas, igual à lista de
       -- projetos, ao backlog e ao detalhe. A média simples tratava uma
       -- tarefa de 20 dias como uma de 2 e ainda somava as mães, que
       -- são o rollup das filhas: o mesmo projeto aparecia com 67% aqui
       -- e 83% no cronograma.
       LEFT JOIN (SELECT f.projeto_id,
                         SUM(f.progresso::numeric * (f.fim::date - f.inicio::date + 1))
                           / NULLIF(SUM(f.fim::date - f.inicio::date + 1), 0) AS media
                    FROM projeto_tarefas f
                   WHERE f.ativo = true
                     AND NOT EXISTS (SELECT 1 FROM projeto_tarefas c
                                      WHERE c.pai_id = f.id AND c.ativo = true)
                   GROUP BY f.projeto_id) t
              ON t.projeto_id = p.id
       -- Esperado hoje, na mesma régua do detalhe: cada folha vale o
       -- quanto do seu intervalo já passou, ponderado pela duração, com
       -- as datas da última baseline (sem baseline, as datas atuais).
       LEFT JOIN (SELECT f.projeto_id,
                         100 * SUM(LEAST(1, GREATEST(0,
                                 (CURRENT_DATE - COALESCE(bt.inicio, f.inicio::date) + 1)::numeric
                                 / NULLIF(COALESCE(bt.fim, f.fim::date) - COALESCE(bt.inicio, f.inicio::date) + 1, 0)))
                               * (COALESCE(bt.fim, f.fim::date) - COALESCE(bt.inicio, f.inicio::date) + 1))
                           / NULLIF(SUM(COALESCE(bt.fim, f.fim::date) - COALESCE(bt.inicio, f.inicio::date) + 1), 0)
                           AS esperado
                    FROM projeto_tarefas f
                    LEFT JOIN LATERAL (SELECT b.id FROM projeto_baselines b
                                        WHERE b.projeto_id = f.projeto_id
                                        ORDER BY b.versao DESC LIMIT 1) ub ON true
                    LEFT JOIN baseline_tarefas bt ON bt.baseline_id = ub.id AND bt.tarefa_id = f.id
                   WHERE f.ativo = true
                     AND NOT EXISTS (SELECT 1 FROM projeto_tarefas c
                                      WHERE c.pai_id = f.id AND c.ativo = true)
                   GROUP BY f.projeto_id) e
              ON e.projeto_id = p.id
       -- Quando este projeto recebeu atenção pela última vez.
       --
       -- Cinco fontes com peso igual: o acompanhamento escrito, uma
       -- tarefa mexida, um risco ou ponto de atenção registrado, e uma
       -- baseline tirada. Atualizar projeto é binário: ou alguém entrou
       -- nele, ou não.
       --
       -- Era só o acompanhamento escrito, e isso marcava como
       -- abandonado o projeto de quem lançava progresso todo dia. O
       -- alerta dizia "ninguém escreveu", e quem lia entendia "ninguém
       -- entrou aqui".
       LEFT JOIN (
         SELECT projeto_id, MAX(quando) AS ultima FROM (
           SELECT projeto_id, data_ref::timestamp AS quando FROM projeto_atualizacoes
           UNION ALL
           SELECT projeto_id, atualizado_em FROM projeto_tarefas WHERE ativo = true
           UNION ALL
           SELECT projeto_id, criado_em FROM projeto_riscos
           UNION ALL
           SELECT projeto_id, criado_em FROM projeto_atencoes
           UNION ALL
           SELECT projeto_id, criado_em FROM projeto_baselines
         ) f GROUP BY projeto_id) a
              ON a.projeto_id = p.id
       ${where}
      ORDER BY CASE p.status
                 WHEN 'execucao' THEN 1
                 WHEN 'planejamento' THEN 2
                 WHEN 'paralisado' THEN 3
                 WHEN 'backlog' THEN 4
                 WHEN 'concluido' THEN 5
                 WHEN 'cancelado' THEN 6
                 ELSE 7
               END,
               p.fim`,
    binds,
  );
  return linhas.map((l) => ({ ...l, atrasado: paraBool(l.atrasado) }));
}

/** ITIL na visão diretoria: problemas e mudanças. */
export interface MetricasItil {
  problemasAbertos: number;
  mudancasEmAprovacao: number;
  mudancasProximos7Dias: number;
  mudancasConcluidas30Dias: number;
  mudancasFalharam30Dias: number;
}

export async function metricasItil(): Promise<MetricasItil> {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  const sb = getSupabaseServerClient();
  const tenant = await tenantAtual();
  const agora = new Date();
  const em7 = new Date(agora.getTime() + 7 * 86_400_000).toISOString();
  const ha30 = new Date(agora.getTime() - 30 * 86_400_000).toISOString();
  const contar = async (
    q: PromiseLike<{ count: number | null; error: { message: string } | null }>,
  ): Promise<number> => {
    const r = await q;
    if (r.error) throw new Error(`Falha ao calcular indicador ITIL: ${r.error.message}`);
    return r.count ?? 0;
  };
  const base = (t: "chamados" | "mudancas") =>
    sb.from(t).select("id", { count: "exact", head: true }).eq("tenant_id", tenant);
  const [problemas, aprovacao, proximas, concluidas, falharam] = await Promise.all([
    contar(
      base("chamados")
        .eq("tipo", "problema")
        .is("excluido_em", null)
        .not("status", "in", "(resolvido,fechado)"),
    ),
    contar(base("mudancas").eq("status", "em_aprovacao")),
    contar(
      base("mudancas")
        .in("status", ["aprovada", "em_execucao"])
        .gte("inicio_previsto", agora.toISOString())
        .lte("inicio_previsto", em7),
    ),
    contar(base("mudancas").eq("status", "concluida").gte("fim_real", ha30)),
    contar(base("mudancas").eq("status", "falhou").gte("fim_real", ha30)),
  ]);
  return {
    problemasAbertos: problemas,
    mudancasEmAprovacao: aprovacao,
    mudancasProximos7Dias: proximas,
    mudancasConcluidas30Dias: concluidas,
    mudancasFalharam30Dias: falharam,
  };
}
