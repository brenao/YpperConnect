export type RecordType = "incidente" | "requisicao" | "melhoria" | "problema" | "tarefa";
export type Priority = "P1" | "P2" | "P3" | "P4";
export type Impact = "alto" | "medio" | "baixo";
export type Urgency = "alta" | "media" | "baixa";
export type TicketStatus =
  "novo" | "triagem" | "em_andamento" | "aguardando" | "resolvido" | "fechado";

export interface Ticket {
  id: string;
  titulo: string;
  descricao: string;
  tipo: RecordType;
  categoria: string;
  servico: string;
  /** Nome do sistema afetado — obrigatório para incidente, melhoria e tarefa. */
  sistema?: string | undefined;
  impacto: Impact;
  urgencia: Urgency;
  prioridade: Priority;
  status: TicketStatus;
  solicitante: string;
  responsavel: string;
  equipe: string;
  criadoEm: string;
  prazoSla: string;
  /** Prazo máximo para o primeiro retorno da TI ao solicitante. */
  prazoResposta?: string | undefined;
  /** Momento do primeiro atendimento (saída de Novo/Triagem ou atribuição). */
  respondidoEm?: string | undefined;
  problemaVinculado?: string;
  /** Obrigatória ao resolver/fechar o chamado. */
  descricaoEncerramento?: string | undefined;
  origem: "portal" | "ia" | "email" | "telefone" | "api";
}

export interface ServiceItem {
  id: string;
  nome: string;
  categoria: string;
  descricao: string;
  tipoPadrao: RecordType;
  slaHoras: number;
  equipe: string;
  geradoPorIA?: boolean;
}

export interface Article {
  id: string;
  titulo: string;
  categoria: string;
  resumo: string;
  conteudo: string;
  atualizadoEm: string;
  visualizacoes: number;
  status: "publicado" | "revisar" | "rascunho";
  geradoPorIA?: boolean;
}

/** Colunas do quadro kanban de tarefas de projeto. */
export type KanbanStatus = "backlog" | "todo" | "doing" | "done";

export const KANBAN_LABEL: Record<KanbanStatus, string> = {
  backlog: "Backlog",
  todo: "A fazer",
  doing: "Em andamento",
  done: "Concluído",
};

export interface ProjectTask {
  id: string;
  nome: string;
  inicio: string;
  fim: string;
  progresso: number;
  responsavel: string;
  marco?: boolean;
  /** Coluna no quadro kanban do projeto. */
  quadro?: KanbanStatus | undefined;
  /** Data em que o card foi movido para "Concluído". */
  concluidoEm?: string | undefined;
  /** Responsáveis adicionais (1 ou vários). */
  responsaveis?: string[] | undefined;
  /** IDs de tarefas predecessoras dentro do mesmo projeto. */
  predecessoras?: string[] | undefined;
  /** ID da tarefa pai (tarefas filhas / WBS). */
  paiId?: string | undefined;
  duracao?: number | undefined;
  duracaoUnidade?: "dias" | "horas" | undefined;
  atividade?: string | undefined;
  /**
   * Percentual da capacidade de projetos do(s) responsável(is) dedicada a esta
   * tarefa (100 = dedicação integral da parcela disponível para projetos).
   */
  alocacaoPct?: number | undefined;
}

/** Recurso (pessoa) disponível para atuar em projetos. */
export interface Resource {
  id: string;
  nome: string;
  papel: string;
  equipe: string;
  /** Jornada diária em horas. */
  horasDia: number;
  /** Percentual do dia disponível para projetos (o restante é operação/chamados). */
  disponibilidadeProjetos: number;
}

/**
 * `backlog` é a etapa anterior ao planejamento: demanda registrada que
 * ainda não foi priorizada. Não cobra acompanhamento, não ocupa
 * capacidade e não tem prazo — porque ainda não foi decidida.
 */
export type ProjectStatus =
  "backlog" | "planejamento" | "execucao" | "paralisado" | "cancelado" | "concluido";

