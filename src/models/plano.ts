/**
 * Plano contratado: o que ele libera. Usado no servidor e no navegador.
 *
 * Cada rota paga pertence a um módulo comercial. Rotas sem módulo
 * (painel inicial, administração, plataforma, assinatura) são sempre
 * liberadas: sem elas não há como regularizar a conta.
 */

export type ModuloComercial = "itsm" | "projetos" | "ia";

export type AcessoPlano = "total" | "total_com_aviso" | "somente_leitura" | "bloqueado";

export interface SituacaoPlano {
  status: string;
  plano: string | null;
  nivel: "essencial" | "pro" | null;
  cortesia: boolean;
  modulos: ModuloComercial[];
  ia: boolean;
  acesso: AcessoPlano;
  usuariosContratados: number;
  usuariosPagantes: number;
  /** Limite de analistas do plano (plano grátis); null = sem limite. */
  maxUsuarios: number | null;
  testeAte: string | null;
  periodoFim: string | null;
  /** Último dia de acesso, quando há cancelamento agendado. */
  encerraEm: string | null;
}

const ROTAS_POR_MODULO: Record<ModuloComercial, string[]> = {
  itsm: [
    "/chamados",
    "/mudancas",
    "/problemas",
    "/ativos",
    "/catalogo",
    "/conhecimento",
    "/governanca",
    "/relatorios",
  ],
  // A Visão diretoria não é de um módulo só: consolida ITSM e Projetos.
  projetos: [
    "/projetos",
    "/backlog",
    "/paralisados",
    "/matriz",
    "/recursos",
    "/minhas-horas",
    "/administracao/projetos",
  ],
  ia: ["/assistente"],
};

/** Módulo comercial de uma rota, ou null se a rota é sempre liberada. */
export function moduloDaRota(caminho: string): ModuloComercial | null {
  for (const [modulo, rotas] of Object.entries(ROTAS_POR_MODULO) as [ModuloComercial, string[]][]) {
    if (
      rotas.some((r) => caminho === r || caminho.startsWith(`${r}/`) || caminho.startsWith(`${r}_`))
    ) {
      return modulo;
    }
  }
  return null;
}

/**
 * Telas do plano Pro. No Essencial elas aparecem no menu com a etiqueta
 * "Pro" e, ao abrir, levam para a Assinatura (mudar de plano).
 *
 * ITSM Pro: Problemas, Mudanças, Ativos, Governança ITIL, Relatórios,
 * API e webhooks (Integrações), exigir 2FA (Segurança), Personalização.
 * Projetos Pro: Backlog, Matriz de priorização, Recursos e capacidade,
 * Visão diretoria (com EVM). EVM no projeto e importação do MS Project
 * também são Pro (conferidos nas próprias telas).
 */
const ROTAS_PRO = [
  "/problemas",
  "/mudancas",
  "/ativos",
  "/governanca",
  "/relatorios",
  "/backlog",
  "/matriz",
  "/recursos",
  "/minhas-horas",
  "/diretoria",
  "/administracao/integracoes",
  "/administracao/seguranca",
  "/administracao/personalizacao",
];

/** A rota é do plano Pro? */
export function rotaExigePro(caminho: string): boolean {
  return ROTAS_PRO.some(
    (r) => caminho === r || caminho.startsWith(`${r}/`) || caminho.startsWith(`${r}_`),
  );
}

/** A empresa está num plano Pro? */
export function planoPro(plano: SituacaoPlano): boolean {
  return plano.nivel === "pro";
}

/** O módulo da rota foi contratado? (IA conta como módulo: Pro ou add-on.) */
export function rotaNoModulo(caminho: string, plano: SituacaoPlano): boolean {
  const modulo = moduloDaRota(caminho);
  if (!modulo) return true;
  if (modulo === "ia") return plano.ia;
  return plano.modulos.includes(modulo);
}

/** A rota está no plano: módulo contratado e, se for do Pro, plano Pro. */
export function rotaNoPlano(caminho: string, plano: SituacaoPlano): boolean {
  if (!rotaNoModulo(caminho, plano)) return false;
  return !rotaExigePro(caminho) || planoPro(plano);
}

export const SEM_PLANO: SituacaoPlano = {
  status: "sem_assinatura",
  plano: null,
  nivel: null,
  cortesia: false,
  modulos: [],
  ia: false,
  acesso: "bloqueado",
  usuariosContratados: 0,
  usuariosPagantes: 0,
  maxUsuarios: null,
  testeAte: null,
  periodoFim: null,
  encerraEm: null,
};

/** JSON de situacao_assinatura (banco) no formato do app. */
export function paraSituacaoPlano(j: Record<string, unknown> | null | undefined): SituacaoPlano {
  if (!j) return SEM_PLANO;
  return {
    status: String(j["status"] ?? "sem_assinatura"),
    plano: (j["plano"] as string | undefined) ?? null,
    nivel: (j["nivel"] as SituacaoPlano["nivel"] | undefined) ?? null,
    cortesia: j["cortesia"] === true,
    modulos: (j["modulos"] as ModuloComercial[] | undefined) ?? [],
    ia: j["ia"] === true,
    acesso: (j["acesso"] as AcessoPlano | undefined) ?? "bloqueado",
    usuariosContratados: Number(j["usuarios_contratados"] ?? 0),
    usuariosPagantes: Number(j["usuarios_pagantes"] ?? 0),
    maxUsuarios: j["max_usuarios"] != null ? Number(j["max_usuarios"]) : null,
    testeAte: (j["teste_ate"] as string | null | undefined) ?? null,
    periodoFim: (j["periodo_fim"] as string | null | undefined) ?? null,
    encerraEm: (j["encerra_em"] as string | null | undefined) ?? null,
  };
}

/** Nome da tela do Pro, para a mensagem da Assinatura. */
export const NOME_RECURSO_PRO: Record<string, string> = {
  "/problemas": "Gestão de problemas",
  "/mudancas": "Gestão de mudanças",
  "/ativos": "Ativos (CMDB)",
  "/governanca": "Governança ITIL",
  "/relatorios": "Relatórios ITIL",
  "/backlog": "Backlog de projetos",
  "/matriz": "Matriz de priorização de projetos",
  "/recursos": "Recursos e capacidade",
  "/diretoria": "Visão diretoria",
  "/administracao/integracoes": "API e webhooks",
  "/administracao/seguranca": "Exigir verificação em duas etapas",
  "/administracao/personalizacao": "Personalização",
};

export function nomeRecursoPro(caminho: string): string | null {
  const chave = Object.keys(NOME_RECURSO_PRO).find(
    (r) => caminho === r || caminho.startsWith(`${r}/`) || caminho.startsWith(`${r}_`),
  );
  return chave ? (NOME_RECURSO_PRO[chave] ?? null) : null;
}

/** O que o Pro acrescenta ao Essencial, por módulo (Assinatura e site). */
export const PRO_INCLUI: Record<"itsm" | "projetos", string[]> = {
  itsm: [
    "Problemas e mudanças (CAB)",
    "Ativos (CMDB)",
    "Governança ITIL",
    "Relatórios ITIL (MTTR, FCR, CSV)",
    "API e webhooks",
    "Exigir 2FA e personalização",
    "IA incluída",
  ],
  projetos: [
    "Backlog e matriz de priorização",
    "Recursos e capacidade",
    "Visão diretoria (ITSM e Projetos) e EVM (SPI e CPI)",
    "Importação do MS Project",
    "IA incluída (coach de projeto)",
  ],
};
