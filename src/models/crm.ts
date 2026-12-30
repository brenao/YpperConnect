import type { EntidadeCrm, Registro } from "@/services/crm.functions";

/**
 * Definições do CRM de vendas usadas pelas telas: rótulos das etapas,
 * campos do formulário e colunas da lista de cada entidade.
 */

export const ABAS_CRM = [
  "visao",
  "leads",
  "contatos",
  "clientes",
  "oportunidades",
  "pedidos",
  "posvenda",
  "desempenho",
] as const;
export type AbaCrm = (typeof ABAS_CRM)[number];

export const NOME_ABA: Record<AbaCrm, string> = {
  visao: "Visão geral",
  leads: "Leads",
  contatos: "Contatos",
  clientes: "Clientes",
  oportunidades: "Oportunidades",
  pedidos: "Pedidos",
  posvenda: "Pós-venda",
  desempenho: "Desempenho",
};

/** Nome no singular, para "Novo lead", "Nova oportunidade". */
export const NOVO: Record<EntidadeCrm, string> = {
  leads: "Novo lead",
  contatos: "Novo contato",
  clientes: "Novo cliente",
  oportunidades: "Nova oportunidade",
  pedidos: "Novo pedido",
  posvenda: "Novo atendimento",
};

type Tom = "neutro" | "info" | "alerta" | "sucesso" | "perigo";
export interface Etapa {
  valor: string;
  rotulo: string;
  tom: Tom;
}

/** Campo que move o registro pelo funil, com as etapas em ordem. */
export const ETAPAS: Record<EntidadeCrm, { campo: string; etapas: Etapa[] } | null> = {
  leads: {
    campo: "etapa",
    etapas: [
      { valor: "novo", rotulo: "Novo", tom: "info" },
      { valor: "em_contato", rotulo: "Em contato", tom: "alerta" },
      { valor: "qualificado", rotulo: "Qualificado", tom: "info" },
      { valor: "convertido", rotulo: "Convertido", tom: "sucesso" },
      { valor: "perdido", rotulo: "Perdido", tom: "neutro" },
    ],
  },
  contatos: null,
  clientes: null,
  oportunidades: {
    campo: "etapa",
    etapas: [
      { valor: "descoberta", rotulo: "Descoberta", tom: "info" },
      { valor: "demonstracao", rotulo: "Demonstração", tom: "info" },
      { valor: "teste", rotulo: "Em teste", tom: "alerta" },
      { valor: "proposta", rotulo: "Proposta", tom: "alerta" },
      { valor: "negociacao", rotulo: "Negociação", tom: "alerta" },
      { valor: "ganha", rotulo: "Ganha", tom: "sucesso" },
      { valor: "perdida", rotulo: "Perdida", tom: "neutro" },
    ],
  },
  pedidos: {
    campo: "situacao",
    etapas: [
      { valor: "aguardando", rotulo: "Aguardando", tom: "alerta" },
      { valor: "ativo", rotulo: "Ativo", tom: "sucesso" },
      { valor: "cancelado", rotulo: "Cancelado", tom: "neutro" },
    ],
  },
  posvenda: {
    campo: "situacao",
    etapas: [
      { valor: "aberto", rotulo: "Aberto", tom: "perigo" },
      { valor: "em_andamento", rotulo: "Em andamento", tom: "alerta" },
      { valor: "resolvido", rotulo: "Resolvido", tom: "sucesso" },
    ],
  },
};

export const COR_TOM: Record<Tom, string> = {
  neutro: "border-border text-muted-foreground",
  info: "border-primary/50 bg-primary/10 text-primary",
  alerta: "border-warning/50 bg-warning/10 text-warning",
  sucesso: "border-success/50 bg-success/10 text-success",
  perigo: "border-destructive/50 bg-destructive/10 text-destructive",
};

const ORIGENS: [string, string][] = [
  ["prospeccao", "Prospecção"],
  ["solicitacao", "Solicitação no site"],
  ["indicacao", "Indicação"],
  ["evento", "Evento"],
  ["site", "Site / redes"],
  ["outro", "Outro"],
];
const INTERESSES: [string, string][] = [
  ["itsm", "ITSM (atendimento)"],
  ["projetos", "Projetos"],
  ["suite", "Suíte"],
  ["nao_sei", "Ainda não sabe"],
];
const TIPOS_POSVENDA: [string, string][] = [
  ["duvida", "Dúvida"],
  ["treinamento", "Treinamento"],
  ["melhoria", "Pedido de melhoria"],
  ["reclamacao", "Reclamação"],
  ["risco_cancelamento", "Risco de cancelamento"],
];
const PRIORIDADES: [string, string][] = [
  ["baixa", "Baixa"],
  ["media", "Média"],
  ["alta", "Alta"],
];

export const ROTULOS: Record<string, Record<string, string>> = {
  origem: Object.fromEntries(ORIGENS),
  interesse: Object.fromEntries(INTERESSES),
  tipo: Object.fromEntries(TIPOS_POSVENDA),
  prioridade: Object.fromEntries(PRIORIDADES),
  ciclo: { mensal: "Mensal", anual: "Anual" },
};

