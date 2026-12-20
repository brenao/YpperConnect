import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2, Pause, Play, Trash2 } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { calcularCurvaS, type TarefaCurva } from "@/models/curva-s";
import {
  apontamentosProjetoFn,
  excluirHorasFn,
  lancarHorasFn,
} from "@/services/apontamentos.functions";

/** Tarefa do jeito que a tela do projeto já tem. */
export interface TarefaHoras {
  id: string;
  paiId: string | null;
  nome: string;
  inicio: Date | string;
  fim: Date | string;
  progresso: number;
  marco: boolean;
  duracao: number | null;
  duracaoUnidade: string | null;
}

const dataTexto = (d: Date | string) =>
  (typeof d === "string" ? new Date(d) : d).toISOString().slice(0, 10);
const hojeSp = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const fmtH = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
};
const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "1:30", "1,5", "90m" ou "2h" → minutos. */
export function lerDuracao(v: string): number | null {
  const t = v.trim().toLowerCase().replace(/\s/g, "");
  if (!t) return null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,2}):(\d{2})$/.exec(t))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = /^(\d{1,2})h(\d{1,2})?m?$/.exec(t))) return Number(m[1]) * 60 + Number(m[2] ?? 0);
  if ((m = /^(\d{1,4})m(in)?$/.exec(t))) return Number(m[1]);
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 60) : null;
}

// ------------------------------------------------------------ cronômetro

const CHAVE_CRONOMETRO = "bo-cronometro";
interface Cronometro {
  projetoId: string;
  tarefaId: string;
  inicio: number;
}
function lerCronometro(): Cronometro | null {
  try {
    const v = localStorage.getItem(CHAVE_CRONOMETRO);
    return v ? (JSON.parse(v) as Cronometro) : null;
  } catch {
    return null;
  }
}
function gravarCronometro(c: Cronometro | null) {
  try {
    if (c) localStorage.setItem(CHAVE_CRONOMETRO, JSON.stringify(c));
    else localStorage.removeItem(CHAVE_CRONOMETRO);
  } catch {
    /* navegador sem armazenamento: o cronômetro vale só nesta tela */
  }
}