export interface ProjectUpdate {
  id: string;
  data: string;
  autor: string;
  descricao: string;
  ultimasEntregas: string;
  proximasEntregas: string;
}

export interface ProjectRisk {
  id: string;
  descricao: string;
  probabilidade: "alta" | "media" | "baixa";
  impacto: "alto" | "medio" | "baixo";
  mitigacao: string;
  status: "aberto" | "monitorado" | "mitigado";
}

export interface ProjectAttention {
  id: string;
  titulo: string;
  descricao: string;
  decisaoNecessaria: string;
  responsavelDecisao: string;
  criadoEm: string;
  status: "aberto" | "resolvido";
}

/** Foto do cronograma congelada como linha de base. */
export interface BaselineTask {
  id: string;
  nome: string;
  inicio: string;
  fim: string;
  duracaoDias: number;
}

export interface ProjectBaseline {
  id: string;
  versao: number;
  criadaEm: string;
  autor: string;
  /** Obrigatória a partir da 2ª versão. */
  justificativa?: string | undefined;
  inicio: string;
  fim: string;
  tarefas: BaselineTask[];
}

export interface Project {
  id: string;
  nome: string;
  objetivo: string;
  sponsor: string;
  gerente: string;
  status: ProjectStatus;
  inicio: string;
  fim: string;
  tarefas: ProjectTask[];
  atualizacoes?: ProjectUpdate[] | undefined;
  riscos?: ProjectRisk[] | undefined;
  atencoes?: ProjectAttention[] | undefined;
  /** Histórico de linhas de base do cronograma (ordem crescente de versão). */
  baselines?: ProjectBaseline[] | undefined;
}

/**
 * Moeda do investimento do projeto.
 *
 * Fica por projeto, não por instalação: a empresa contrata software em
 * dólar e serviço em real no mesmo portfólio. Converter na entrada
 * exigiria guardar a cotação do dia, senão o número muda de sentido
 * quando alguém reabrir o cadastro meses depois.
 */
export type Moeda = "BRL" | "USD";

export const MOEDA_LABEL: Record<Moeda, string> = {
  BRL: "Real (R$)",
  USD: "Dólar (US$)",
};

const MOEDA_LOCALE: Record<Moeda, string> = {
  BRL: "pt-BR",
  USD: "en-US",
};

/**
 * Formata o investimento para exibição.
 *
 * Aceita string porque `NUMERIC` do Postgres pode chegar como texto,
 * dependendo do parser configurado no driver — e um valor exibido como
 * "NaN" num painel de diretoria é pior do que não exibir nada.
 *
 * Sem valor devolve `null`, não "R$ 0,00": zero é uma informação
 * (projeto sem desembolso), e ausência é outra.
 */
export function formatarValor(
  valor: number | string | null | undefined,
  moeda: Moeda | string | null | undefined,
): string | null {
  if (valor === null || valor === undefined || valor === "") return null;

  const numero = Number(valor);
  if (!Number.isFinite(numero)) return null;

  const m: Moeda = moeda === "USD" ? "USD" : "BRL";
  return numero.toLocaleString(MOEDA_LOCALE[m], {
    style: "currency",
    currency: m,
    maximumFractionDigits: 2,
  });
}

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  backlog: "Backlog",
  planejamento: "Planejamento",
  execucao: "Em execução",
  paralisado: "Paralisado",
  cancelado: "Cancelado",
  concluido: "Concluído",
};

export type UserRole = "ti" | "nao_ti";

/** Pessoa importada do Active Directory (ou cadastrada manualmente). */
export interface DirectoryUser {
  id: string;
  nome: string;
  email: string;
  login: string;
  departamento: string;
  equipe: string;
  origem: "ad" | "manual";
  admin: boolean;
  ativo: boolean;
  /** Perfil de acesso (menus e funcionalidades). */
  perfilId?: string | undefined;
  sincronizadoEm?: string | undefined;
}

export type SystemCriticality = "alta" | "media" | "baixa";

