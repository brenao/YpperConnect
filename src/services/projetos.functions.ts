import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ResultadoCampo } from "@/repositories/projetos.repo";
import type { Dependencia } from "@/services/dependencias";

/**
 * Server functions do portfólio de projetos.
 *
 * Os repositórios são importados dinamicamente dentro do handler para
 * o driver pg nunca entrar no bundle do navegador. O `import type` do
 * topo é apagado na compilação e não arrasta nada junto.
 */

const STATUS = [
  "backlog",
  "planejamento",
  "execucao",
  "paralisado",
  "cancelado",
  "concluido",
] as const;
const QUADROS = ["backlog", "todo", "doing", "done"] as const;
const NIVEIS = ["alta", "media", "baixa"] as const;
const IMPACTOS = ["alto", "medio", "baixo"] as const;
const UNIDADES = ["horas", "dias"] as const;
const STATUS_RISCO = ["aberto", "monitorado", "mitigado"] as const;

/**
 * Dependência completa: para onde aponta, de que tipo e com quanta
 * defasagem.
 *
 * Os quatro tipos são a nomenclatura do MS Project traduzida, e a
 * defasagem é contada na régua do projeto — dias úteis ou corridos,
 * conforme o cadastro dele.
 *
 * Fica no topo porque serve a dois schemas: o da tarefa, usado pelo
 * diálogo, e o dos vínculos, usado pela grade. Os dois gravam a mesma
 * coisa, e é isso que permite criar o vínculo num lugar e corrigi-lo no
 * outro.
 *
 * O teto de 365 dias para cada lado é o mesmo do CHECK da tabela:
 * defasagem maior que isso é quase sempre erro de digitação, e o
 * cronograma que ela produz ninguém consegue conferir.
 */
const DependenciaSchema = z.object({
  predecessoraId: z.string(),
  tipo: z.enum(["TI", "II", "TT", "IT"]),
  defasagem: z.number().int().min(-365).max(365),
});

/** Quantos acompanhamentos vão no carregamento inicial da tela. */
const ATUALIZACOES_NA_ABERTURA = 12;

async function ctx() {
  const { getUsuarioAtual } = await import("@/services/current-user.server");
  return getUsuarioAtual();
}

export const listarProjetosFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarProjetos } = await import("@/repositories/projetos.repo");
  return listarProjetos(await ctx());
});

/**
 * O que está priorizado e a pessoa não pode abrir.
 *
 * Alimenta a seção de pedido de acesso na lista de projetos. É a mesma
 * visibilidade de nome que o backlog já usava — só que agora na tela
 * onde se procura projeto priorizado, que é onde a porta faltava.
 */
export const listarProjetosSemAcessoFn = createServerFn({ method: "GET" }).handler(async () => {
  const { listarProjetosSemAcesso } = await import("@/repositories/projetos.repo");
  return listarProjetosSemAcesso(await ctx());
});