/** Formulário de lançamento com cronômetro (usado no projeto e em Minhas horas). */
export function LancarHoras({
  tarefas,
  projetoDaTarefa,
  aoLancar,
}: {
  tarefas: { id: string; rotulo: string }[];
  projetoDaTarefa: (tarefaId: string) => string;
  aoLancar: () => void;
}) {
  const [tarefaId, setTarefaId] = useState("");
  const [data, setData] = useState(hojeSp());
  const [duracao, setDuracao] = useState("");
  const [descricao, setDescricao] = useState("");
  const [crono, setCrono] = useState<Cronometro | null>(null);
  const [agora, setAgora] = useState(Date.now());

  useEffect(() => {
    const c = lerCronometro();
    if (c && tarefas.some((t) => t.id === c.tarefaId)) {
      setCrono(c);
      setTarefaId(c.tarefaId);
    }
  }, [tarefas]);
  useEffect(() => {
    if (!crono) return;
    const i = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(i);
  }, [crono]);

  const lancar = useMutation({
    mutationFn: () => {
      const minutos = lerDuracao(duracao);
      if (!minutos) throw new Error("Informe a duração (ex.: 1:30 ou 1,5).");
      return lancarHorasFn({
        data: { projetoId: projetoDaTarefa(tarefaId), tarefaId, data, minutos, descricao },
      });
    },
    onSuccess: () => {
      toast.success("Horas apontadas");
      setDuracao("");
      setDescricao("");
      aoLancar();
    },
    onError: (e: Error) => toast.error("Não foi possível apontar", { description: e.message }),
  });

  const decorrido = crono ? Math.floor((agora - crono.inicio) / 1000) : 0;
  const relogio = `${String(Math.floor(decorrido / 3600)).padStart(2, "0")}:${String(
    Math.floor((decorrido % 3600) / 60),
  ).padStart(2, "0")}:${String(decorrido % 60).padStart(2, "0")}`;

  return (
    <div className="panel space-y-3 p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem_7rem]">
        <div className="space-y-1.5">
          <Label>Tarefa</Label>
          <Select value={tarefaId} onValueChange={setTarefaId} disabled={!!crono}>
            <SelectTrigger>
              <SelectValue placeholder={tarefas.length ? "Escolha a tarefa" : "Nenhuma tarefa"} />
            </SelectTrigger>
            <SelectContent>
              {tarefas.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ap-data">Data</Label>
          <Input
            id="ap-data"
            type="date"
            value={data}
            max={hojeSp()}
            onChange={(e) => setData(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ap-dur">Horas</Label>
          <Input
            id="ap-dur"
            placeholder="1:30"
            value={duracao}
            onChange={(e) => setDuracao(e.target.value)}
          />
        </div>
      </div>
      <Input
        placeholder="O que foi feito (opcional)"
        maxLength={1000}
        value={descricao}
        onChange={(e) => setDescricao(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={!tarefaId || !duracao || lancar.isPending}
          onClick={() => lancar.mutate()}
        >
          {lancar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
          Apontar
        </Button>
        {crono ? (
          <Button
            variant="outline"
            className="gap-1.5 font-mono"
            onClick={() => {
              const min = Math.max(1, Math.round(decorrido / 60));
              setDuracao(fmtH(min).replace("h", ":").replace(/:$/, ":00"));
              setData(hojeSp());
              setCrono(null);
              gravarCronometro(null);
              toast.info("Cronômetro parado", { description: "Confira e clique em Apontar." });
            }}
          >
            <Pause className="size-4" /> {relogio}
          </Button>
        ) : (
          <Button
            variant="ghost"
            className="gap-1.5"
            disabled={!tarefaId}
            onClick={() => {
              const c = { projetoId: projetoDaTarefa(tarefaId), tarefaId, inicio: Date.now() };
              gravarCronometro(c);
              setCrono(c);
              setAgora(Date.now());
            }}
          >
            <Play className="size-4" /> Iniciar cronômetro
          </Button>
        )}
      </div>
    </div>
  );
}

/** Aba Horas do projeto: lançamento, curva S, planejado × realizado. */
export function HorasProjeto({
  projetoId,
  projetoNome,
  tarefas,
  responsaveis,
  recursos,
  usuarioId,
  admin,
}: {
  projetoId: string;
  projetoNome: string;
  tarefas: TarefaHoras[];
  responsaveis: Record<string, string[]>;
  recursos: { id: string; nome: string; custoHora: number | null; horasDia: number }[];
  usuarioId: string;
  admin: boolean;
}) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["apontamentos", projetoId],
    queryFn: () => apontamentosProjetoFn({ data: { projetoId } }),
  });
  const excluir = useMutation({
    mutationFn: (id: string) => excluirHorasFn({ data: { id } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["apontamentos", projetoId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const paiIds = new Set(tarefas.map((t) => t.paiId).filter(Boolean));
  const folhas = tarefas.filter((t) => !paiIds.has(t.id));
  const porRecurso = new Map(recursos.map((r) => [r.id, r]));
  const nomeTarefa = new Map(tarefas.map((t) => [t.id, t.nome]));

  const tarefasCurva: TarefaCurva[] = useMemo(
    () =>
      tarefas.map((t) => {
        const resp = (responsaveis[t.id] ?? []).map((id) => porRecurso.get(id)).filter(Boolean) as {
          custoHora: number | null;
          horasDia: number;
        }[];
        const custos = resp.map((r) => r.custoHora).filter((c): c is number => c !== null);
        const horasDia = resp[0]?.horasDia ?? 8;
        const horas = t.marco
          ? 0
          : t.duracao === null
            ? 0
            : t.duracaoUnidade === "dias"
              ? t.duracao * horasDia
              : t.duracao;
        return {
          id: t.id,
          folha: !paiIds.has(t.id),
          inicio: dataTexto(t.inicio),
          fim: dataTexto(t.fim),
          progresso: t.progresso,
          horas,
          custoHora: custos.length ? custos.reduce((a, b) => a + b, 0) / custos.length : null,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tarefas, responsaveis, recursos],
  );
  const lista = useMemo(() => q.data ?? [], [q.data]);
  const curva = useMemo(
    () =>
      calcularCurvaS(
        tarefasCurva,
        lista.map((a) => ({ data: a.data, minutos: a.minutos, custoHora: a.custoHora })),
        hojeSp(),
      ),
    [tarefasCurva, lista],
  );
  const apontadoPorTarefa = new Map<string, number>();
  for (const a of lista)
    apontadoPorTarefa.set(a.tarefaId, (apontadoPorTarefa.get(a.tarefaId) ?? 0) + a.minutos);
  const semanaHoje = (() => {
    const d = new Date(`${hojeSp()}T12:00:00Z`);
    const dow = d.getUTCDay();
    return new Date(d.getTime() + (dow === 0 ? -6 : 1 - dow) * 86_400_000)
      .toISOString()
      .slice(0, 10);
  })();
  const chave = curva.usaCusto ? "Custo" : "Horas";

  const baixarCsv = () => {
    const linhas = [
      ["Data", "Pessoa", "Tarefa", "Horas", "Custo/hora", "Custo", "Descrição"],
      ...lista.map((a) => [
        a.data,
        a.usuarioNome,
        nomeTarefa.get(a.tarefaId) ?? "",
        (a.minutos / 60).toFixed(2).replace(".", ","),
        a.custoHora === null ? "" : a.custoHora.toFixed(2).replace(".", ","),
        a.custoHora === null ? "" : ((a.minutos / 60) * a.custoHora).toFixed(2).replace(".", ","),
        a.descricao ?? "",
      ]),
    ];
    const csv = linhas
      .map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const el = document.createElement("a");
    el.href = url;
    el.download = `horas-${projetoNome.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    el.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <LancarHoras
        tarefas={folhas.filter((t) => !t.marco).map((t) => ({ id: t.id, rotulo: t.nome }))}
        projetoDaTarefa={() => projetoId}
        aoLancar={() => void qc.invalidateQueries({ queryKey: ["apontamentos", projetoId] })}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Horas planejadas", `${curva.totalPlanejadoHoras.toLocaleString("pt-BR")}h`],
          ["Horas apontadas", `${curva.realizadoHoras.toLocaleString("pt-BR")}h`],
          [
            "Custo planejado × realizado",
            curva.usaCusto
              ? `${moeda(curva.totalPlanejadoCusto)} × ${moeda(curva.realizadoCusto)}`
              : "Cadastre o custo/hora em Recursos",
          ],
          [
            "SPI · CPI",
            `${curva.spi?.toLocaleString("pt-BR") ?? "—"} · ${curva.cpi?.toLocaleString("pt-BR") ?? "—"}`,
          ],
        ].map(([r, v]) => (
          <div key={r} className="panel p-4">
            <p className="text-xs text-muted-foreground">{r}</p>
            <p className="mt-1 text-lg font-semibold">{v}</p>
          </div>
        ))}
      </div>

      <div className="panel p-4">
        <p className="text-sm font-semibold">
          Curva S ({chave.toLowerCase()} acumulado por semana)
        </p>
        <p className="text-xs text-muted-foreground">
          Planejado: esforço das tarefas distribuído nos dias úteis. Realizado: horas apontadas. SPI
          = agregado ÷ planejado até hoje; CPI = agregado ÷ realizado (acima de 1 é bom).
        </p>
        {curva.pontos.length ? (
          <div className="mt-3 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={curva.pontos} margin={{ left: 0, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="semana"
                  stroke="var(--muted-foreground)"
                  fontSize={11}
                  tickFormatter={(v: string) => v.slice(8, 10) + "/" + v.slice(5, 7)}
                />
                <YAxis stroke="var(--muted-foreground)" fontSize={11} width={60} />
                <Tooltip
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    color: "var(--foreground)",
                  }}
                  formatter={(v: number) =>
                    curva.usaCusto ? moeda(v) : `${v.toLocaleString("pt-BR")}h`
                  }
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine
                  x={semanaHoje}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="4 4"
                />
                <Line
                  type="monotone"
                  dataKey={curva.usaCusto ? "planejadoCusto" : "planejadoHoras"}
                  name="Planejado"
                  stroke="var(--info)"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey={curva.usaCusto ? "realizadoCusto" : "realizadoHoras"}
                  name="Realizado"
                  stroke="var(--success)"
                  strokeWidth={2}
                  dot={false}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">
            Informe o esforço das tarefas para ver a curva.
          </p>
        )}
      </div>

      <div className="panel overflow-hidden">
        <p className="border-b border-border px-4 py-2 text-sm font-semibold">
          Planejado × apontado por tarefa
        </p>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="px-4 py-2 font-medium">Tarefa</th>
              <th className="px-4 py-2 text-right font-medium">Planejado</th>
              <th className="px-4 py-2 text-right font-medium">Apontado</th>
              <th className="px-4 py-2 text-right font-medium">Concluído</th>
            </tr>
          </thead>
          <tbody>
            {tarefasCurva
              .filter((t) => t.folha && (t.horas > 0 || apontadoPorTarefa.has(t.id)))
              .map((t) => {
                const ap = (apontadoPorTarefa.get(t.id) ?? 0) / 60;
                const estourou = t.horas > 0 && ap > t.horas;
                return (
                  <tr key={t.id} className="border-b border-border/60">
                    <td className="px-4 py-2">{nomeTarefa.get(t.id)}</td>
                    <td className="px-4 py-2 text-right font-mono">
                      {t.horas.toLocaleString("pt-BR")}h
                    </td>
                    <td
                      className={
                        "px-4 py-2 text-right font-mono" + (estourou ? " text-warning" : "")
                      }
                    >
                      {ap.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}h
                    </td>
                    <td className="px-4 py-2 text-right font-mono">{Math.round(t.progresso)}%</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>

      <div className="panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-4 py-2">
          <p className="text-sm font-semibold">Lançamentos ({lista.length})</p>
          {lista.length ? (
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={baixarCsv}>
              <Download className="size-3.5" /> CSV
            </Button>
          ) : null}
        </div>
        {q.isPending ? (
          <Loader2 className="m-4 size-4 animate-spin text-muted-foreground" />
        ) : lista.length === 0 ? (
          <p className="px-4 py-3 text-xs text-muted-foreground">Nenhuma hora apontada ainda.</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {lista.slice(0, 100).map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-4 py-2">
                <span className="w-20 shrink-0 font-mono text-xs text-muted-foreground">
                  {a.data.split("-").reverse().join("/")}
                </span>
                <span className="w-14 shrink-0 font-mono">{fmtH(a.minutos)}</span>
                <span className="min-w-0 flex-1 truncate">
                  {nomeTarefa.get(a.tarefaId) ?? "—"}
                  <span className="block truncate text-xs text-muted-foreground">
                    {a.usuarioNome}
                    {a.descricao ? ` · ${a.descricao}` : ""}
                  </span>
                </span>
                {a.usuarioId === usuarioId || admin ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label="Excluir lançamento"
                    onClick={() => excluir.mutate(a.id)}
                  >
                    <Trash2 className="size-3.5 text-muted-foreground" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