/** Sistema corporativo com responsável e regra de atribuição automática. */
export interface SystemRegistry {
  id: string;
  nome: string;
  descricao: string;
  categoria: string;
  /** Dono/gestor do sistema (usuário do diretório). */
  responsavelId: string;
  /** Usuário que recebe automaticamente os chamados deste sistema. */
  atribuicaoId: string;
  equipe: string;
  criticidade: SystemCriticality;
  ativo: boolean;
}

export const CRITICALITY_LABEL: Record<SystemCriticality, string> = {
  alta: "Crítica",
  media: "Média",
  baixa: "Baixa",
};

export type NotificationKind = "chamado_status" | "chamado_criado" | "projeto_lembrete";

/* =========================================================================
 * Controle de acesso: menus (módulos) e funcionalidades (ações)
 * ======================================================================= */

/** Menu navegável do sistema. A chave é a rota. */
export interface AppModule {
  key: string;
  label: string;
  descricao: string;
  grupo: "Operação" | "Projetos" | "Gestão" | "Administração";
  /** Não pode ser removido de nenhum perfil. */
  fixo?: boolean;
}

export const APP_MODULES: AppModule[] = [
  {
    key: "/",
    label: "Visão geral",
    descricao: "Painel inicial com indicadores.",
    grupo: "Operação",
    fixo: true,
  },
  {
    key: "/chamados",
    label: "Chamados",
    descricao: "Fila de incidentes, requisições, melhorias e problemas.",
    grupo: "Operação",
  },
  {
    key: "/mudancas",
    label: "Mudanças",
    descricao: "Pedido, aprovação pelo comitê e execução de mudanças.",
    grupo: "Operação",
  },
  {
    key: "/problemas",
    label: "Problemas",
    descricao: "Causa raiz, erros conhecidos e solução definitiva de incidentes recorrentes.",
    grupo: "Operação",
  },
  {
    key: "/ativos",
    label: "Ativos",
    descricao: "Inventário de hardware, software, licenças e contratos (CMDB).",
    grupo: "Operação",
  },
  {
    key: "/catalogo",
    label: "Catálogo de serviços",
    descricao: "Serviços de TI publicados.",
    grupo: "Operação",
  },
  {
    key: "/conhecimento",
    label: "Base de conhecimento",
    descricao: "Artigos, procedimentos e soluções.",
    grupo: "Operação",
  },
  {
    key: "/assistente",
    label: "Assistente IA",
    descricao: "Abertura assistida e sugestões por IA.",
    grupo: "Operação",
  },
  /**
   * As três listas de projeto, na ordem do ciclo de vida.
   *
   * Cada uma tem um assunto só, e um projeto está em exatamente uma
   * delas: o que aguarda decisão, o que está andando, o que parou.
   * Antes as três conviviam na mesma tela com abas e filtros, e a
   * pergunta "quantos projetos temos?" tinha três respostas certas.
   */
  {
    key: "/backlog",
    label: "Backlog de projetos",
    descricao: "Demandas registradas, aguardando priorização.",
    grupo: "Projetos",
  },
  {
    key: "/projetos",
    label: "Projetos em andamento",
    descricao: "Cronograma, tarefas e Gantt do que está em planejamento ou execução.",
    grupo: "Projetos",
  },
  {
    key: "/paralisados",
    label: "Projetos paralisados",
    descricao: "O que começou e parou, com o tempo parado e a decisão pendente.",
    grupo: "Projetos",
  },
  {
    key: "/matriz",
    label: "Matriz de priorização de projetos",
    descricao: "Valor contra esforço, cruzando as três listas num plano só.",
    grupo: "Projetos",
  },
  {
    key: "/recursos",
    label: "Recursos e capacidade",
    descricao: "Alocação e disponibilidade de recursos.",
    grupo: "Projetos",
  },
  {
    key: "/diretoria",
    label: "Visão diretoria",
    descricao: "Painéis executivos de projetos e chamados.",
    grupo: "Gestão",
  },
  {
    key: "/governanca",
    label: "Governança ITIL",
    descricao: "Práticas, SLA e melhoria contínua.",
    grupo: "Gestão",
  },
  {
    key: "/relatorios",
    label: "Relatórios",
    descricao: "Indicadores ITIL do atendimento: MTTR, SLA, primeiro contato, satisfação.",
    grupo: "Gestão",
  },
  {
    key: "/administracao",
    label: "Administração",
    descricao: "Usuários, sistemas e notificações.",
    grupo: "Administração",
  },
  {
    key: "/permissoes",
    label: "Perfis de acesso",
    descricao: "Cadastro de menus e funcionalidades por perfil.",
    grupo: "Administração",
  },
];