/** Detalhe completo: tudo o que a tela do projeto precisa, numa ida só. */
export const detalheProjetoFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const r = await import("@/repositories/projetos.repo");
    const usuario = await ctx();

    // `buscarProjeto` recusa projeto fora do alcance do usuário. A rota
    // é uma URL: sem esta checagem, quem tivesse o id de um projeto
    // alheio o abriria à mão.
    const projeto = await r.buscarProjeto(usuario, data.id);
    if (!projeto) return null;

    const [
      tarefas,
      vinculos,
      riscos,
      atualizacoes,
      totalAtualizacoes,
      atencoes,
      baselines,
      planejado,
      planejadoAtual,
      papeis,
    ] = await Promise.all([
      r.listarTarefas(data.id),
      r.listarVinculosTarefas(data.id),
      r.listarRiscos(data.id),
      // Só a janela recente: o acompanhamento é semanal e em um ano são
      // cinquenta registros por projeto. A aba pagina e busca sob
      // demanda em vez de despejar tudo na abertura.
      r.listarAtualizacoes(data.id, { limite: ATUALIZACOES_NA_ABERTURA }),
      r.contarAtualizacoes(data.id),
      r.listarAtencoes(data.id),
      r.listarBaselines(data.id),
      r.baselineOriginal(data.id),
      r.baselineAtual(data.id),
      r.papeisNoProjeto(usuario, data.id),
    ]);

    // Rollup e CPM calculados no servidor: a tela recebe pronto e não
    // precisa reimplementar ponderação nem topologia do grafo.
    const calculadas = r.calcularRollup(tarefas);

    // A folga precisa ser contada na mesma unidade em que o projeto
    // planeja. Em dias corridos, uma folga de "3 dias" poderia ser um
    // fim de semana inteiro e prometer margem que não existe.
    const contarDias = projeto.usaDiasUteis
      ? await (await import("@/integrations/postgres/sla.server")).contadorDeDiasUteis()
      : undefined;

    const cpm = r.calcularCpm(calculadas, vinculos.predecessoras, contarDias);

    return {
      projeto,
      tarefas: calculadas,
      // Map não sobrevive à serialização: vai como objeto simples.
      cpm: Object.fromEntries(cpm),
      vinculos,
      riscos,
      atualizacoes,
      /** Total no banco: a aba mostra "ver todas" quando passa da janela. */
      totalAtualizacoes,
      atencoes,
      baselines,
      /** Primeira baseline: mede o desvio acumulado do plano original. */
      planejado,
      /** Baseline mais recente: diz se o cronograma mudou desde a última foto. */
      planejadoAtual,
      /**
       * Se este usuário pode escrever. Calculado no servidor porque a
       * regra depende de responsáveis por tarefa, que a tela não tem
       * como avaliar — e porque diretoria e portfólio enxergam o
       * projeto sem poder editá-lo.
       */
      /** Escreve andamento: inclui o responsável por tarefa. */
      editavel: papeis.edita,
      /**
       * Responde pelo PLANO: gerente, patrocinador ou admin.
       *
       * A tela precisa dos dois porque os controles se dividem nessa
       * linha — lançar progresso é de quem executa, reorganizar a WBS é
       * de quem responde. Sem isto, o responsável veria botões que o
       * servidor recusa.
       */
      gerencia: papeis.gere,
      /**
       * Instrutor de cronograma ligado para este perfil.
       *
       * Vem junto com o detalhe, e não numa consulta própria: é uma
       * chave que a tela já poderia ter recebido com o resto, e uma
       * requisição a mais para responder um booleano não se paga.
       */
      mostrarCoach: usuario.coachProjetos,
    };
  });

/**
 * Sem `inicio` e `fim`: o período do projeto é derivado das tarefas,
 * recalculado pelo repositório a cada mudança no cronograma.
 */
const ProjetoSchema = z.object({
  nome: z.string().min(3).max(300),
  objetivo: z.string().max(4000).nullable().optional(),
  sponsorId: z.string().nullable().optional(),
  gerenteId: z.string().nullable().optional(),
  status: z.enum(STATUS).optional(),
  usaDiasUteis: z.boolean().optional(),
  /** Cronograma (tarefas com datas) ou ágil (só kanban, com pontos). */
  metodologia: z.enum(["cronograma", "agil"]).optional(),
  /**
   * Sigilo: esconde o projeto de quem não participa dele.
   *
   * Opcional e sem `default`, como os demais booleanos daqui. O padrão
   * é do banco (`sigiloso` nasce 0) e do repositório, e repeti-lo no
   * schema criaria dois lugares para divergir — um payload sem o campo
   * passaria a significar "torne público" em vez de "não mexa nisto".
   */
  sigiloso: z.boolean().optional(),
  /** Investimento previsto. Opcional; a moeda acompanha o valor. */
  capex: z.number().min(0).max(999_999_999).nullable().optional(),
  moeda: z.enum(["BRL", "USD"]).nullable().optional(),
  /** Origem e priorização. Mesmos campos no backlog e fora dele. */
  areaDemandante: z.string().max(160).nullable().optional(),
  justificativa: z.string().max(4000).nullable().optional(),
  valor: z.number().int().min(1).max(5).nullable().optional(),
  esforco: z.number().positive().max(9999).nullable().optional(),
  alcance: z.number().int().min(0).max(1_000_000).nullable().optional(),
  confianca: z.number().int().min(0).max(100).nullable().optional(),
});

