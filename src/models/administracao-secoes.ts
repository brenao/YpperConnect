/**
 * Seções de Administração: cada uma é um item do menu e uma página.
 *
 * Fonte única do título e da descrição. A página usa no cabeçalho, a
 * rota usa no <title> e na meta description — duas cópias do mesmo
 * texto divergiriam na primeira mudança.
 */
export type SecaoAdministracao =
  | "usuarios"
  | "departamentos"
  | "sistemas"
  | "calendario"
  | "projetos"
  | "fornecedores"
  | "notificacoes"
  | "integracoes"
  | "seguranca"
  | "personalizacao";

export const SECOES_ADMINISTRACAO: Record<
  SecaoAdministracao,
  { titulo: string; subtitulo: string }
> = {
  usuarios: {
    titulo: "Usuários",
    subtitulo: "Quem acessa o sistema, perfil, equipe e administradores",
  },
  departamentos: {
    titulo: "Departamentos",
    subtitulo: "Áreas da empresa e quais delas são de TI",
  },
  sistemas: {
    titulo: "Sistemas",
    subtitulo: "Inventário, responsáveis e atribuição automática de chamados",
  },
  calendario: {
    titulo: "Calendário",
    subtitulo: "Localidades e feriados usados nos prazos e cronogramas",
  },
  projetos: {
    titulo: "Projetos",
    subtitulo: "Regras dos projetos da empresa, como o acompanhamento semanal de status",
  },
  fornecedores: {
    titulo: "Fornecedores",
    subtitulo: "Empresas que prestam serviço e fornecem recursos",
  },
  notificacoes: {
    titulo: "Notificações",
    subtitulo: "Avisos no Teams, fila de e-mails, rotinas agendadas e servidor de envio",
  },
  personalizacao: {
    titulo: "Personalização",
    subtitulo: "Cores dos cards do quadro dos projetos da empresa",
  },
  seguranca: {
    titulo: "Segurança",
    subtitulo: "Verificação em duas etapas da empresa e quem já ativou",
  },
  integracoes: {
    titulo: "Integrações",
    subtitulo: "Chaves de API e webhooks para ligar o BeagleOne a outros sistemas",
  },
};