const opcoesEtapa = (e: EntidadeCrm): [string, string][] =>
  (ETAPAS[e]?.etapas ?? []).map((x) => [x.valor, x.rotulo]);

export type TipoCampo =
  | "texto"
  | "area"
  | "numero"
  | "moeda"
  | "data"
  | "opcoes"
  | "sim"
  | "cliente"
  | "plano"
  | "oportunidade"
  | "pedido";

export interface Campo {
  nome: string;
  rotulo: string;
  tipo: TipoCampo;
  opcoes?: [string, string][];
  obrigatorio?: boolean;
  inteira?: boolean;
  padrao?: string | number | boolean;
  /** Só aparece quando a condição vale (ex.: motivo da perda). */
  quando?: (v: Registro) => boolean;
}

export const CAMPOS: Record<EntidadeCrm, Campo[]> = {
  leads: [
    { nome: "empresa", rotulo: "Empresa", tipo: "texto", obrigatorio: true },
    { nome: "documento", rotulo: "CNPJ ou CPF", tipo: "texto" },
    { nome: "nome_contato", rotulo: "Contato", tipo: "texto" },
    { nome: "email", rotulo: "E-mail", tipo: "texto" },
    { nome: "telefone", rotulo: "Telefone", tipo: "texto" },
    { nome: "origem", rotulo: "Origem", tipo: "opcoes", opcoes: ORIGENS, padrao: "prospeccao" },
    {
      nome: "etapa",
      rotulo: "Etapa",
      tipo: "opcoes",
      opcoes: opcoesEtapa("leads"),
      padrao: "novo",
    },
    { nome: "interesse", rotulo: "Interesse", tipo: "opcoes", opcoes: INTERESSES },
    { nome: "usuarios_estimados", rotulo: "Usuários estimados", tipo: "numero" },
    {
      nome: "motivo_perda",
      rotulo: "Motivo da perda",
      tipo: "texto",
      inteira: true,
      quando: (v) => v["etapa"] === "perdido",
    },
    { nome: "observacao", rotulo: "Observações", tipo: "area", inteira: true },
  ],
  contatos: [
    { nome: "nome", rotulo: "Nome", tipo: "texto", obrigatorio: true },
    { nome: "cliente_id", rotulo: "Cliente", tipo: "cliente" },
    { nome: "cargo", rotulo: "Cargo", tipo: "texto" },
    { nome: "email", rotulo: "E-mail", tipo: "texto" },
    { nome: "telefone", rotulo: "Telefone", tipo: "texto" },
    { nome: "decisor", rotulo: "Decide a compra", tipo: "sim", padrao: false },
    {
      nome: "aceita_comunicacao",
      rotulo: "Aceita receber comunicação",
      tipo: "sim",
      padrao: false,
    },
    { nome: "observacao", rotulo: "Observações", tipo: "area", inteira: true },
  ],
  clientes: [
    { nome: "nome", rotulo: "Empresa", tipo: "texto", obrigatorio: true },
    { nome: "documento", rotulo: "CNPJ ou CPF", tipo: "texto" },
    { nome: "segmento", rotulo: "Segmento", tipo: "texto" },
    { nome: "cidade", rotulo: "Cidade", tipo: "texto" },
    { nome: "uf", rotulo: "UF", tipo: "texto" },
    { nome: "observacao", rotulo: "Observações", tipo: "area", inteira: true },
  ],
  oportunidades: [
    { nome: "titulo", rotulo: "Título", tipo: "texto", obrigatorio: true, inteira: true },
    { nome: "cliente_id", rotulo: "Cliente", tipo: "cliente", obrigatorio: true },
    { nome: "plano_codigo", rotulo: "Plano", tipo: "plano" },
    { nome: "usuarios", rotulo: "Usuários", tipo: "numero" },
    { nome: "valor_mensal_centavos", rotulo: "Valor mensal (R$)", tipo: "moeda", padrao: 0 },
    {
      nome: "etapa",
      rotulo: "Etapa",
      tipo: "opcoes",
      opcoes: opcoesEtapa("oportunidades"),
      padrao: "descoberta",
    },
    { nome: "previsao_fechamento", rotulo: "Previsão de fechamento", tipo: "data" },
    {
      nome: "motivo_perda",
      rotulo: "Motivo da perda",
      tipo: "texto",
      inteira: true,
      quando: (v) => v["etapa"] === "perdida",
    },
    { nome: "observacao", rotulo: "Observações", tipo: "area", inteira: true },
  ],
  pedidos: [
    { nome: "cliente_id", rotulo: "Cliente", tipo: "cliente", obrigatorio: true },
    { nome: "oportunidade_id", rotulo: "Oportunidade", tipo: "oportunidade" },
    { nome: "plano_codigo", rotulo: "Plano", tipo: "plano" },
    { nome: "usuarios", rotulo: "Usuários", tipo: "numero" },
    {
      nome: "ciclo",
      rotulo: "Ciclo",
      tipo: "opcoes",
      opcoes: Object.entries(ROTULOS["ciclo"] ?? {}),
      padrao: "mensal",
    },
    { nome: "valor_mensal_centavos", rotulo: "Valor mensal (R$)", tipo: "moeda", padrao: 0 },
    {
      nome: "situacao",
      rotulo: "Situação",
      tipo: "opcoes",
      opcoes: opcoesEtapa("pedidos"),
      padrao: "aguardando",
    },
    { nome: "data_pedido", rotulo: "Data do pedido", tipo: "data" },
    { nome: "observacao", rotulo: "Observações", tipo: "area", inteira: true },
  ],
  posvenda: [
    { nome: "titulo", rotulo: "Assunto", tipo: "texto", obrigatorio: true, inteira: true },
    { nome: "cliente_id", rotulo: "Cliente", tipo: "cliente", obrigatorio: true },
    { nome: "pedido_id", rotulo: "Pedido", tipo: "pedido" },
    { nome: "tipo", rotulo: "Tipo", tipo: "opcoes", opcoes: TIPOS_POSVENDA, padrao: "duvida" },
    {
      nome: "prioridade",
      rotulo: "Prioridade",
      tipo: "opcoes",
      opcoes: PRIORIDADES,
      padrao: "media",
    },
    {
      nome: "situacao",
      rotulo: "Situação",
      tipo: "opcoes",
      opcoes: opcoesEtapa("posvenda"),
      padrao: "aberto",
    },
    { nome: "prazo", rotulo: "Prazo", tipo: "data" },
    { nome: "descricao", rotulo: "Descrição", tipo: "area", inteira: true },
  ],
};

