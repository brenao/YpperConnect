/**
 * Exportação do cronograma para o Microsoft Project (XML "MSPDI").
 *
 * No Project: Arquivo › Abrir › escolher o .xml. Vai: hierarquia, nome,
 * datas, duração (esforço), marcos, % concluído, predecessoras com tipo e
 * defasagem, recursos com custo/hora e atribuições. O Project recalcula
 * as datas com o calendário padrão (seg a sex, 8h às 12h e 13h às 17h).
 *
 * Puro: o navegador monta o arquivo com os dados que já tem na tela.
 */

export interface TarefaExport {
  id: string;
  paiId: string | null;
  nome: string;
  inicio: string; // AAAA-MM-DD
  fim: string;
  progresso: number;
  marco: boolean;
  duracao: number | null;
  duracaoUnidade: string | null;
  ordem: number;
  restricaoInicio: string | null;
}

export interface DependenciaExport {
  predecessoraId: string;
  tipo: "TI" | "II" | "TT" | "IT";
  defasagem: number; // dias
}

export interface RecursoExport {
  id: string;
  nome: string;
  custoHora: number | null;
}

const TIPO_LINK: Record<DependenciaExport["tipo"], number> = { TT: 0, TI: 1, IT: 2, II: 3 };

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Caracteres de controle não são aceitos em XML 1.0.
    .split("")
    .filter((c) => {
      const n = c.charCodeAt(0);
      return n >= 32 || n === 9 || n === 10 || n === 13;
    })
    .join("");

const duracao = (horas: number) => {
  const h = Math.floor(horas);
  const m = Math.round((horas - h) * 60);
  return `PT${h}H${m}M0S`;
};

