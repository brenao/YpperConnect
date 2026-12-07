import { lerDependencias, type TipoDependencia } from "@/services/dependencias";

/**
 * Leitura do CSV de cronograma.
 *
 * Puro de propósito: o mesmo módulo roda na tela, para a pré-visualização
 * aparecer sem ida ao servidor, e roda no servidor de novo antes de
 * gravar. Confiar no que o cliente parseou abriria a porta para gravar
 * cronograma que nunca passou por validação nenhuma.
 *
 * O formato nasceu de um caso concreto: a pessoa pede o cronograma a uma
 * IA e precisa trazer o resultado para cá. Por isso o parser é tolerante
 * onde dá — separador, acento no cabeçalho, formato de data, vírgula
 * decimal — e intransigente onde não dá: hierarquia quebrada e
 * predecessora inexistente viram erro, porque produzem cronograma errado
 * em silêncio.
 */

/** Colunas que o arquivo precisa ter para ser reconhecido. */
const OBRIGATORIAS = ["nivel", "tarefa"] as const;

/**
 * Cabeçalhos aceitos por campo.
 *
 * A lista é generosa porque quem gera o arquivo não é quem escreveu este
 * código: uma IA escreve "Duração", "Esforço" ou "Duration" conforme o
 * prompt, e recusar o arquivo por causa da palavra seria um erro que a
 * pessoa não tem como adivinhar.
 */
const SINONIMOS: Record<string, string[]> = {
  nivel: ["nivel", "level", "outline", "wbs"],
  tarefa: ["tarefa", "nome", "task", "titulo", "descricao"],
  duracao: ["duracao", "esforco", "duration", "effort", "horas"],
  unidade: ["unidade", "unit"],
  inicio: ["inicio", "start", "datainicio", "iniciom"],
  fim: ["fim", "termino", "finish", "end", "datafim"],
  predecessora: ["predecessora", "predecessoras", "predecessor", "dependencia", "dependencias"],
  responsavel: ["responsavel", "responsaveis", "owner", "assignee", "recurso"],
  marco: ["marco", "milestone"],
};

export type UnidadeCsv = "horas" | "dias";

/** Uma linha de dados já interpretada. */
export interface LinhaCronograma {
  /** Posição entre as linhas de DADOS, a partir de 1. É o que a predecessora referencia. */
  linha: number;
  nivel: number;
  nome: string;
  duracao: number | null;
  unidade: UnidadeCsv | null;
  inicio: Date | null;
  fim: Date | null;
  predecessoras: {
    numeroDaLinha: number;
    tipo: TipoDependencia;
    defasagem: number;
  }[];
  /** Nomes crus, como vieram. Quem casa com o cadastro é o servidor. */
  responsaveis: string[];
  marco: boolean;
}

export interface ErroImportacao {
  /** Número da linha de dados, ou null quando o problema é do arquivo. */
  linha: number | null;
  mensagem: string;
}

export interface LeituraCsv {
  linhas: LinhaCronograma[];
  erros: ErroImportacao[];
  /** Observações que não impedem a importação. */
  avisos: string[];
}

/** Tira acento e caixa, para comparar cabeçalho e nome de pessoa. */
export function normalizar(v: string): string {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

/** Mesma coisa, mas também sem espaço e pontuação: só para cabeçalho. */
function chaveCabecalho(v: string): string {
  return normalizar(v).replace(/[^a-z0-9]/g, "");
}

/**
 * Quebra uma linha respeitando aspas duplas.
 *
 * Existe porque nome de tarefa com ponto e vírgula é comum ("Migrar
 * base; validar integridade"), e um split cru transformaria metade do
 * nome numa coluna de duração.
 */
function quebrarLinha(linha: string, sep: string): string[] {
  const campos: string[] = [];
  let atual = "";
  let dentroDeAspas = false;

  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') {
      // Aspas duplicadas dentro do campo são uma aspa literal.
      if (dentroDeAspas && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else {
        dentroDeAspas = !dentroDeAspas;
      }
      continue;
    }
    if (c === sep && !dentroDeAspas) {
      campos.push(atual);
      atual = "";
      continue;
    }
    atual += c;
  }
  campos.push(atual);
  return campos.map((c) => c.trim());
}