export type FormatoColuna = "texto" | "moeda" | "data" | "etapa" | "rotulo" | "sim";
export interface Coluna {
  campo: string;
  rotulo: string;
  formato?: FormatoColuna;
}

export const COLUNAS: Record<EntidadeCrm, Coluna[]> = {
  leads: [
    { campo: "empresa", rotulo: "Empresa" },
    { campo: "nome_contato", rotulo: "Contato" },
    { campo: "origem", rotulo: "Origem", formato: "rotulo" },
    { campo: "usuarios_estimados", rotulo: "Usuários" },
    { campo: "etapa", rotulo: "Etapa", formato: "etapa" },
    { campo: "criado_em", rotulo: "Entrou em", formato: "data" },
  ],
  contatos: [
    { campo: "nome", rotulo: "Nome" },
    { campo: "cliente_nome", rotulo: "Cliente" },
    { campo: "cargo", rotulo: "Cargo" },
    { campo: "email", rotulo: "E-mail" },
    { campo: "telefone", rotulo: "Telefone" },
    { campo: "decisor", rotulo: "Decide", formato: "sim" },
  ],
  clientes: [
    { campo: "nome", rotulo: "Empresa" },
    { campo: "segmento", rotulo: "Segmento" },
    { campo: "cidade", rotulo: "Cidade" },
    { campo: "uf", rotulo: "UF" },
    { campo: "criado_em", rotulo: "Na carteira desde", formato: "data" },
  ],
  oportunidades: [
    { campo: "titulo", rotulo: "Oportunidade" },
    { campo: "cliente_nome", rotulo: "Cliente" },
    { campo: "valor_mensal_centavos", rotulo: "Valor/mês", formato: "moeda" },
    { campo: "etapa", rotulo: "Etapa", formato: "etapa" },
    { campo: "previsao_fechamento", rotulo: "Previsão", formato: "data" },
  ],
  pedidos: [
    { campo: "cliente_nome", rotulo: "Cliente" },
    { campo: "plano_codigo", rotulo: "Plano" },
    { campo: "usuarios", rotulo: "Usuários" },
    { campo: "valor_mensal_centavos", rotulo: "Valor/mês", formato: "moeda" },
    { campo: "situacao", rotulo: "Situação", formato: "etapa" },
    { campo: "data_pedido", rotulo: "Pedido em", formato: "data" },
  ],
  posvenda: [
    { campo: "titulo", rotulo: "Assunto" },
    { campo: "cliente_nome", rotulo: "Cliente" },
    { campo: "tipo", rotulo: "Tipo", formato: "rotulo" },
    { campo: "prioridade", rotulo: "Prioridade", formato: "rotulo" },
    { campo: "situacao", rotulo: "Situação", formato: "etapa" },
    { campo: "prazo", rotulo: "Prazo", formato: "data" },
  ],
};

/** Campos usados na busca de texto de cada lista. */
export const BUSCA: Record<EntidadeCrm, string[]> = {
  leads: ["empresa", "nome_contato", "email", "documento"],
  contatos: ["nome", "email", "cliente_nome", "cargo"],
  clientes: ["nome", "documento", "cidade", "segmento"],
  oportunidades: ["titulo", "cliente_nome"],
  pedidos: ["cliente_nome", "plano_codigo"],
  posvenda: ["titulo", "cliente_nome"],
};

export const reais = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function dataCurta(v: string | null | undefined): string {
  if (!v) return "";
  const d = v.length === 10 ? new Date(`${v}T12:00:00`) : new Date(v);
  return d.toLocaleDateString("pt-BR");
}