export type ProjetoInput = z.infer<typeof ProjetoSchema>;

export const criarProjetoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => ProjetoSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarProjeto } = await import("@/repositories/projetos.repo");
    return { id: await criarProjeto(await ctx(), data) };
  });

const ProjetoUpdateSchema = ProjetoSchema.extend({ id: z.string() });
export type ProjetoUpdateInput = z.infer<typeof ProjetoUpdateSchema>;

export const atualizarProjetoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => ProjetoUpdateSchema.parse(d))
  .handler(async ({ data }) => {
    const { atualizarProjeto } = await import("@/repositories/projetos.repo");
    const { id, ...dados } = data;
    await atualizarProjeto(await ctx(), id, dados);
    return { ok: true };
  });

/** Custo realizado (quanto já foi gasto), para o índice de custo (CPI). */
export const informarCustoRealizadoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ id: z.string(), valor: z.number().min(0).max(999_999_999_999).nullable() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { informarCustoRealizado } = await import("@/repositories/projetos.repo");
    await informarCustoRealizado(await ctx(), data.id, data.valor);
    return { ok: true };
  });

const TarefaBase = z.object({
  paiId: z.string().nullable().optional(),
  nome: z.string().min(3).max(300),
  atividade: z.string().max(200).nullable().optional(),
  inicio: z.coerce.date(),
  /**
   * Término opcional.
   *
   * O formulário de tarefa deixou de perguntá-lo: quem informa é o
   * esforço, e a data final sai do reagendamento, que já conhece a
   * capacidade diária de cada responsável. Perguntar as duas coisas
   * produzia cronograma em que o prazo e o trabalho previsto não
   * conversavam, sem que o sistema soubesse qual dos dois respeitar.
   *
   * Continua aceito porque a grade do cronograma edita o término
   * diretamente, e ali ele é entrada legítima.
   */
  fim: z.coerce.date().optional(),
  /** Esforço previsto. É ele que determina o término. */
  duracao: z.number().positive().max(9999).optional(),
  duracaoUnidade: z.enum(UNIDADES).optional(),
  progresso: z.number().int().min(0).max(100).optional(),
  quadro: z.enum(QUADROS).optional(),
  marco: z.boolean().optional(),
  alocacaoPct: z.number().int().min(0).max(100).nullable().optional(),
  ordem: z.number().int().optional(),
  responsaveis: z.array(z.string()).max(20).optional(),
  /** Mesmo formato da grade: o diálogo também define tipo e defasagem. */
  predecessoras: z.array(DependenciaSchema).max(20).optional(),
});

const TarefaSchema = TarefaBase.extend({ projetoId: z.string() });
export type TarefaInput = z.infer<typeof TarefaSchema>;

export const criarTarefaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => TarefaSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarTarefa } = await import("@/repositories/projetos.repo");
    return { id: await criarTarefa(await ctx(), data) };
  });

const TarefaUpdateSchema = TarefaBase.extend({ id: z.string() });
export type TarefaUpdateInput = z.infer<typeof TarefaUpdateSchema>;

export const atualizarTarefaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => TarefaUpdateSchema.parse(d))
  .handler(async ({ data }) => {
    const { atualizarTarefa } = await import("@/repositories/projetos.repo");
    const { id, ...dados } = data;
    await atualizarTarefa(await ctx(), id, dados);
    return { ok: true };
  });