/**
 * Descobre o separador pela linha de cabeçalho.
 *
 * O Excel em português grava com `;` e uma IA quase sempre devolve `,`.
 * Escolher um e recusar o outro criaria um erro que a pessoa não causou
 * e não sabe corrigir.
 */
function detectarSeparador(cabecalho: string): string {
  const pontoEVirgula = (cabecalho.match(/;/g) ?? []).length;
  const virgula = (cabecalho.match(/,/g) ?? []).length;
  const tab = (cabecalho.match(/\t/g) ?? []).length;
  if (tab > pontoEVirgula && tab > virgula) return "\t";
  return virgula > pontoEVirgula ? "," : ";";
}

/** Número com vírgula ou ponto decimal. Vazio vira null. */
function lerNumero(v: string): number | null {
  const limpo = v.trim().replace(",", ".");
  if (limpo === "") return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

/**
 * Data em dd/mm/aaaa ou aaaa-mm-dd.
 *
 * Fixa meio-dia para a data não escorregar um dia ao atravessar fuso —
 * o mesmo cuidado que a grade do cronograma já toma.
 */
function lerData(v: string): Date | null | "invalida" {
  const t = v.trim();
  if (t === "") return null;

  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (br) {
    const d = new Date(Number(br[3]), Number(br[2]) - 1, Number(br[1]), 12, 0, 0);
    return Number.isNaN(d.getTime()) ? "invalida" : d;
  }

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), 12, 0, 0);
    return Number.isNaN(d.getTime()) ? "invalida" : d;
  }

  return "invalida";
}

function lerUnidade(v: string): UnidadeCsv | null {
  const t = normalizar(v);
  if (t === "") return null;
  if (t.startsWith("h")) return "horas";
  if (t.startsWith("d")) return "dias";
  return null;
}

function lerBooleano(v: string): boolean {
  const t = normalizar(v);
  return t === "sim" || t === "s" || t === "x" || t === "true" || t === "1";
}

/**
 * Lê o arquivo inteiro.
 *
 * Nunca devolve importação parcial: quando há erro, a tela mostra a
 * lista e nada é gravado. Meio cronograma importado é pior do que
 * nenhum, porque a pessoa não sabe onde a carga parou e acaba
 * duplicando as linhas na segunda tentativa.
 */