/** Funcionalidade granular controlada por perfil. */
export interface AppFeature {
  key: string;
  label: string;
  descricao: string;
  grupo: string;
}

export const APP_FEATURES: AppFeature[] = [
  {
    key: "chamado.criar",
    label: "Abrir chamado",
    descricao: "Registrar novos chamados.",
    grupo: "Chamados",
  },
  {
    key: "chamado.editar",
    label: "Tratar chamado",
    descricao: "Alterar status, prioridade e responsável.",
    grupo: "Chamados",
  },
  {
    key: "chamado.problema",
    label: "Criar problema",
    descricao: "Registrar problemas (exclusivo da equipe de TI).",
    grupo: "Chamados",
  },
  {
    key: "conhecimento.editar",
    label: "Publicar artigos",
    descricao: "Criar e atualizar a base de conhecimento.",
    grupo: "Conhecimento",
  },
  {
    key: "catalogo.editar",
    label: "Editar catálogo",
    descricao: "Cadastrar e alterar serviços de TI.",
    grupo: "Catálogo",
  },
  {
    key: "projeto.criar",
    label: "Criar projeto",
    descricao: "Cadastrar novos projetos.",
    grupo: "Projetos",
  },
  {
    key: "projeto.editar",
    label: "Editar cronograma",
    descricao: "Criar e alterar tarefas, riscos e atualizações.",
    grupo: "Projetos",
  },
  /**
   * Os dois papéis abaixo são de LEITURA e ampliam o que a pessoa
   * enxerga do portfólio. Não dão direito de edição: quem escreve é o
   * gerente, o patrocinador e quem tem tarefa atribuída, e essa regra é
   * do projeto, não do perfil.
   *
   * As chaves são lidas em `current-user.server.ts`; mudar o texto
   * delas aqui exige mudar lá junto.
   */
  {
    key: "projetos.visao_diretoria",
    label: "Ver todos os projetos",
    descricao: "Visão de diretoria: enxerga o portfólio inteiro, sem poder editar.",
    grupo: "Projetos",
  },
  {
    key: "projetos.portfolio",
    label: "Ver projetos da equipe",
    descricao:
      "Gestor de portfólio: enxerga os projetos da própria equipe, sem poder editar. " +
      "Depende da equipe cadastrada no usuário.",
    grupo: "Projetos",
  },
  /**
   * Virou permissão quando ficou claro que a regra não serve a todo
   * mundo. Antes bastava ter departamento preenchido, e qualquer pessoa
   * cadastrada passava a ver a área inteira — para o analista, ver o
   * que participa é o teto, não o piso.
   */
  {
    key: "projetos.area",
    label: "Ver projetos da área",
    descricao:
      "Enxerga os projetos tocados por gente do mesmo departamento, além dos que participa. " +
      "Depende do departamento cadastrado no usuário.",
    grupo: "Projetos",
  },
  /**
   * Esta não protege dado nenhum: o instrutor lê o que a pessoa já está
   * vendo na tela. É preferência de uso — há quem queira a leitura
   * automática do cronograma e há quem considere ruído numa tela já
   * densa —, e por isso vive aqui e não num seletor escondido.
   *
   * Sem a chave, o painel não aparece. O administrador vê sempre, porque
   * é ele quem decide liberá-la para os demais.
   */
  {
    key: "projetos.coach",
    label: "Instrutor de cronograma",
    descricao:
      "Exibe o painel de leitura automática do cronograma no detalhe do projeto. " +
      "Desmarcado, o painel some para quem usa este perfil.",
    grupo: "Projetos",
  },
  {
    key: "recurso.ausencia_propria",
    label: "Registrar a própria ausência",
    descricao:
      "Lança férias, folga e afastamento do próprio recurso. Não dá acesso ao cadastro " +
      "nem à ausência de outras pessoas.",
    grupo: "Recursos",
  },
  {
    key: "calendario.editar",
    label: "Cadastrar feriados e localidades",
    descricao: "Administra o calendário da instalação. Muda as datas de todo projeto da empresa.",
    grupo: "Recursos",
  },
  {
    key: "recurso.editar",
    label: "Gerir recursos",
    descricao: "Cadastrar recursos e percentual de disponibilidade.",
    grupo: "Projetos",
  },
  {
    key: "admin.usuarios",
    label: "Gerir usuários",
    descricao: "Sincronizar AD, editar usuários e administradores.",
    grupo: "Administração",
  },
  {
    key: "admin.sistemas",
    label: "Gerir sistemas",
    descricao: "Responsáveis e atribuição automática.",
    grupo: "Administração",
  },
  {
    key: "admin.permissoes",
    label: "Gerir perfis de acesso",
    descricao: "Definir menus e funcionalidades por perfil.",
    grupo: "Administração",
  },
];