/**
 * Troca só a situação, direto da lista.
 *
 * Separada de `atualizarProjetoFn` porque aquela reescreve o cadastro
 * inteiro: mandá-la com payload parcial apagaria objetivo, patrocinador
 * e priorização.
 */
export const definirStatusProjetoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string(), status: z.enum(STATUS) }).parse(d))
  .handler(async ({ data }) => {
    const { definirStatusProjeto } = await import("@/repositories/projetos.repo");
    await definirStatusProjeto(await ctx(), data.id, data.status);
    return { ok: true };
  });

/**
 * O que impede a exclusão, para a tela decidir o que oferecer.
 *
 * Consultado ao abrir o diálogo: mostrar "Excluir" e só depois dizer que
 * não dá seria pior do que já mostrar o caminho certo, que é cancelar.
 */
export const impedimentosDeExclusaoFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { impedimentosDeExclusao } = await import("@/repositories/projetos.repo");
    return impedimentosDeExclusao(await ctx(), data.id);
  });

/** Só apaga projeto vazio. Com histórico, o caminho é cancelar. */
export const excluirProjetoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { excluirProjeto } = await import("@/repositories/projetos.repo");
    await excluirProjeto(await ctx(), data.id);
    return { ok: true };
  });

export const moverTarefaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string(), quadro: z.enum(QUADROS) }).parse(d))
  .handler(async ({ data }) => {
    const { moverTarefa } = await import("@/repositories/projetos.repo");
    await moverTarefa(await ctx(), data.id, data.quadro);
    return { ok: true };
  });

export const excluirTarefaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { excluirTarefa } = await import("@/repositories/projetos.repo");
    await excluirTarefa(await ctx(), data.id);
    return { ok: true };
  });

// ------------------------------------------------------- edição inline

const CampoSchema = z.object({
  id: z.string(),
  nome: z.string().min(1).max(300).optional(),
  progresso: z.number().int().min(0).max(100).optional(),
  inicio: z.coerce.date().optional(),
  fim: z.coerce.date().optional(),
  /** Recalcula o término a partir do início. */
  duracao: z.number().positive().max(9999).optional(),
  duracaoUnidade: z.enum(UNIDADES).optional(),
  /**
   * Segunda saída do diálogo de conflito: grava a data assim mesmo e
   * corta as dependências que a impediam. Só tem efeito junto com
   * `inicio` — sem data proposta não há conflito a resolver.
   */
  forcarData: z.boolean().optional(),
  /** Solta a data fixada à mão. É o clique no cadeado da grade. */
  limparRestricao: z.boolean().optional(),
});

export type CampoTarefaInput = z.infer<typeof CampoSchema>;

/**
 * Edição inline de um campo do cronograma.
 *
 * Devolve o `ResultadoCampo` do repositório, não um `{ ok: true }` fixo.
 * É por este retorno que o conflito de data chega à tela: com `ok:
 * false` e o `conflito` preenchido, nada foi gravado e o diálogo tem o
 * mínimo permitido e os vínculos que o impõem. Com `ok: true`, vêm as
 * datas efetivamente gravadas — que podem diferir do que foi digitado,
 * porque o reagendamento roda depois da escrita — e os avisos de
 * superalocação.
 *
 * O tipo de retorno é anotado à mão porque o `import type` do topo é a
 * única referência ao repositório neste arquivo: sem ele o TanStack
 * inferiria o tipo atravessando o import dinâmico.
 */
export const atualizarCampoTarefaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => CampoSchema.parse(d))
  .handler(async ({ data }): Promise<ResultadoCampo> => {
    const { atualizarCampoTarefa } = await import("@/repositories/projetos.repo");
    const { id, ...campos } = data;
    return atualizarCampoTarefa(await ctx(), id, campos);
  });

const VinculosSchema = z.object({
  id: z.string(),
  responsaveis: z.array(z.string()).max(20).optional(),
  predecessoras: z.array(DependenciaSchema).max(20).optional(),
});

