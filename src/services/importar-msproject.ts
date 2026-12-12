/**
 * Importação do Microsoft Project (XML).
 *
 * O Project salva em XML (Arquivo › Salvar como › XML, o formato
 * "MSPDI"). Em vez de um segundo caminho de gravação, o XML é convertido
 * aqui para o mesmo CSV do importador de cronograma: a pré-visualização,
 * as validações e a gravação no servidor são as mesmas, e o servidor
 * nunca precisa confiar no que o navegador entendeu do XML.
 *
 * Puro e sem DOMParser, para rodar igual em qualquer lugar.
 *
 * O que vem: hierarquia (nível), nome, duração das tarefas folha, início
 * das tarefas sem predecessora, predecessoras com tipo e defasagem,
 * marcos e responsáveis (pelas atribuições de recurso). O que não vem:
 * percentual concluído, custos e calendários do Project.
 */

export interface ConversaoProject {
  csv: string | null;
  erro: string | null;
  avisos: string[];
  tarefas: number;
}

/** O arquivo parece um XML do Project? */
export function pareceMsProject(nomeArquivo: string, texto: string): boolean {
  if (/\.xml$/i.test(nomeArquivo)) return true;
  const inicio = texto.slice(0, 2000);
  return /<Project[\s>]/.test(inicio) && /schemas\.microsoft\.com\/project/.test(inicio);
}