/** Perfil de acesso aplicado aos usuários do diretório. */
export interface AccessProfile {
  id: string;
  nome: string;
  descricao: string;
  /** Chaves de APP_MODULES liberadas. */
  modulos: string[];
  /** Chaves de APP_FEATURES liberadas. */
  funcionalidades: string[];
  /** Perfis do sistema não podem ser excluídos. */
  sistema?: boolean;
  ativo: boolean;
}

/** Mensagem de e-mail gerada pelas regras de notificação. */
export interface EmailNotification {
  id: string;
  tipo: NotificationKind;
  assunto: string;
  destinatarios: string[];
  corpo: string;
  criadoEm: string;
  /** ID do chamado ou projeto relacionado. */
  referencia: string;
}

export const NOTIFICATION_LABEL: Record<NotificationKind, string> = {
  chamado_criado: "Chamado aberto",
  chamado_status: "Mudança de status",
  projeto_lembrete: "Lembrete de projeto",
};

export const PRIORITY_MATRIX: Record<Impact, Record<Urgency, Priority>> = {
  alto: { alta: "P1", media: "P2", baixa: "P3" },
  medio: { alta: "P2", media: "P3", baixa: "P3" },
  baixo: { alta: "P3", media: "P3", baixa: "P4" },
};

export const SLA_HORAS: Record<Priority, { resposta: number; solucao: number }> = {
  P1: { resposta: 0.25, solucao: 4 },
  P2: { resposta: 1, solucao: 8 },
  P3: { resposta: 4, solucao: 24 },
  P4: { resposta: 8, solucao: 72 },
};

export interface SlaTarget {
  /** Horas para o primeiro retorno ao solicitante. */
  resposta: number;
  /** Horas para solução / entrega. */
  solucao: number;
}

/**
 * Acordo de nível de serviço por classificação e prioridade (horas corridas).
 * Incidentes têm o relógio mais agressivo; problemas seguem prazos de
 * investigação de causa raiz; tarefas e melhorias seguem prazos planejáveis.
 */