export type VinculosTarefaInput = z.infer<typeof VinculosSchema>;
/** Reexportado para a grade tipar o que manda sem importar o repositório. */
export type { Dependencia };

/** Edição em linha de responsável e predecessora, sem tocar no resto. */
export const atualizarVinculosTarefaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => VinculosSchema.parse(d))
  .handler(async ({ data }) => {
    const { atualizarVinculosTarefa } = await import("@/repositories/projetos.repo");
    const { id, ...vinculos } = data;
    await atualizarVinculosTarefa(await ctx(), id, vinculos);
    return { ok: true };
  });

/** Endentar e desendentar pelo teclado, sem tocar no resto da tarefa. */
export const aninharTarefaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ id: z.string(), direcao: z.enum(["dentro", "fora"]) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { aninharTarefa } = await import("@/repositories/projetos.repo");
    await aninharTarefa(await ctx(), data.id, data.direcao);
    return { ok: true };
  });

export const inserirAbaixoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ referenciaId: z.string(), comoFilha: z.boolean() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { inserirAbaixo } = await import("@/repositories/projetos.repo");
    return {
      id: await inserirAbaixo(await ctx(), data.referenciaId, data.comoFilha),
    };
  });

/**
 * Importa um cronograma em CSV.
 *
 * Recebe o arquivo como texto e o lê AQUI, de novo. A tela já leu para
 * mostrar a pré-visualização, mas aquilo é conveniência: aceitar as
 * linhas já estruturadas deixaria gravar um cronograma que nunca passou
 * por validação nenhuma.
 *
 * Erro de formato volta como mensagem única com as primeiras linhas
 * problemáticas. O detalhe completo já está na tela — aqui a mensagem
 * cobre o caso de alguém chamar a função direto.
 */
export const importarCronogramaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        projetoId: z.string(),
        /** Teto de 2 MB: cronograma maior que isso não é cronograma. */
        csv: z.string().max(2_000_000),
        substituir: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { lerCsvCronograma } = await import("@/services/importar-cronograma");
    const leitura = lerCsvCronograma(data.csv);

    if (leitura.erros.length > 0) {
      const partes = leitura.erros
        .slice(0, 5)
        .map((e) => (e.linha !== null ? `Linha ${e.linha}: ${e.mensagem}` : e.mensagem));
      const resto = leitura.erros.length > 5 ? ` (e mais ${leitura.erros.length - 5})` : "";
      throw new Error(`${partes.join(" ")}${resto}`);
    }

    const { importarCronograma } = await import("@/repositories/projetos.repo");
    return importarCronograma(await ctx(), {
      projetoId: data.projetoId,
      linhas: leitura.linhas,
      substituir: data.substituir,
    });
  });

// ---------------------------------------------------------------- baseline

export const salvarBaselineFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        projetoId: z.string(),
        descricao: z.string().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { salvarBaseline } = await import("@/repositories/projetos.repo");
    return {
      id: await salvarBaseline(await ctx(), data.projetoId, data.descricao),
    };
  });

/** Tarefas de uma versão específica, para o histórico de baselines. */
export const tarefasDaBaselineFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ baselineId: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { tarefasDaBaseline } = await import("@/repositories/projetos.repo");
    return { tarefas: await tarefasDaBaseline(data.baselineId) };
  });

// ------------------------------------------------- riscos e acompanhamento

const RiscoSchema = z.object({
  projetoId: z.string(),
  descricao: z.string().min(5),
  probabilidade: z.enum(NIVEIS),
  impacto: z.enum(IMPACTOS),
  mitigacao: z.string().nullable().optional(),
  status: z.enum(STATUS_RISCO).optional(),
});

export type RiscoInput = z.infer<typeof RiscoSchema>;

export const criarRiscoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => RiscoSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarRisco } = await import("@/repositories/projetos.repo");
    return { id: await criarRisco(await ctx(), data) };
  });

