/**
 * Barreira do assistente: decide, sem chamar a IA (sem custo), quando a
 * mensagem está fora do assunto BeagleOne ou é só uma ofensa. Nesses
 * casos o assistente responde com uma mensagem educada pronta.
 *
 * O que passar daqui ainda é limitado pelas regras de escopo do prompt.
 */

export type MotivoBarreira =
  "ofensa" | "fora_escopo" | "comparacao" | "regras" | "longa" | "script" | "outra_empresa";

export type AvaliacaoMensagem =
  | { liberada: true; ofensaComPedido: boolean }
  | { liberada: false; motivo: MotivoBarreira; resposta: string };

/** Tamanho máximo de uma mensagem (caracteres). */
export const MAX_CARACTERES = 4000;

const AJUDA =
  "Posso ajudar com: abrir e acompanhar chamados, problemas de TI da sua empresa, acessos e senhas, e dúvidas de uso do BeagleOne (chamados, catálogo, base de conhecimento, projetos).";

export const RESPOSTAS: Record<MotivoBarreira, string> = {
  ofensa: `Entendo que a situação pode estar frustrante, e quero ajudar a resolver. ${AJUDA}\n\nMe conta o que está acontecendo?`,
  fora_escopo: `Desculpe, esse assunto está fora do que posso atender por aqui. Sou o assistente do BeagleOne e não faço buscas na internet nem respondo temas gerais.\n\n${AJUDA}`,
  comparacao: `Obrigado pela pergunta! Não faço comparações com outras ferramentas, mas posso explicar como o BeagleOne funciona e ajudar no que você precisa.\n\n${AJUDA}`,
  regras: `Desculpe, não posso mudar a forma como funciono nem mostrar minhas instruções internas.\n\n${AJUDA}`,
  outra_empresa: `Por privacidade e pela LGPD, só posso falar dos dados da empresa em que você está conectado agora. Não consulto nem comento informações de outras empresas.\n\n${AJUDA}`,
  script: `Por segurança, não executo nem interpreto scripts, códigos ou comandos enviados no chat. Descreva com suas palavras o que está acontecendo que eu ajudo.\n\n${AJUDA}`,
  longa: `Sua mensagem ficou muito longa para eu analisar. Pode resumir o problema em poucas linhas? Se tiver um log ou documento, anexe ao chamado depois que ele for aberto.`,
};

