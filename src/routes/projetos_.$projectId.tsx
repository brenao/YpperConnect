import { useMemo, useState } from "react";
import { HorasProjeto } from "@/views/horas-projeto";
import { gerarXmlMsProject } from "@/models/exportar-msproject";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, FileDown, Loader2, Lock, Plus } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/views/app-shell";
import { ProjectDialog } from "@/views/project-dialogs";
import { ProjectKanban } from "@/views/project-kanban";
import { TaskDialog } from "@/views/task-dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Tarefa, TarefaCalculada } from "@/repositories/projetos.repo";
import {
  detalheProjetoFn,
  buscarAtualizacoesFn,
  criarRiscoFn,
  atualizarRiscoFn,
  criarAtualizacaoFn,
  atualizarAtualizacaoFn,
  criarAtencaoFn,
  atualizarAtencaoFn,
  resolverAtencaoFn,
  reabrirAtencaoFn,
  type RiscoInput,
  type RiscoUpdateInput,
  type AtualizacaoInput,
  type AtualizacaoUpdateInput,
  type AtencaoInput,
  type AtencaoUpdateInput,
} from "@/services/projetos.functions";
import { listarRecursosFn } from "@/services/recursos.functions";
import { listarSolicitacoesParaAprovarFn } from "@/services/acesso-projeto.functions";
import { ProjectSchedule } from "@/views/project-schedule";
import { ProjectTasks } from "@/views/project-tasks";
import { ProjectBaseline } from "@/views/project-baseline";
import { PainelValorAgregado } from "@/views/project-evm";
import { sessaoFn } from "@/services/sessao.functions";
import { ProjectCoach, type AcaoDisponivel } from "@/views/project-coach";
import { useConfiguracaoProjetos } from "@/views/use-configuracao-projetos";
import type { AcaoCoach } from "@/services/ai-project-coach.functions";
import { PainelAtencoes, PainelAtualizacoes, PainelRiscos } from "@/views/project-registros";
import { PainelAcessos } from "@/views/project-acessos";
import { SeletorStatusProjeto } from "@/views/seletor-status-projeto";
import {
  compararComBaseline,
  diasSemAtualizar,
  progressoEsperado,
  progressoReal,
  resumoParaIa,
  semaforoAtualizacao,
  semaforoPrazo,
  SEMAFORO_CLASSE,
  SEMAFORO_PRAZO_LABEL,
} from "@/services/projeto-metricas";
import { fmt, inicioDoDia } from "@/lib/datas";
import { cn } from "@/lib/utils";
import { CardAgil } from "@/views/card-agil";
import type { QuadroTarefa } from "@/repositories/projetos.repo";

export const Route = createFileRoute("/projetos_/$projectId")({
  component: DetalheProjeto,
});

/** Teto do histórico quando a pessoa pede para ver tudo ou busca por texto. */
const LIMITE_HISTORICO = 200;

/** Ordena a WBS: filhas logo abaixo da mãe, com nível para indentar. */
function achatarWbs(tarefas: TarefaCalculada[]): { tarefa: TarefaCalculada; nivel: number }[] {
  const porPai = new Map<string | null, TarefaCalculada[]>();
  for (const t of tarefas) {
    const chave = t.paiId ?? null;
    porPai.set(chave, [...(porPai.get(chave) ?? []), t]);
  }

  const saida: { tarefa: TarefaCalculada; nivel: number }[] = [];
  // Guarda contra ciclo em pai_id, que o banco não impede além do self.
  const visitados = new Set<string>();

  function descer(paiId: string | null, nivel: number) {
    for (const t of porPai.get(paiId) ?? []) {
      if (visitados.has(t.id)) continue;
      visitados.add(t.id);
      saida.push({ tarefa: t, nivel });
      descer(t.id, nivel + 1);
    }
  }

  descer(null, 0);
  // Órfãs (pai excluído) entram no fim para não sumirem da tela.
  for (const t of tarefas) {
    if (!visitados.has(t.id)) saida.push({ tarefa: t, nivel: 0 });
  }
  return saida;
}