/**
 * Sem `projetoId`: um risco não muda de projeto, e aceitar o campo
 * abriria a porta para mover registro de um projeto para outro por
 * payload adulterado.
 */
const RiscoUpdateSchema = RiscoSchema.omit({ projetoId: true }).extend({
  id: z.string(),
});
export type RiscoUpdateInput = z.infer<typeof RiscoUpdateSchema>;

export const atualizarRiscoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => RiscoUpdateSchema.parse(d))
  .handler(async ({ data }) => {
    const { atualizarRisco } = await import("@/repositories/projetos.repo");
    const { id, ...dados } = data;
    await atualizarRisco(await ctx(), id, dados);
    return { ok: true };
  });

const AtualizacaoSchema = z.object({
  projetoId: z.string(),
  dataRef: z.coerce.date(),
  descricao: z.string().nullable().optional(),
  ultimasEntregas: z.string().nullable().optional(),
  proximasEntregas: z.string().nullable().optional(),
});

export type AtualizacaoInput = z.infer<typeof AtualizacaoSchema>;

export const criarAtualizacaoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => AtualizacaoSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarAtualizacao } = await import("@/repositories/projetos.repo");
    return { id: await criarAtualizacao(await ctx(), data) };
  });

const AtualizacaoUpdateSchema = AtualizacaoSchema.omit({
  projetoId: true,
}).extend({
  id: z.string(),
});
export type AtualizacaoUpdateInput = z.infer<typeof AtualizacaoUpdateSchema>;

export const atualizarAtualizacaoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => AtualizacaoUpdateSchema.parse(d))
  .handler(async ({ data }) => {
    const { atualizarAtualizacao } = await import("@/repositories/projetos.repo");
    const { id, ...dados } = data;
    await atualizarAtualizacao(await ctx(), id, dados);
    return { ok: true };
  });

/**
 * Busca no histórico de acompanhamento.
 *
 * Separada do detalhe do projeto porque é sob demanda: a tela abre com
 * a janela recente e só chama isto quando a pessoa digita no campo de
 * busca ou pede para ver tudo. Filtrar no cliente exigiria trazer o
 * histórico inteiro na abertura, que é justamente o que se quer evitar.
 */
export const buscarAtualizacoesFn = createServerFn({ method: "GET" })
  .validator((d: unknown) =>
    z
      .object({
        projetoId: z.string(),
        busca: z.string().max(200).nullable().optional(),
        de: z.coerce.date().nullable().optional(),
        ate: z.coerce.date().nullable().optional(),
        limite: z.number().int().min(1).max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { listarAtualizacoes, contarAtualizacoes } = await import("@/repositories/projetos.repo");
    const { projetoId, ...filtro } = data;
    const [atualizacoes, total] = await Promise.all([
      listarAtualizacoes(projetoId, filtro),
      contarAtualizacoes(projetoId),
    ]);
    return { atualizacoes, total };
  });

const AtencaoSchema = z.object({
  projetoId: z.string(),
  titulo: z.string().min(5).max(300),
  descricao: z.string().nullable().optional(),
  decisaoNecessaria: z.string().nullable().optional(),
  responsavelDecisaoId: z.string().nullable().optional(),
});

export type AtencaoInput = z.infer<typeof AtencaoSchema>;

export const criarAtencaoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => AtencaoSchema.parse(d))
  .handler(async ({ data }) => {
    const { criarAtencao } = await import("@/repositories/projetos.repo");
    return { id: await criarAtencao(await ctx(), data) };
  });

const AtencaoUpdateSchema = AtencaoSchema.omit({ projetoId: true }).extend({
  id: z.string(),
});
export type AtencaoUpdateInput = z.infer<typeof AtencaoUpdateSchema>;

export const atualizarAtencaoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => AtencaoUpdateSchema.parse(d))
  .handler(async ({ data }) => {
    const { atualizarAtencao } = await import("@/repositories/projetos.repo");
    const { id, ...dados } = data;
    await atualizarAtencao(await ctx(), id, dados);
    return { ok: true };
  });

