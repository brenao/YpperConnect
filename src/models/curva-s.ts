/**
 * Curva S do projeto: horas e custo planejados × realizados, acumulados
 * por semana, e o valor agregado de hoje (EVM).
 *
 * Planejado: o esforço de cada tarefa-folha, espalhado por igual nos dias
 * úteis (seg a sex) entre início e término; custo = horas × custo/hora
 * médio dos responsáveis. Realizado: os apontamentos de horas.
 */

export interface TarefaCurva {
  id: string;
  folha: boolean;
  inicio: string; // AAAA-MM-DD
  fim: string;
  progresso: number; // 0 a 100
  horas: number; // esforço planejado
  custoHora: number | null;
}

export interface ApontamentoCurva {
  data: string;
  minutos: number;
  custoHora: number | null;
}

export interface PontoCurva {
  semana: string; // segunda-feira da semana, AAAA-MM-DD
  planejadoHoras: number;
  /** Nulo nas semanas futuras (a linha do realizado para em hoje). */
  realizadoHoras: number | null;
  planejadoCusto: number;
  realizadoCusto: number | null;
}

export interface CurvaS {
  pontos: PontoCurva[];
  totalPlanejadoHoras: number;
  totalPlanejadoCusto: number;
  realizadoHoras: number;
  realizadoCusto: number;
  /** Valor planejado até hoje (VP). */
  vpHoje: number;
  /** Valor agregado: progresso × custo planejado de cada tarefa (VA). */
  agregado: number;
  /** Índices; nulos quando não há base para calcular. */
  spi: number | null;
  cpi: number | null;
  /** Sem custo/hora cadastrado, a curva usa horas. */
  usaCusto: boolean;
}

const DIA = 86_400_000;
const paraData = (s: string) => new Date(`${s}T12:00:00Z`);
const paraTexto = (d: Date) => d.toISOString().slice(0, 10);

function segunda(d: Date): Date {
  const dow = d.getUTCDay(); // 0 = domingo
  const delta = dow === 0 ? -6 : 1 - dow;
  return new Date(d.getTime() + delta * DIA);
}

function diasUteis(ini: Date, fim: Date): Date[] {
  const out: Date[] = [];
  for (let t = ini.getTime(); t <= fim.getTime(); t += DIA) {
    const d = new Date(t);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(d);
  }
  if (out.length === 0) out.push(ini); // tarefa só no fim de semana
  return out;
}

export function calcularCurvaS(
  tarefas: TarefaCurva[],
  apontamentos: ApontamentoCurva[],
  hoje: string,
): CurvaS {
  const folhas = tarefas.filter((t) => t.folha);
  const usaCusto =
    folhas.some((t) => (t.custoHora ?? 0) > 0) || apontamentos.some((a) => (a.custoHora ?? 0) > 0);

  const planHoras = new Map<string, number>();
  const planCusto = new Map<string, number>();
  let totalH = 0;
  let totalC = 0;
  let agregado = 0;
  let vpHoje = 0;
  const hojeD = paraData(hoje);
  let minIni: Date | null = null;
  let maxFim: Date | null = null;

  for (const t of folhas) {
    const ini = paraData(t.inicio);
    const fim = paraData(t.fim < t.inicio ? t.inicio : t.fim);
    if (!minIni || ini < minIni) minIni = ini;
    if (!maxFim || fim > maxFim) maxFim = fim;
    const dias = diasUteis(ini, fim);
    const hDia = t.horas / dias.length;
    const ch = t.custoHora ?? 0;
    for (const d of dias) {
      const s = paraTexto(segunda(d));
      planHoras.set(s, (planHoras.get(s) ?? 0) + hDia);
      planCusto.set(s, (planCusto.get(s) ?? 0) + hDia * ch);
      if (d <= hojeD) vpHoje += usaCusto ? hDia * ch : hDia;
    }
    totalH += t.horas;
    totalC += t.horas * ch;
    agregado +=
      (Math.min(100, Math.max(0, t.progresso)) / 100) * (usaCusto ? t.horas * ch : t.horas);
  }

  const realHoras = new Map<string, number>();
  const realCusto = new Map<string, number>();
  let rh = 0;
  let rc = 0;
  for (const a of apontamentos) {
    const d = paraData(a.data);
    if (!minIni || d < minIni) minIni = d;
    const s = paraTexto(segunda(d));
    const h = a.minutos / 60;
    realHoras.set(s, (realHoras.get(s) ?? 0) + h);
    realCusto.set(s, (realCusto.get(s) ?? 0) + h * (a.custoHora ?? 0));
    rh += h;
    rc += h * (a.custoHora ?? 0);
  }

  const pontos: PontoCurva[] = [];
  if (minIni) {
    const fimSerie = maxFim && maxFim > hojeD ? maxFim : hojeD;
    let ap = 0;
    let ar = 0;
    let cp = 0;
    let cr = 0;
    for (let s = segunda(minIni); s <= fimSerie; s = new Date(s.getTime() + 7 * DIA)) {
      const k = paraTexto(s);
      ap += planHoras.get(k) ?? 0;
      cp += planCusto.get(k) ?? 0;
      const futuro = s > hojeD;
      if (!futuro) {
        ar += realHoras.get(k) ?? 0;
        cr += realCusto.get(k) ?? 0;
      }
      pontos.push({
        semana: k,
        planejadoHoras: Math.round(ap * 10) / 10,
        realizadoHoras: futuro ? null : Math.round(ar * 10) / 10,
        planejadoCusto: Math.round(cp * 100) / 100,
        realizadoCusto: futuro ? null : Math.round(cr * 100) / 100,
      });
      if (pontos.length > 260) break; // 5 anos
    }
  }

  const real = usaCusto ? rc : rh;
  return {
    pontos,
    totalPlanejadoHoras: Math.round(totalH * 10) / 10,
    totalPlanejadoCusto: Math.round(totalC * 100) / 100,
    realizadoHoras: Math.round(rh * 10) / 10,
    realizadoCusto: Math.round(rc * 100) / 100,
    vpHoje: Math.round(vpHoje * 100) / 100,
    agregado: Math.round(agregado * 100) / 100,
    spi: vpHoje > 0 ? Math.round((agregado / vpHoje) * 100) / 100 : null,
    cpi: real > 0 ? Math.round((agregado / real) * 100) / 100 : null,
    usaCusto,
  };
}