export function gerarXmlMsProject(d: {
  nomeProjeto: string;
  inicioProjeto: string;
  fimProjeto: string;
  tarefas: TarefaExport[];
  predecessoras: Record<string, DependenciaExport[]>;
  responsaveis: Record<string, string[]>;
  recursos: RecursoExport[];
}): string {
  // Árvore na ordem do cronograma.
  const filhos = new Map<string | null, TarefaExport[]>();
  for (const t of d.tarefas) {
    const k = t.paiId && d.tarefas.some((x) => x.id === t.paiId) ? t.paiId : null;
    filhos.set(k, [...(filhos.get(k) ?? []), t]);
  }
  for (const l of filhos.values()) l.sort((a, b) => a.ordem - b.ordem);

  const ordem: { t: TarefaExport; nivel: number; numero: string }[] = [];
  const visitar = (pai: string | null, nivel: number, prefixo: string) => {
    (filhos.get(pai) ?? []).forEach((t, i) => {
      const numero = prefixo ? `${prefixo}.${i + 1}` : String(i + 1);
      ordem.push({ t, nivel, numero });
      if (nivel < 50) visitar(t.id, nivel + 1, numero);
    });
  };
  visitar(null, 1, "");

  const uid = new Map(ordem.map((o, i) => [o.t.id, i + 1]));
  const temFilhos = (id: string) => (filhos.get(id) ?? []).length > 0;
  const recursosUsados = d.recursos.filter((r) =>
    Object.values(d.responsaveis).some((l) => l.includes(r.id)),
  );
  const uidRecurso = new Map(recursosUsados.map((r, i) => [r.id, i + 1]));

  const linhas: string[] = [];
  linhas.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
  linhas.push('<Project xmlns="http://schemas.microsoft.com/project">');
  linhas.push(`<Name>${esc(d.nomeProjeto)}.xml</Name>`);
  linhas.push(`<Title>${esc(d.nomeProjeto)}</Title>`);
  linhas.push("<ScheduleFromStart>1</ScheduleFromStart>");
  linhas.push(`<StartDate>${d.inicioProjeto}T08:00:00</StartDate>`);
  linhas.push(`<FinishDate>${d.fimProjeto}T17:00:00</FinishDate>`);
  linhas.push("<DefaultStartTime>08:00:00</DefaultStartTime>");
  linhas.push("<DefaultFinishTime>17:00:00</DefaultFinishTime>");
  linhas.push("<MinutesPerDay>480</MinutesPerDay><MinutesPerWeek>2400</MinutesPerWeek>");
  linhas.push("<DaysPerMonth>20</DaysPerMonth><CurrencySymbol>R$</CurrencySymbol>");
  linhas.push("<CurrencyCode>BRL</CurrencyCode><CalendarUID>1</CalendarUID>");
  linhas.push(
    "<Calendars><Calendar><UID>1</UID><Name>Padrão</Name><IsBaseCalendar>1</IsBaseCalendar>",
  );
  linhas.push("<WeekDays>");
  for (let dia = 1; dia <= 7; dia++) {
    if (dia === 1 || dia === 7) {
      linhas.push(`<WeekDay><DayType>${dia}</DayType><DayWorking>0</DayWorking></WeekDay>`);
    } else {
      linhas.push(
        `<WeekDay><DayType>${dia}</DayType><DayWorking>1</DayWorking><WorkingTimes>` +
          "<WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime>" +
          "<WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime>" +
          "</WorkingTimes></WeekDay>",
      );
    }
  }
  linhas.push("</WeekDays></Calendar></Calendars>");

  linhas.push("<Tasks>");
  linhas.push(
    `<Task><UID>0</UID><ID>0</ID><Name>${esc(d.nomeProjeto)}</Name><OutlineNumber>0</OutlineNumber>` +
      "<OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>",
  );
  ordem.forEach(({ t, nivel, numero }, i) => {
    const resumo = temFilhos(t.id);
    const horas = t.marco
      ? 0
      : t.duracao === null
        ? null
        : t.duracaoUnidade === "dias"
          ? t.duracao * 8
          : t.duracao;
    const partes = [
      `<UID>${i + 1}</UID>`,
      `<ID>${i + 1}</ID>`,
      `<Name>${esc(t.nome)}</Name>`,
      "<Type>1</Type>",
      `<OutlineNumber>${numero}</OutlineNumber>`,
      `<OutlineLevel>${nivel}</OutlineLevel>`,
      `<Start>${t.inicio}T08:00:00</Start>`,
      `<Finish>${t.fim}T17:00:00</Finish>`,
      horas !== null && !resumo ? `<Duration>${duracao(horas)}</Duration>` : "",
      horas !== null && !resumo ? `<Work>${duracao(horas)}</Work>` : "",
      `<DurationFormat>${t.duracaoUnidade === "horas" ? 5 : 7}</DurationFormat>`,
      `<Milestone>${t.marco ? 1 : 0}</Milestone>`,
      `<Summary>${resumo ? 1 : 0}</Summary>`,
      `<PercentComplete>${Math.round(Math.min(100, Math.max(0, t.progresso)))}</PercentComplete>`,
      "<Manual>0</Manual>",
      t.restricaoInicio
        ? `<ConstraintType>4</ConstraintType><ConstraintDate>${t.restricaoInicio}T08:00:00</ConstraintDate>`
        : "<ConstraintType>0</ConstraintType>",
    ];
    for (const p of d.predecessoras[t.id] ?? []) {
      const pu = uid.get(p.predecessoraId);
      if (!pu) continue;
      partes.push(
        `<PredecessorLink><PredecessorUID>${pu}</PredecessorUID><Type>${TIPO_LINK[p.tipo] ?? 1}</Type>` +
          `<CrossProject>0</CrossProject><LinkLag>${Math.round(p.defasagem * 480 * 10)}</LinkLag>` +
          "<LagFormat>7</LagFormat></PredecessorLink>",
      );
    }
    linhas.push(`<Task>${partes.join("")}</Task>`);
  });
  linhas.push("</Tasks>");

  linhas.push("<Resources>");
  linhas.push("<Resource><UID>0</UID><ID>0</ID><Type>1</Type><IsNull>0</IsNull></Resource>");
  recursosUsados.forEach((r, i) => {
    linhas.push(
      `<Resource><UID>${i + 1}</UID><ID>${i + 1}</ID><Name>${esc(r.nome)}</Name><Type>1</Type>` +
        `<MaxUnits>1.00</MaxUnits><StandardRate>${(r.custoHora ?? 0).toFixed(2)}</StandardRate>` +
        "<StandardRateFormat>2</StandardRateFormat></Resource>",
    );
  });
  linhas.push("</Resources>");

  linhas.push("<Assignments>");
  let a = 1;
  for (const { t } of ordem) {
    if (temFilhos(t.id)) continue;
    for (const rid of d.responsaveis[t.id] ?? []) {
      const ru = uidRecurso.get(rid);
      if (!ru) continue;
      linhas.push(
        `<Assignment><UID>${a++}</UID><TaskUID>${uid.get(t.id)}</TaskUID><ResourceUID>${ru}</ResourceUID>` +
          "<Units>1</Units></Assignment>",
      );
    }
  }
  linhas.push("</Assignments>");
  linhas.push("</Project>");
  return linhas.join("\n");
}