export function lerCsvCronograma(texto: string): LeituraCsv {
  const erros: ErroImportacao[] = [];
  const avisos: string[] = [];

  // O Excel grava BOM no começo do arquivo, e ele gruda no primeiro
  // cabeçalho, e o primeiro rótulo deixaria de casar com nada.
  const limpo = texto.replace(/^\uFEFF/, "");

  if (limpo.trim() === "") {
    return {
      linhas: [],
      erros: [{ linha: null, mensagem: "O arquivo está vazio." }],
      avisos,
    };
  }

  // Um byte nulo é sinal de arquivo binário renomeado para .csv — e a
  // mensagem precisa dizer isso, não listar cem erros de coluna.
  if (limpo.includes("\u0000")) {
    return {
      linhas: [],
      erros: [
        {
          linha: null,
          mensagem:
            "O arquivo não é um CSV válido. Salve a planilha como CSV antes de importar, " +
            "ou use o modelo.",
        },
      ],
      avisos,
    };
  }

  const linhasBrutas = limpo
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== "");

  const cabecalhoBruto = linhasBrutas[0];
  if (cabecalhoBruto === undefined) {
    return {
      linhas: [],
      erros: [{ linha: null, mensagem: "O arquivo está vazio." }],
      avisos,
    };
  }

  const sep = detectarSeparador(cabecalhoBruto);
  const cabecalho = quebrarLinha(cabecalhoBruto, sep).map(chaveCabecalho);

  /** Índice de cada campo conhecido, -1 quando a coluna não veio. */
  const col: Record<string, number> = {};
  for (const [campo, nomes] of Object.entries(SINONIMOS)) {
    col[campo] = cabecalho.findIndex((c) => nomes.includes(c));
  }

  const faltando = OBRIGATORIAS.filter((c) => (col[c] ?? -1) < 0);
  if (faltando.length > 0) {
    return {
      linhas: [],
      erros: [
        {
          linha: null,
          mensagem:
            `O arquivo não tem o formato esperado: ${faltando.join(" e ")} ` +
            `${faltando.length > 1 ? "não foram encontrados" : "não foi encontrado"} no cabeçalho. ` +
            `Baixe o modelo e preencha a partir dele.`,
        },
      ],
      avisos,
    };
  }

  const campo = (campos: string[], nome: string): string => {
    const i = col[nome] ?? -1;
    return i < 0 ? "" : (campos[i] ?? "");
  };

  const linhas: LinhaCronograma[] = [];

  linhasBrutas.slice(1).forEach((bruta, i) => {
    const n = i + 1;
    const campos = quebrarLinha(bruta, sep);

    const nome = campo(campos, "tarefa").trim();
    const nivelTexto = campo(campos, "nivel").trim();

    // Linha com separadores e nada dentro: o Excel costuma exportar
    // algumas no fim do arquivo, e tratá-las como erro faria todo
    // arquivo salvo por ele ser recusado.
    if (nome === "" && nivelTexto === "") return;

    if (nome === "") {
      erros.push({ linha: n, mensagem: "A coluna Tarefa está vazia." });
      return;
    }
    if (nome.length > 300) {
      erros.push({
        linha: n,
        mensagem: "O nome da tarefa passa de 300 caracteres.",
      });
      return;
    }

    const nivel = Number(nivelTexto);
    if (!Number.isInteger(nivel) || nivel < 1 || nivel > 10) {
      erros.push({
        linha: n,
        mensagem: `Nivel precisa ser um número inteiro de 1 a 10 (veio "${nivelTexto}").`,
      });
      return;
    }

    const duracao = lerNumero(campo(campos, "duracao"));
    if (duracao !== null && duracao <= 0) {
      erros.push({
        linha: n,
        mensagem: "A duração precisa ser maior que zero.",
      });
      return;
    }

    const inicio = lerData(campo(campos, "inicio"));
    if (inicio === "invalida") {
      erros.push({
        linha: n,
        mensagem: "Início inválido. Use dd/mm/aaaa ou aaaa-mm-dd.",
      });
      return;
    }
    const fim = lerData(campo(campos, "fim"));
    if (fim === "invalida") {
      erros.push({
        linha: n,
        mensagem: "Fim inválido. Use dd/mm/aaaa ou aaaa-mm-dd.",
      });
      return;
    }
    if (inicio && fim && fim < inicio) {
      erros.push({ linha: n, mensagem: "O fim é anterior ao início." });
      return;
    }

    // Mesma notação da grade — "3", "7II", "12TI+2" —, lida pelo mesmo
    // parser. Duas gramáticas para a mesma coisa seria pedir que a
    // pessoa aprendesse a segunda sem motivo.
    const textoPred = campo(campos, "predecessora").trim();
    const { lidas, invalidos } = lerDependencias(textoPred);
    if (invalidos.length > 0) {
      erros.push({
        linha: n,
        mensagem:
          `Não entendi a predecessora "${invalidos[0]}". ` +
          `Use o número da linha, opcionalmente com TI, II, TT ou IT e ±dias. Ex.: 7II+2`,
      });
      return;
    }

    const responsaveis = campo(campos, "responsavel")
      .split("|")
      .map((r) => r.trim())
      .filter((r) => r !== "");

    linhas.push({
      linha: n,
      nivel,
      nome,
      duracao,
      unidade: lerUnidade(campo(campos, "unidade")),
      inicio: inicio ?? null,
      fim: fim ?? null,
      predecessoras: lidas,
      responsaveis,
      marco: lerBooleano(campo(campos, "marco")),
    });
  });

  if (linhas.length === 0 && erros.length === 0) {
    erros.push({
      linha: null,
      mensagem: "O arquivo não tem nenhuma linha de tarefa.",
    });
  }

  // A hierarquia só pode ser conferida com o arquivo inteiro em mãos: um
  // nível 3 depois de um nível 1 não tem mãe, e gravar assim produziria
  // tarefa solta na raiz sem ninguém entender por quê.
  let anterior = 0;
  for (const l of linhas) {
    if (anterior === 0 && l.nivel !== 1) {
      erros.push({
        linha: l.linha,
        mensagem: "A primeira tarefa precisa estar no nível 1.",
      });
    } else if (l.nivel > anterior + 1) {
      erros.push({
        linha: l.linha,
        mensagem: `Nível ${l.nivel} depois de nível ${anterior}: não há tarefa de nível ${
          l.nivel - 1
        } para ser a mãe desta.`,
      });
    }
    anterior = l.nivel;
  }

  // Predecessora precisa existir e não pode ser a própria linha nem uma
  // posterior — dependência para frente é quase sempre linha trocada.
  const existentes = new Set(linhas.map((l) => l.linha));
  for (const l of linhas) {
    for (const p of l.predecessoras) {
      if (!existentes.has(p.numeroDaLinha)) {
        erros.push({
          linha: l.linha,
          mensagem: `A predecessora ${p.numeroDaLinha} não existe no arquivo.`,
        });
      } else if (p.numeroDaLinha === l.linha) {
        erros.push({
          linha: l.linha,
          mensagem: "Uma tarefa não pode depender de si mesma.",
        });
      }
    }
  }

  // Mãe com duração ou responsável: não é erro, mas o valor seria
  // descartado em silêncio, e silêncio aqui vira "o sistema perdeu o que
  // eu preenchi".
  const temFilha = new Set<number>();
  linhas.forEach((l, i) => {
    const proxima = linhas[i + 1];
    if (proxima && proxima.nivel > l.nivel) temFilha.add(l.linha);
  });

  const maesPreenchidas = linhas.filter(
    (l) => temFilha.has(l.linha) && (l.duracao !== null || l.responsaveis.length > 0),
  );
  if (maesPreenchidas.length > 0) {
    avisos.push(
      `${maesPreenchidas.length} tarefa(s) com subtarefas tinham duração ou responsável. ` +
        `Esses valores vêm da soma das filhas e foram ignorados.`,
    );
  }

  return { linhas, erros, avisos };
}

/**
 * Modelo para baixar.
 *
 * Vem com três linhas de exemplo em vez de só o cabeçalho: um arquivo
 * vazio não mostra como a hierarquia funciona, e é justamente a coluna
 * Nivel que confunde quem abre pela primeira vez.
 *
 * O BOM é o que faz o Excel brasileiro abrir os acentos corretamente.
 */
export const MODELO_CSV =
  "\uFEFF" +
  [
    "Nivel;Tarefa;Duracao;Unidade;Inicio;Fim;Predecessora;Responsavel;Marco",
    "1;Levantamento;;;;;;;",
    "2;Entrevistas com as áreas;16;h;;;;Maria Silva;",
    "2;Mapa de processos;8;h;;;2;João Souza|Ana Lima;",
    "1;Desenvolvimento;;;;;;;",
    "2;Modelagem do banco;24;h;;;3;João Souza;",
    "1;Entrega;;;;;5;;sim",
  ].join("\r\n") +
  "\r\n";