export const SLA_MATRIX: Record<RecordType, Record<Priority, SlaTarget>> = {
  incidente: {
    P1: { resposta: 0.25, solucao: 4 },
    P2: { resposta: 1, solucao: 8 },
    P3: { resposta: 4, solucao: 24 },
    P4: { resposta: 8, solucao: 72 },
  },
  requisicao: {
    P1: { resposta: 1, solucao: 8 },
    P2: { resposta: 4, solucao: 24 },
    P3: { resposta: 8, solucao: 72 },
    P4: { resposta: 16, solucao: 120 },
  },
  tarefa: {
    P1: { resposta: 1, solucao: 12 },
    P2: { resposta: 4, solucao: 40 },
    P3: { resposta: 8, solucao: 80 },
    P4: { resposta: 24, solucao: 160 },
  },
  problema: {
    P1: { resposta: 2, solucao: 120 },
    P2: { resposta: 8, solucao: 240 },
    P3: { resposta: 24, solucao: 480 },
    P4: { resposta: 40, solucao: 720 },
  },
  melhoria: {
    P1: { resposta: 8, solucao: 120 },
    P2: { resposta: 16, solucao: 240 },
    P3: { resposta: 40, solucao: 480 },
    P4: { resposta: 80, solucao: 720 },
  },
};

/** Meta de SLA aplicável a uma classificação + prioridade. */
export function slaFor(tipo: RecordType, prioridade: Priority): SlaTarget {
  return SLA_MATRIX[tipo][prioridade];
}

/** Formata horas em h / d para exibição. */
export function formatSlaHoras(horas: number): string {
  if (horas < 1) return `${Math.round(horas * 60)}min`;
  if (horas < 24) return `${horas}h`;
  const dias = horas / 24;
  return `${Number.isInteger(dias) ? dias : dias.toFixed(1)}d`;
}

export type SlaState = "atendido" | "no_prazo" | "em_risco" | "estourado";

export interface SlaEvaluation {
  estado: SlaState;
  /** Percentual do prazo já consumido (0-100+). */
  consumo: number;
  /** Horas restantes (negativo quando vencido). */
  restanteHoras: number;
  meta: SlaTarget;
  respostaAtrasada: boolean;
}

/** Avalia o SLA de solução de um chamado em relação a `agora`. */
export function evaluateSla(ticket: Ticket, agora: number = Date.now()): SlaEvaluation {
  const meta = slaFor(ticket.tipo, ticket.prioridade);
  const inicio = new Date(ticket.criadoEm).getTime();
  const prazo = new Date(ticket.prazoSla).getTime();
  const encerrado = ticket.status === "resolvido" || ticket.status === "fechado";
  const referencia = encerrado ? Math.min(agora, prazo) : agora;
  const total = Math.max(prazo - inicio, 1);
  const consumo = ((referencia - inicio) / total) * 100;
  const restanteHoras = (prazo - agora) / 3600_000;
  const respostaAtrasada = Boolean(
    ticket.prazoResposta &&
    !ticket.respondidoEm &&
    new Date(ticket.prazoResposta).getTime() < agora,
  );
  const estado: SlaState = encerrado
    ? "atendido"
    : restanteHoras < 0
      ? "estourado"
      : consumo >= 75 || respostaAtrasada
        ? "em_risco"
        : "no_prazo";
  return { estado, consumo, restanteHoras, meta, respostaAtrasada };
}

export const TYPE_LABEL: Record<RecordType, string> = {
  incidente: "Incidente",
  requisicao: "Requisição de serviço",
  melhoria: "Demanda de melhoria",
  problema: "Problema",
  tarefa: "Tarefa",
};

export const STATUS_LABEL: Record<TicketStatus, string> = {
  novo: "Novo",
  triagem: "Em triagem",
  em_andamento: "Em andamento",
  aguardando: "Aguardando terceiros",
  resolvido: "Resolvido",
  fechado: "Fechado",
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  P1: "P1 · Crítica",
  P2: "P2 · Alta",
  P3: "P3 · Média",
  P4: "P4 · Baixa",
};

export function resolvePriority(impacto: Impact, urgencia: Urgency): Priority {
  return PRIORITY_MATRIX[impacto][urgencia];
}

/** Classificações que exigem o nome do sistema. */
export const TYPES_REQUIRING_SYSTEM: RecordType[] = ["incidente", "melhoria", "tarefa"];

export function requiresSystem(tipo: RecordType): boolean {
  return TYPES_REQUIRING_SYSTEM.includes(tipo);
}