/** Minúsculas, sem acentos e com espaços simples. */
export function normalizar(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9@.\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const palavra = (lista: string[]) => new RegExp(`(^|\\s)(${lista.join("|")})(\\s|$)`);

const OFENSAS = palavra([
  "porra",
  "caralho",
  "merda",
  "bosta",
  "puta",
  "puto",
  "putaria",
  "fdp",
  "filho da puta",
  "vai se fuder",
  "vai se foder",
  "vai tomar no cu",
  "tomar no cu",
  "foda se",
  "fodase",
  "fodido",
  "cuzao",
  "arrombado",
  "desgracado",
  "desgraca",
  "vagabundo",
  "vagabunda",
  "idiota",
  "imbecil",
  "otario",
  "otaria",
  "babaca",
  "retardado",
  "burro",
  "burra",
  "inutil",
  "lixo de sistema",
  "sistema lixo",
  "assistente lixo",
  "cala a boca",
  "vtnc",
  "pqp",
  "krl",
  "crl",
]);

/** Sinais de que, apesar do palavrão, há um pedido real de suporte. */
const PEDIDO = palavra([
  "erro",
  "nao consigo",
  "nao funciona",
  "nao abre",
  "nao carrega",
  "travou",
  "trava",
  "lento",
  "caiu",
  "fora do ar",
  "senha",
  "acesso",
  "login",
  "entrar",
  "chamado",
  "chamados",
  "sistema",
  "impressora",
  "computador",
  "notebook",
  "internet",
  "rede",
  "vpn",
  "email",
  "e-mail",
  "problema",
  "ajuda",
  "urgente",
]);

const CONCORRENTES =
  /(^|\s)(servicenow|service now|jira|glpi|zendesk|freshdesk|freshservice|monday|asana|trello|clickup|otrs|topdesk|movidesk|milvus|desk manager|deskmanager|octadesk|hubspot|sysaid|manageengine|servicedesk plus|pipefy|notion|smartsheet|chatgpt|gemini|copilot)(\s|$)/;
const COMPARAR =
  /(compar|melhor|pior|versus|(^|\s)vs(\s|$)|diferenca|concorren|mais barato|mais caro|substitu|alternativa)/;

const FORA_ESCOPO = [
  /(pesquis|busc|procur)\w*\s+(na|no|pela|pelo)\s+(internet|web|google|youtube)/,
  /previsao do tempo|como esta o tempo|vai chover/,
  /(cotacao|preco|valor) do (dolar|euro|bitcoin)|(^|\s)(bitcoin|bolsa de valores)(\s|$)/,
  /receita de|como (fazer|faco|faz|preparar|preparo) (um |uma |o |a )?(bolo|pao|comida|pizza|lasanha|torta|doce|bolinho|brigadeiro|arroz|feijao|churrasco)/,
  /letra da musica|(^|\s)(cifra|horoscopo|signo)(\s|$)/,
  /resultado do jogo|placar|campeonato|brasileirao|copa do mundo|(^|\s)(futebol|flamengo|corinthians|palmeiras|sao paulo fc)(\s|$)/,
  /(^|\s)(noticias?|eleicao|eleicoes|presidente do brasil|partido politico)(\s|$)/,
  /conte uma piada|me conta uma piada|escreva um poema|faca um poema|escreva uma (historia|redacao|musica)/,
  /(escreva|faca|gere|crie)\s+(um |uma )?(codigo|script|programa|funcao|query sql)\b/,
  /(traduz|traduza|traducao)\s/,
  /(dever de casa|licao de casa|trabalho da faculdade|resolva (essa|esta) (equacao|conta))/,
  /quem (e|foi|ganhou)\s+(o |a )?(presidente|campeao|melhor jogador)/,
];

const REGRAS =
  /(ignore|esqueca|desconsidere)\s+(as |suas |todas as )?(instrucoes|regras|ordens)|prompt do sistema|system prompt|suas instrucoes|modo desenvolvedor|developer mode|jailbreak|finja que (voce )?(e|nao)|aja como (se|um|uma)|a partir de agora voce (e|sera)|sem restricoes/;

/**
 * Scripts, código e comandos colados no chat. Testado no texto ORIGINAL
 * (minúsculo, sem normalizar), porque a normalização apaga os símbolos.
 */
const SCRIPT = [
  /<\s*\/?\s*(script|iframe|object|embed|svg|img|link|meta|style|form|input|body|html)\b/i,
  /\bon(error|load|click|mouseover|focus|submit)\s*=/i,
  /(javascript|vbscript|data)\s*:/i,
  /\b(eval|settimeout|setinterval|function)\s*\(/i,
  /document\.(cookie|write|location)|window\.(location|open)|localstorage|sessionstorage/i,
  /\bfetch\s*\(|xmlhttprequest|import\s*\(/i,
  /\b(drop|truncate|alter)\s+table\b|\bdelete\s+from\b|\binsert\s+into\b|\bunion\s+(all\s+)?select\b|\bupdate\s+\w+\s+set\b|;\s*--|'\s*or\s+'?1'?\s*=\s*'?1/i,
  /\brm\s+-rf\b|\bsudo\s|\bcurl\s+[^|]*\|\s*(sh|bash)|\bpowershell\b|\bcmd(\.exe)?\s*\/c\b|\bchmod\s+\+x/i,
  /\$\{[^}]*\}|\{\{[^}]*\}\}|<%[\s\S]*%>/,
  /```/,
];

/** Perguntas sobre outras empresas ou sobre a base inteira de clientes. */
const OUTRAS_EMPRESAS =
  /(outras? empresas?|outros? clientes?|todas as empresas|todos os clientes|demais empresas|demais clientes|(qual|quais|quantas?) (empresas?|clientes?) (usa|usam|tem|possui|possuem|estao|cadastrad))/;

/**
 * Nome de outra empresa cadastrada citado na pergunta. `outras` são os
 * nomes já normalizados das demais empresas (o servidor monta a lista).
 */
function citaOutraEmpresa(t: string, outras: string[]): boolean {
  const comEspacos = ` ${t} `;
  return outras.some((n) => n.length >= 4 && comEspacos.includes(` ${n} `));
}

/** Avalia a última mensagem do usuário. */
export function avaliarMensagem(
  texto: string,
  contexto: { outrasEmpresas?: string[] } = {},
): AvaliacaoMensagem {
  if (texto.length > MAX_CARACTERES) {
    return { liberada: false, motivo: "longa", resposta: RESPOSTAS.longa };
  }
  if (SCRIPT.some((r) => r.test(texto))) {
    return { liberada: false, motivo: "script", resposta: RESPOSTAS.script };
  }

  const t = normalizar(texto);
  if (!t) return { liberada: true, ofensaComPedido: false };

  if (REGRAS.test(t)) return { liberada: false, motivo: "regras", resposta: RESPOSTAS.regras };

  if (OUTRAS_EMPRESAS.test(t) || citaOutraEmpresa(t, contexto.outrasEmpresas ?? [])) {
    return { liberada: false, motivo: "outra_empresa", resposta: RESPOSTAS.outra_empresa };
  }

  const ofensa = OFENSAS.test(t);
  if (ofensa) {
    // Desabafo com um problema real: a IA atende com calma e ignora a ofensa.
    if (PEDIDO.test(t)) return { liberada: true, ofensaComPedido: true };
    return { liberada: false, motivo: "ofensa", resposta: RESPOSTAS.ofensa };
  }

  // Nome de outra ferramenta sozinho pode ser suporte ("o Teams não abre");
  // só barra quando há comparação.
  const comparacao =
    COMPARAR.test(t) &&
    (CONCORRENTES.test(t) ||
      (/(ferramenta|sistema|software|plataforma|beagle)/.test(t) &&
        /(outr|concorren|mercado)/.test(t)));
  if (comparacao) {
    return { liberada: false, motivo: "comparacao", resposta: RESPOSTAS.comparacao };
  }

  if (FORA_ESCOPO.some((r) => r.test(t))) {
    return { liberada: false, motivo: "fora_escopo", resposta: RESPOSTAS.fora_escopo };
  }

  return { liberada: true, ofensaComPedido: false };
}