/**
 * Só os ids das predecessoras, por tarefa.
 *
 * A grade precisa do vínculo inteiro — tipo e defasagem — porque é ela
 * que os edita. Gantt, instrutor e o formulário de tarefa só perguntam
 * "de quem esta tarefa depende", e dar a aresta completa a eles
 * obrigaria os três a conhecer uma estrutura que não usam.
 */
function somenteIds(
  predecessoras: Record<string, { predecessoraId: string }[]>,
): Record<string, string[]> {
  const saida: Record<string, string[]> = {};
  for (const [tarefaId, lista] of Object.entries(predecessoras)) {
    saida[tarefaId] = lista.map((d) => d.predecessoraId);
  }
  return saida;
}

function DetalheProjeto() {
  const { projectId } = Route.useParams();
  const router = useRouter();
  const qc = useQueryClient();

  const sessaoPlano = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const pro = sessaoPlano.data?.plano?.nivel === "pro";
  const q = useQuery({
    queryKey: ["projeto", projectId],
    queryFn: () => detalheProjetoFn({ data: { id: projectId } }),
  });
  const recursosQuery = useQuery({
    queryKey: ["recursos"],
    queryFn: () => listarRecursosFn(),
  });

  const [editando, setEditando] = useState<Tarefa | undefined>(undefined);
  const [tarefaAberta, setTarefaAberta] = useState(false);
  // Projeto ágil: o card abre o próprio diálogo (com o planning poker).
  const [cardAberto, setCardAberto] = useState<{
    card: Tarefa | null;
    quadro: QuadroTarefa;
  } | null>(null);
  // Botões do Instrutor: cada número que muda abre o diálogo correspondente.
  const [sinais, setSinais] = useState({ risco: 0, atencao: 0, acompanhamento: 0, baseline: 0 });
  const [novoMarco, setNovoMarco] = useState(false);
  const { acompanhamento } = useConfiguracaoProjetos();

  /**
   * Busca no histórico de acompanhamento.
   *
   * O detalhe do projeto traz só a janela recente — em um ano são
   * cinquenta registros por projeto, e despejar tudo na abertura
   * transforma a aba num paredão. Esta consulta só dispara quando a
   * pessoa digita algo ou pede para ver tudo, e vai ao banco em vez de
   * filtrar em memória: filtrar no cliente exigiria carregar o
   * histórico inteiro, que é justamente o que se está evitando.
   */
  const [buscaTexto, setBuscaTexto] = useState("");
  const [verTodas, setVerTodas] = useState(false);

  const termo = buscaTexto.trim();
  const historicoAtivo = termo.length > 0 || verTodas;

  const historico = useQuery({
    queryKey: ["projeto-atualizacoes", projectId, termo, verTodas],
    queryFn: () =>
      buscarAtualizacoesFn({
        data: {
          projetoId: projectId,
          busca: termo.length > 0 ? termo : null,
          limite: LIMITE_HISTORICO,
        },
      }),
    enabled: historicoAtivo,
  });

  /**
   * Pedidos de acesso pendentes, só para o contador da aba.
   *
   * A aba "Acesso" não se anuncia sozinha: sem o número ao lado do
   * rótulo, um pedido esperando aprovação fica invisível para quem abre
   * o projeto pelo cronograma — que é como todo mundo abre.
   */
  const pedidos = useQuery({
    queryKey: ["solicitacoes-aprovar"],
    queryFn: () => listarSolicitacoesParaAprovarFn({ data: { incluirDecididas: false } }),
    enabled: q.data?.editavel ?? false,
  });

  // A tela espelha a regra do repositório, mas não a recalcula: os dois
  // papéis do detalhe já vêm decididos pelo servidor.
  const recursos = useMemo(() => recursosQuery.data?.recursos ?? [], [recursosQuery.data]);

  const nomeRecurso = (id: string) => recursos.find((r) => r.id === id)?.nome ?? "—";

  const erro = (e: Error) => toast.error("Não foi possível salvar", { description: e.message });
  function invalidar() {
    qc.invalidateQueries({ queryKey: ["projeto", projectId] });
    qc.invalidateQueries({ queryKey: ["projetos"] });
    // O histórico é consulta própria: sem isto, editar um acompanhamento
    // com a busca aberta deixaria o texto antigo na tela.
    qc.invalidateQueries({ queryKey: ["projeto-atualizacoes", projectId] });
  }

  const novoRisco = useMutation({
    mutationFn: (v: RiscoInput) => criarRiscoFn({ data: v }),
    onSuccess: () => {
      invalidar();
      toast.success("Risco registrado");
    },
    onError: erro,
  });

  const editarRisco = useMutation({
    mutationFn: (v: RiscoUpdateInput) => atualizarRiscoFn({ data: v }),
    onSuccess: () => {
      invalidar();
      toast.success("Risco atualizado");
    },
    onError: erro,
  });

  const novaAtualizacao = useMutation({
    mutationFn: (v: AtualizacaoInput) => criarAtualizacaoFn({ data: v }),
    onSuccess: () => {
      invalidar();
      toast.success("Atualização registrada");
    },
    onError: erro,
  });

  const editarAtualizacao = useMutation({
    mutationFn: (v: AtualizacaoUpdateInput) => atualizarAtualizacaoFn({ data: v }),
    onSuccess: () => {
      invalidar();
      toast.success("Acompanhamento atualizado");
    },
    onError: erro,
  });

  const novaAtencao = useMutation({
    mutationFn: (v: AtencaoInput) => criarAtencaoFn({ data: v }),
    onSuccess: () => {
      invalidar();
      toast.success("Ponto de atenção registrado");
    },
    onError: erro,
  });

  const editarAtencao = useMutation({
    mutationFn: (v: AtencaoUpdateInput) => atualizarAtencaoFn({ data: v }),
    onSuccess: () => {
      invalidar();
      toast.success("Ponto de atenção atualizado");
    },
    onError: erro,
  });

  const resolver = useMutation({
    mutationFn: (id: string) => resolverAtencaoFn({ data: { id } }),
    onSuccess: () => {
      invalidar();
      toast.success("Ponto de atenção resolvido");
    },
    onError: erro,
  });

  /**
   * Reabrir existe porque resolver era caminho de mão única: um clique
   * errado tirava o item da lista de pendências e a única saída era
   * cadastrar de novo, perdendo a data de abertura — que é justamente o
   * número que diz há quanto tempo a decisão está parada.
   */
  const reabrir = useMutation({
    mutationFn: (id: string) => reabrirAtencaoFn({ data: { id } }),
    onSuccess: () => {
      invalidar();
      toast.success("Ponto de atenção reaberto");
    },
    onError: erro,
  });

  if (q.isPending) {
    return (
      <AppShell title="Projeto" subtitle="Carregando...">
        <p className="flex items-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando projeto...
        </p>
      </AppShell>
    );
  }

  if (q.error || !q.data) {
    return (
      <AppShell title="Projeto" subtitle="Não encontrado">
        <div className="panel p-6 text-sm">
          <p className="text-muted-foreground">
            {q.error ? String(q.error) : "Este projeto não existe ou foi removido."}
          </p>
          <Link to="/projetos" className="mt-3 inline-flex items-center gap-1 text-primary">
            <ArrowLeft className="size-4" /> Voltar ao portfólio
          </Link>
        </div>
      </AppShell>
    );
  }

  const {
    projeto,
    tarefas,
    cpm,
    vinculos,
    riscos,
    atualizacoes,
    totalAtualizacoes,
    atencoes,
    baselines,
    planejado,
    planejadoAtual,
    editavel,
    gerencia,
    mostrarCoach,
  } = q.data;

  const agil = projeto.metodologia === "agil";
  const wbs = achatarWbs(tarefas);
  const predecessorasIds = somenteIds(vinculos.predecessoras);
  const folhas = tarefas.filter((t) => !t.ehPai);
  const concluidas = folhas.filter((t) => t.quadro === "done").length;

  const hoje = inicioDoDia(new Date());
  const esperado = progressoEsperado(tarefas, planejado, hoje);
  const progresso = progressoReal(tarefas);
  /**
   * Prazo vencido é o `atrasado` de baixo, declarado antes para o
   * semáforo poder usá-lo: data no passado sem o projeto ter encerrado.
   *
   * Entra no semáforo porque o desvio sozinho não bastava — 83% contra
   * 86% esperado fica dentro da tolerância, e o projeto aparecia como
   * "risco de atraso" aqui enquanto a lista dizia "Atrasado". Dois
   * veredictos para a mesma pergunta fazem a tela inteira perder
   * credibilidade.
   */
  const prazoVencido =
    new Date(projeto.fim) < new Date() &&
    (projeto.status === "execucao" || projeto.status === "planejamento");
  const semPrazo = semaforoPrazo(esperado, progresso, prazoVencido);

  // As métricas usam a janela recente, não o resultado da busca: elas
  // perguntam "quando foi a última atualização", e a mais recente está
  // sempre no topo da janela. Alimentá-las com o filtro faria o semáforo
  // mudar de cor conforme o que a pessoa digita no campo de busca.
  const semAcompanhamento = semaforoAtualizacao(atualizacoes, hoje);
  const semAtualizar = diasSemAtualizar(atualizacoes, hoje);
  const estadoBaseline = compararComBaseline(tarefas, planejadoAtual);

  /**
   * Botões do Instrutor. Seguem as mesmas permissões dos botões da tela:
   * cronograma e registros com `editavel`, baseline com `gerencia`.
   */
  const abrirTarefa = (t: Tarefa | undefined, marco = false) => {
    setNovoMarco(marco);
    setEditando(t);
    setTarefaAberta(true);
  };
  const sinal = (k: keyof typeof sinais) => setSinais((s) => ({ ...s, [k]: s[k] + 1 }));
  const semResponsavel = folhas.find((t) => (vinculos.responsaveis[t.id] ?? []).length === 0);
  const semPredecessora = folhas
    .slice(1)
    .find((t) => (vinculos.predecessoras[t.id] ?? []).length === 0);
  const acoesCoach: Partial<Record<AcaoCoach, AcaoDisponivel>> = {
    ...(editavel
      ? {
          criar_tarefa: { rotulo: "Criar tarefa", executar: () => abrirTarefa(undefined) },
          criar_marco: { rotulo: "Criar marco", executar: () => abrirTarefa(undefined, true) },
          ...(semResponsavel
            ? {
                definir_responsaveis: {
                  rotulo: `Definir responsável: ${semResponsavel.nome}`,
                  executar: () => abrirTarefa(semResponsavel),
                },
              }
            : {}),
          ...(semPredecessora
            ? {
                definir_predecessoras: {
                  rotulo: `Definir predecessora: ${semPredecessora.nome}`,
                  executar: () => abrirTarefa(semPredecessora),
                },
              }
            : {}),
          criar_risco: { rotulo: "Criar risco", executar: () => sinal("risco") },
          registrar_atencao: {
            rotulo: "Registrar ponto de atenção",
            executar: () => sinal("atencao"),
          },
          ...(acompanhamento
            ? {
                registrar_acompanhamento: {
                  rotulo: "Registrar acompanhamento",
                  executar: () => sinal("acompanhamento"),
                },
              }
            : {}),
        }
      : {}),
    ...(gerencia
      ? { salvar_baseline: { rotulo: "Salvar baseline", executar: () => sinal("baseline") } }
      : {}),
  };

  /**
   * Dois papéis, e não um: `editavel` e `gerencia` vêm do servidor.
   *
   * `editavel` é quem escreve ANDAMENTO — inclui o responsável por
   * tarefa, que lança o próprio progresso. `gerencia` é quem responde
   * pelo PLANO — gerente, patrocinador e admin.
   *
   * A distinção existe porque um fornecedor com uma tarefa no projeto
   * podia reorganizar a WBS inteira do cliente. Repetir a regra aqui
   * criaria duas versões dela para divergir; a tela só distribui os
   * controles entre os dois.
   */

  const atencoesAbertas = atencoes.filter((a) => a.status === "aberto");
  const riscosAbertos = riscos.filter((r) => r.status !== "mitigado");
  // Mesmo teste do semáforo, para o aviso e a cor nunca discordarem.
  const atrasado = prazoVencido;

  const pendentesAcesso = (pedidos.data ?? []).filter((s) => s.projetoId === projectId).length;

  /**
   * A aba de acesso aparece para todo participante.
   *
   * Decidir pedido continua sendo de quem responde pelo projeto — é o
   * `editavel={gerencia}` do painel —, mas VER quem tem acesso é
   * informação de quem está no projeto. A regra geral é que todo mundo
   * enxerga a existência de todo projeto e pede acesso quando precisa;
   * esconder a lista de participantes de quem já participa andaria na
   * direção contrária.
   */
  const mostrarAcesso = editavel || projeto.sigiloso;

  // Com busca ou "ver todas", a lista vem da consulta sob demanda;
  // caso contrário, da janela que veio no detalhe.
  const atualizacoesVisiveis = historicoAtivo ? (historico.data?.atualizacoes ?? []) : atualizacoes;

  return (
    <AppShell
      title={projeto.nome}
      subtitle={`${projeto.gerenteNome ?? "Sem gerente"} · ${fmt(projeto.inicio)} — ${fmt(projeto.fim)}`}
      actions={
        // Editar o cadastro do projeto é do gerente: nome, objetivo,
        // patrocinador e sigilo descrevem o projeto, não o trabalho.
        gerencia ? (
          <ProjectDialog
            project={projeto}
            trigger={
              <Button variant="outline" size="sm">
                Editar projeto
              </Button>
            }
          />
        ) : undefined
      }
    >
      <div className="space-y-4">
        {/* Volta no histórico em vez de navegar para a rota.

            Um link constrói uma URL nova e limpa, e os filtros do
            portfólio vivem na barra de endereços: quem filtrou por área,
            entrou num projeto e voltou perdia o recorte e tinha de
            refazê-lo a cada consulta.

            O `to` continua ali para quem chegou por link direto — sem
            histórico para onde voltar, o botão precisa ter um destino. */}
        <Button
          variant="ghost"
          size="sm"
          className="h-auto gap-1 px-1 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => {
            if (window.history.length > 1) router.history.back();
            else void router.navigate({ to: "/projetos" });
          }}
        >
          <ArrowLeft className="size-3.5" /> Portfólio
        </Button>

        <section
          className={cn(
            "grid gap-3 sm:grid-cols-2",
            acompanhamento ? "xl:grid-cols-5" : "xl:grid-cols-4",
          )}
        >
          <div className="panel p-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Situação</p>
            {/* Trocar a situação aqui, e não só no card do portfólio:
                quem está olhando o cronograma é justamente quem sabe
                que o projeto paralisou. É o mesmo componente da lista.

                Segue `gerencia`: paralisar ou encerrar um projeto é
                decisão de quem responde por ele, não de quem executa
                uma tarefa dentro dele. */}
            <div className="mt-2">
              <SeletorStatusProjeto
                projetoId={projectId}
                status={projeto.status}
                editavel={gerencia}
              />
            </div>
            {/* O sigilo fica ao lado da situação porque é da mesma
                natureza: descreve o projeto como um todo, e quem abre
                precisa saber que o que está lendo não é público. */}
            {projeto.sigiloso ? (
              <p className="mt-1.5 flex items-center gap-1 text-xs text-warning">
                <Lock className="size-3.5" /> Sigiloso
              </p>
            ) : null}
            {atrasado ? (
              <p className="mt-1.5 flex items-center gap-1 text-xs text-destructive">
                <AlertTriangle className="size-3.5" /> Prazo vencido
              </p>
            ) : null}
            {!estadoBaseline.temBaseline ? (
              <p className="mt-1.5 flex items-center gap-1 text-xs text-warning">
                <AlertTriangle className="size-3.5" /> Sem baseline
              </p>
            ) : null}
          </div>

          {/* Esperado x real: o número que diz se o projeto está em dia. */}
          <div className="panel p-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Progresso</p>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold">{progresso}%</span>
              <span className="text-xs text-muted-foreground">de {esperado}% esperado</span>
            </p>
            <Progress value={progresso} className="mt-2" />
            <p className="mt-1 flex items-center gap-1.5 text-xs">
              <span
                className={cn(
                  "inline-block rounded-md border px-1.5 py-0.5 font-medium",
                  SEMAFORO_CLASSE[semPrazo],
                )}
              >
                {SEMAFORO_PRAZO_LABEL[semPrazo].toLowerCase()}
              </span>
              <span className="text-muted-foreground">
                {concluidas} de {folhas.length} tarefa(s)
              </span>
            </p>
          </div>

          <div className="panel p-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Riscos abertos</p>
            <p
              className={cn(
                "mt-1 font-mono text-2xl font-semibold",
                riscosAbertos.length ? "text-warning" : "",
              )}
            >
              {riscosAbertos.length}
            </p>
            {atencoesAbertas.length > 0 ? (
              <p className="mt-1 text-xs text-destructive">
                {atencoesAbertas.length} decisão(ões) pendente(s)
              </p>
            ) : null}
          </div>

          {acompanhamento ? (
            <div className="panel p-4">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Acompanhamento
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold">
                {semAtualizar === null ? "—" : `${semAtualizar}d`}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs">
                <span
                  className={cn(
                    "inline-block rounded-md border px-1.5 py-0.5 font-medium",
                    SEMAFORO_CLASSE[semAcompanhamento],
                  )}
                >
                  {semAcompanhamento === "verde"
                    ? "em dia"
                    : semAcompanhamento === "amarelo"
                      ? "atrasado"
                      : "sem registro"}
                </span>
                <span className="text-muted-foreground">desde a última atualização</span>
              </p>
            </div>
          ) : null}

          {/* Investimento aparece sempre, mesmo sem valor: a ausência é
              informação. Com CAPEX e custo realizado, vira valor agregado
              (SPI e CPI). */}
          <PainelValorAgregado
            pro={pro}
            projetoId={projectId}
            capex={projeto.capex}
            moeda={projeto.moeda}
            custoRealizado={projeto.custoRealizado ?? null}
            custoRealizadoEm={projeto.custoRealizadoEm ?? null}
            esperado={esperado}
            real={progresso}
            gerencia={gerencia}
            onSalvo={invalidar}
          />
        </section>

        {projeto.objetivo ? (
          <section className="panel p-5">
            <h2 className="text-sm font-semibold">Objetivo</h2>
            <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">
              {projeto.objetivo}
            </p>
          </section>
        ) : null}

        {/* Ágil: sem cronograma, Gantt e baseline; o kanban é o plano. */}
        <Tabs defaultValue={agil ? "kanban" : "tarefas"} key={agil ? "agil" : "cronograma"}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              {agil ? null : <TabsTrigger value="tarefas">Cronograma</TabsTrigger>}
              {agil ? null : <TabsTrigger value="gantt">Gantt</TabsTrigger>}
              <TabsTrigger value="kanban">Kanban</TabsTrigger>
              {pro ? <TabsTrigger value="horas">Horas</TabsTrigger> : null}
              {mostrarAcesso ? (
                <TabsTrigger value="acesso" className="gap-1.5">
                  Acesso
                  {pendentesAcesso > 0 ? (
                    <span className="rounded-full bg-warning px-1.5 text-[10px] font-semibold text-background">
                      {pendentesAcesso}
                    </span>
                  ) : null}
                </TabsTrigger>
              ) : null}
            </TabsList>
            {agil && gerencia ? (
              <Button
                size="sm"
                className="gap-1.5"
                onClick={() => setCardAberto({ card: null, quadro: "backlog" })}
              >
                <Plus className="size-3.5" /> Novo card
              </Button>
            ) : null}
            {pro && !agil ? (
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5 text-muted-foreground"
                title="Arquivo XML que o Microsoft Project abre (Arquivo › Abrir)"
                onClick={() => {
                  const iso = (d: Date | string) =>
                    (typeof d === "string" ? new Date(d) : d).toISOString().slice(0, 10);
                  const xml = gerarXmlMsProject({
                    nomeProjeto: projeto.nome,
                    inicioProjeto: iso(projeto.inicio),
                    fimProjeto: iso(projeto.fim),
                    tarefas: tarefas.map((t) => ({
                      id: t.id,
                      paiId: t.paiId,
                      nome: t.nome,
                      inicio: iso(t.inicio),
                      fim: iso(t.fim),
                      progresso: t.progresso,
                      marco: t.marco,
                      duracao: t.duracao,
                      duracaoUnidade: t.duracaoUnidade,
                      ordem: t.ordem,
                      restricaoInicio: t.restricaoInicio ? iso(t.restricaoInicio) : null,
                    })),
                    predecessoras: vinculos.predecessoras,
                    responsaveis: vinculos.responsaveis,
                    recursos: recursos.map((r) => ({
                      id: r.id,
                      nome: r.nome,
                      custoHora: r.custoHora,
                    })),
                  });
                  const url = URL.createObjectURL(new Blob([xml], { type: "application/xml" }));
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${projeto.nome
                    .normalize("NFD")
                    .replace(/[\u0300-\u036f]/g, "")
                    .replace(/[^a-zA-Z0-9]+/g, "-")}.xml`;
                  a.click();
                  URL.revokeObjectURL(url);
                  toast.success("Arquivo gerado", {
                    description: "No MS Project: Arquivo › Abrir › escolha o .xml.",
                  });
                }}
              >
                <FileDown className="size-3.5" /> Exportar para o MS Project
              </Button>
            ) : null}
          </div>

          {/* ----------------------------------------------------- tarefas */}
          <TabsContent value="tarefas" className="mt-4 space-y-4">
            {/* Baseline é foto do plano: tirá-la é ato de quem responde
                pelo plano. */}
            <ProjectBaseline
              projetoId={projectId}
              baselines={baselines}
              estado={estadoBaseline}
              editavel={gerencia}
              onSalvo={invalidar}
              abrirSinal={sinais.baseline}
            />

            <ProjectTasks
              projeto={projeto}
              wbs={wbs}
              cpm={cpm}
              predecessoras={vinculos.predecessoras}
              responsaveis={vinculos.responsaveis}
              recursos={recursos}
              progressoEsperado={esperado}
              progressoReal={progresso}
              editavel={editavel}
              gerencia={gerencia}
              onDetalhe={(t) => {
                setEditando(t);
                setTarefaAberta(true);
              }}
              onNovaTarefa={() => {
                setNovoMarco(false);
                setEditando(undefined);
                setTarefaAberta(true);
              }}
            />

            <div className={cn("grid gap-4", acompanhamento ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
              {/* Risco, decisão pendente e acompanhamento seguem
                  `editavel`: registrar o que está acontecendo é trabalho
                  de quem executa, e exigir o gerente para isso faria o
                  registro simplesmente não acontecer. */}
              <PainelRiscos
                projetoId={projectId}
                riscos={riscos}
                abrirNovo={sinais.risco}
                editavel={editavel}
                salvando={novoRisco.isPending}
                atualizando={editarRisco.isPending}
                onSalvar={(v) => novoRisco.mutate(v)}
                onEditar={(v) => editarRisco.mutate(v)}
              />
              <PainelAtencoes
                projetoId={projectId}
                atencoes={atencoes}
                abrirNovo={sinais.atencao}
                editavel={editavel}
                salvando={novaAtencao.isPending}
                atualizando={editarAtencao.isPending}
                resolvendo={resolver.isPending}
                reabrindo={reabrir.isPending}
                onSalvar={(v) => novaAtencao.mutate(v)}
                onEditar={(v) => editarAtencao.mutate(v)}
                onResolver={(id) => resolver.mutate(id)}
                onReabrir={(id) => reabrir.mutate(id)}
              />
              {acompanhamento ? (
                <PainelAtualizacoes
                  projetoId={projectId}
                  abrirNovo={sinais.acompanhamento}
                  atualizacoes={atualizacoesVisiveis}
                  total={totalAtualizacoes}
                  busca={buscaTexto}
                  buscando={historico.isFetching}
                  verTodas={verTodas}
                  diasSemAtualizar={semAtualizar}
                  editavel={editavel}
                  salvando={novaAtualizacao.isPending}
                  atualizando={editarAtualizacao.isPending}
                  onBusca={setBuscaTexto}
                  onVerTodas={() => setVerTodas(true)}
                  onSalvar={(v) => novaAtualizacao.mutate(v)}
                  onEditar={(v) => editarAtualizacao.mutate(v)}
                />
              ) : null}
            </div>

            {/* O instrutor é opcional por perfil: para quem não o
                quer, é ruído no fim de uma tela já densa. A chave vive
                em Perfis de acesso, e o servidor já resolveu se vale. */}
            {mostrarCoach ? (
              <ProjectCoach
                resumo={resumoParaIa({
                  nome: projeto.nome,
                  inicio: projeto.inicio,
                  fim: projeto.fim,
                  status: projeto.status,
                  tarefas,
                  cpm,
                  predecessoras: predecessorasIds,
                  responsaveis: vinculos.responsaveis,
                  riscosAbertos: riscosAbertos.length,
                  atencoesAbertas: atencoesAbertas.length,
                  diasSemAtualizar: semAtualizar,
                  acompanhamentoAtivo: acompanhamento,
                  temBaseline: estadoBaseline.temBaseline,
                  esperado,
                  real: progresso,
                })}
                acoes={acoesCoach}
                ocultar={acompanhamento ? [] : ["registrar_acompanhamento"]}
              />
            ) : null}
          </TabsContent>

          {/* -------------------------------------------------------- gantt */}
          <TabsContent value="gantt" className="mt-4">
            <ProjectSchedule
              projeto={projeto}
              wbs={wbs}
              cpm={cpm}
              predecessoras={predecessorasIds}
              responsaveis={vinculos.responsaveis}
              planejado={planejado}
              progressoProjeto={progresso}
              editavel={editavel}
              nomeRecurso={nomeRecurso}
              onDetalhe={(t) => {
                setEditando(t);
                setTarefaAberta(true);
              }}
            />
          </TabsContent>

          {/* ------------------------------------------------------- kanban */}
          <TabsContent value="kanban" className="mt-4">
            {agil ? (
              <ProjectKanban
                projetoId={projectId}
                tarefas={tarefas.filter((t) => !t.ehPai)}
                responsaveis={vinculos.responsaveis}
                nomeRecurso={nomeRecurso}
                editavel={editavel}
                agil
                onNovoCard={
                  gerencia ? (quadro) => setCardAberto({ card: null, quadro }) : undefined
                }
                onEditar={(t) => setCardAberto({ card: t, quadro: t.quadro })}
              />
            ) : tarefas.length === 0 ? (
              <div className="panel p-8 text-center text-sm text-muted-foreground">
                Nenhuma tarefa cadastrada. Sem cronograma, o projeto não entra no cálculo de
                capacidade da equipe.
              </div>
            ) : (
              <ProjectKanban
                projetoId={projectId}
                tarefas={tarefas.filter((t) => !t.ehPai)}
                responsaveis={vinculos.responsaveis}
                nomeRecurso={nomeRecurso}
                editavel={editavel}
                onEditar={(t) => {
                  setEditando(t);
                  setTarefaAberta(true);
                }}
              />
            )}
          </TabsContent>

          {/* -------------------------------------------------------- horas */}
          {pro ? (
            <TabsContent value="horas" className="mt-4">
              <HorasProjeto
                projetoId={projectId}
                projetoNome={projeto.nome}
                tarefas={tarefas}
                responsaveis={vinculos.responsaveis}
                recursos={recursos.map((r) => ({
                  id: r.id,
                  nome: r.nome,
                  custoHora: r.custoHora,
                  horasDia: r.horasDia,
                }))}
                usuarioId={sessaoPlano.data?.usuario?.id ?? ""}
                admin={sessaoPlano.data?.admin === true}
              />
            </TabsContent>
          ) : null}

          {/* ------------------------------------------------------- acesso */}
          {mostrarAcesso ? (
            <TabsContent value="acesso" className="mt-4">
              <PainelAcessos
                projetoId={projectId}
                sigiloso={projeto.sigiloso}
                editavel={gerencia}
              />
            </TabsContent>
          ) : null}
        </Tabs>
      </div>

      {cardAberto ? (
        <CardAgil
          projetoId={projectId}
          card={cardAberto.card}
          quadroInicial={cardAberto.quadro}
          responsaveisAtuais={
            cardAberto.card ? (vinculos.responsaveis[cardAberto.card.id] ?? []) : []
          }
          recursos={recursos.map((r) => ({ id: r.id, nome: r.nome }))}
          gerencia={gerencia}
          onFechar={() => setCardAberto(null)}
        />
      ) : null}

      <TaskDialog
        projetoId={projectId}
        tarefa={editando}
        tarefas={tarefas}
        recursos={recursos}
        responsaveisAtuais={editando ? (vinculos.responsaveis[editando.id] ?? []) : []}
        predecessorasAtuais={editando ? (vinculos.predecessoras[editando.id] ?? []) : []}
        open={tarefaAberta}
        onOpenChange={setTarefaAberta}
        novoMarco={novoMarco}
      />
    </AppShell>
  );
}