function decodificar(v: string): string {
  return v
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Blocos <tag>...</tag> de primeiro nível dentro do texto. */
function blocos(texto: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g");
  return [...texto.matchAll(re)].map((m) => m[1] ?? "");
}

/** Valor de um campo simples, ignorando o que estiver em sub-blocos. */
function campo(texto: string, tag: string): string | null {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(texto);
  return m ? decodificar((m[1] ?? "").trim()) : null;
}

/** Tira sub-blocos que repetem nomes de campo (Baseline tem Start/Finish próprios). */
function semSubblocos(task: string): string {
  return task.replace(
    /<(Baseline|ExtendedAttribute|TimephasedData|PredecessorLink|OutlineCode)(?:\s[^>]*)?>[\s\S]*?<\/\1>/g,
    "",
  );
}

/** "PT16H0M0S" → horas. */
function horasDaDuracao(v: string | null): number | null {
  if (!v) return null;
  const m =
    /^P(?:(\d+(?:\.\d+)?)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(
      v.trim(),
    );
  if (!m) return null;
  const dias = Number(m[1] ?? 0);
  const h = Number(m[2] ?? 0);
  const min = Number(m[3] ?? 0);
  const s = Number(m[4] ?? 0);
  return dias * 24 + h + min / 60 + s / 3600;
}

function csvCampo(v: string): string {
  return /[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Tipo do Project → tipo do BeagleOne. 0 TT, 1 TI, 2 IT, 3 II. */
const TIPO: Record<string, string> = { "0": "TT", "1": "", "2": "IT", "3": "II" };

export function msProjectParaCsv(xml: string): ConversaoProject {
  const avisos: string[] = [];
  const vazio = (erro: string): ConversaoProject => ({ csv: null, erro, avisos, tarefas: 0 });

  if (!/<Project[\s>]/.test(xml) || !/<Tasks>/.test(xml)) {
    return vazio(
      "Este XML não parece um arquivo do MS Project. No Project, use Arquivo › Salvar como › XML.",
    );
  }

  // Recursos e atribuições: quem é responsável por cada tarefa.
  const nomeRecurso = new Map<string, string>();
  for (const r of blocos(blocos(xml, "Resources")[0] ?? "", "Resource")) {
    const uid = campo(r, "UID");
    const nome = campo(semSubblocos(r), "Name");
    if (uid && nome) nomeRecurso.set(uid, nome.replace(/\|/g, "/"));
  }
  const responsaveis = new Map<string, string[]>();
  for (const a of blocos(blocos(xml, "Assignments")[0] ?? "", "Assignment")) {
    const tarefa = campo(a, "TaskUID");
    const nome = nomeRecurso.get(campo(a, "ResourceUID") ?? "");
    if (tarefa && nome) responsaveis.set(tarefa, [...(responsaveis.get(tarefa) ?? []), nome]);
  }

  interface Tarefa {
    uid: string;
    nivel: number;
    nome: string;
    horas: number | null;
    inicio: string | null;
    marco: boolean;
    preds: { uid: string; tipo: string; lagDias: number }[];
  }

  const tarefas: Tarefa[] = [];
  for (const bruto of blocos(blocos(xml, "Tasks")[0] ?? "", "Task")) {
    const t = semSubblocos(bruto);
    if (campo(t, "IsNull") === "1") continue;
    const nivel = Number(campo(t, "OutlineLevel") ?? "1");
    // Nível 0 é o resumo do projeto inteiro: o projeto já existe aqui.
    if (!Number.isFinite(nivel) || nivel < 1) continue;
    const nome = (campo(t, "Name") ?? "").trim();
    if (!nome) continue;
    const preds = blocos(bruto, "PredecessorLink").map((p) => {
      const lag = Number(campo(p, "LinkLag") ?? "0");
      // LinkLag vem em décimos de minuto; dia de trabalho de 8 horas.
      const lagDias = Math.round(lag / 10 / 60 / 8);
      return { uid: campo(p, "PredecessorUID") ?? "", tipo: campo(p, "Type") ?? "1", lagDias };
    });
    tarefas.push({
      uid: campo(t, "UID") ?? "",
      nivel,
      nome: nome.slice(0, 300),
      horas: horasDaDuracao(campo(t, "Duration")),
      inicio: (campo(t, "Start") ?? "").slice(0, 10) || null,
      marco: campo(t, "Milestone") === "1",
      preds,
    });
  }

  if (tarefas.length === 0) return vazio("O arquivo do Project não tem nenhuma tarefa.");

  // Níveis acima de 10 sobem para 10 (o cronograma aceita até 10).
  if (tarefas.some((t) => t.nivel > 10)) {
    avisos.push("Tarefas com mais de 10 níveis de profundidade foram colocadas no nível 10.");
    for (const t of tarefas) t.nivel = Math.min(t.nivel, 10);
  }

  const linhaDoUid = new Map(tarefas.map((t, i) => [t.uid, i + 1]));
  const temFilha = new Set<number>();
  tarefas.forEach((t, i) => {
    const prox = tarefas[i + 1];
    if (prox && prox.nivel > t.nivel) temFilha.add(i);
  });

  let ignoradas = 0;
  const linhas = tarefas.map((t, i) => {
    const folha = !temFilha.has(i);
    const preds = t.preds
      .map((p) => {
        const n = linhaDoUid.get(p.uid);
        if (!n) {
          ignoradas += 1;
          return null;
        }
        const lag = Math.max(-365, Math.min(365, p.lagDias));
        return `${n}${TIPO[p.tipo] ?? ""}${lag > 0 ? `+${lag}` : lag < 0 ? `${lag}` : ""}`;
      })
      .filter((p): p is string => p !== null);

    let duracao = "";
    let unidade = "";
    if (folha && !t.marco && t.horas !== null && t.horas > 0) {
      if (t.horas % 8 === 0) {
        duracao = String(t.horas / 8);
        unidade = "d";
      } else {
        duracao = String(Math.round(t.horas * 100) / 100).replace(".", ",");
        unidade = "h";
      }
    }

    // Só ancora data onde nada mais define o início: folha sem predecessora.
    const inicio = folha && preds.length === 0 && t.inicio ? t.inicio : "";
    const resp = folha ? (responsaveis.get(t.uid) ?? []).join("|") : "";

    return [
      String(t.nivel),
      csvCampo(t.nome),
      duracao,
      unidade,
      inicio,
      "",
      preds.join(","),
      csvCampo(resp),
      t.marco ? "sim" : "",
    ].join(";");
  });

  if (ignoradas > 0) {
    avisos.push(
      `${ignoradas} predecessora(s) apontavam para tarefas fora do arquivo e foram ignoradas.`,
    );
  }
  avisos.push(
    "Do MS Project vêm a estrutura, as durações, as dependências, os marcos e os responsáveis. Percentual concluído e custos não são importados.",
  );

  const cabecalho = "Nivel;Tarefa;Duracao;Unidade;Inicio;Fim;Predecessora;Responsavel;Marco";
  return {
    csv: [cabecalho, ...linhas].join("\r\n") + "\r\n",
    erro: null,
    avisos,
    tarefas: tarefas.length,
  };
}