export const resolverAtencaoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { resolverAtencao } = await import("@/repositories/projetos.repo");
    await resolverAtencao(await ctx(), data.id);
    return { ok: true };
  });

/** Desfaz um "resolvido" clicado por engano, preservando a data de abertura. */
export const reabrirAtencaoFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { reabrirAtencao } = await import("@/repositories/projetos.repo");
    await reabrirAtencao(await ctx(), data.id);
    return { ok: true };
  });

/**
 * Números do topo das telas de portfólio.
 *
 * Uma consulta para as três telas — backlog, projetos e diretoria —,
 * respeitando a visibilidade de quem pergunta. Contagens separadas por
 * tela divergem com o tempo, e aí nenhuma é mais confiável.
 */
export const resumoPortfolioFn = createServerFn({ method: "GET" }).handler(async () => {
  const { resumoPortfolio } = await import("@/repositories/projetos.repo");
  return resumoPortfolio(await ctx());
});

/**
 * Reordena arrastando na grade.
 *
 * Só entre tarefas do mesmo nível: mudar de mãe é endentar, e isso tem
 * regras próprias em `aninharTarefa`.
 */
export const moverOrdemTarefaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        id: z.string(),
        alvoId: z.string(),
        posicao: z.enum(["antes", "depois"]),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { moverOrdemTarefa } = await import("@/repositories/projetos.repo");
    await moverOrdemTarefa(await ctx(), data.id, data.alvoId, data.posicao);
    return { ok: true };
  });

// ------------------------------------------------------- projeto ágil

export const PONTOS_CARD = [0, 1, 2, 3, 5, 8, 13, 21, 40, 100] as const;
const PontosSchema = z
  .number()
  .int()
  .refine((n) => (PONTOS_CARD as readonly number[]).includes(n), "Pontos fora da escala")
  .nullable()
  .optional();
const CardBase = z.object({
  nome: z.string().trim().min(3, "Informe o nome do card").max(300),
  descricao: z.string().max(4000).nullable().optional(),
  quadro: z.enum(QUADROS).optional(),
  pontos: PontosSchema,
  /** Estimativa de horas, opcional. */
  horas: z.number().positive().max(9999).nullable().optional(),
  responsaveis: z.array(z.string()).max(20).optional(),
});

export const criarCardFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => CardBase.extend({ projetoId: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { criarCard } = await import("@/repositories/projetos.repo");
    return { id: await criarCard(await ctx(), data) };
  });

export const atualizarCardFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => CardBase.extend({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { atualizarCard } = await import("@/repositories/projetos.repo");
    const { id, ...dados } = data;
    await atualizarCard(await ctx(), id, dados);
    return { ok: true };
  });

export const estadoPokerFn = createServerFn({ method: "GET" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    await ctx();
    const { estadoPoker } = await import("@/repositories/projetos.repo");
    return estadoPoker(data.id);
  });

export const votarPokerFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        id: z.string(),
        valor: z.enum(["0", "1", "2", "3", "5", "8", "13", "21", "40", "100", "?", "cafe"]),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await ctx();
    const { votarPoker } = await import("@/repositories/projetos.repo");
    await votarPoker(data.id, data.valor);
    return { ok: true };
  });

export const revelarPokerFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { revelarPoker } = await import("@/repositories/projetos.repo");
    await revelarPoker(await ctx(), data.id);
    return { ok: true };
  });

export const novaRodadaPokerFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { novaRodadaPoker } = await import("@/repositories/projetos.repo");
    await novaRodadaPoker(await ctx(), data.id);
    return { ok: true };
  });

export const definirPontosFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ id: z.string(), pontos: PontosSchema }).parse(d))
  .handler(async ({ data }) => {
    const { definirPontos } = await import("@/repositories/projetos.repo");
    await definirPontos(await ctx(), data.id, data.pontos ?? null);
    return { ok: true };
  });
