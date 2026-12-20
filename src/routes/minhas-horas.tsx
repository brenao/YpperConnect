import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AppShell } from "@/views/app-shell";
import { LancarHoras } from "@/views/horas-projeto";
import { excluirHorasFn, minhasHorasFn, minhasTarefasFn } from "@/services/apontamentos.functions";

/**
 * Minhas horas: a semana da pessoa, dia a dia, com lançamento rápido e
 * cronômetro nas tarefas em que ela é responsável.
 */
export const Route = createFileRoute("/minhas-horas")({
  head: () => ({ meta: [{ title: "Minhas horas · BeagleOne" }] }),
  component: MinhasHoras,
});

const DIA = 86_400_000;
const texto = (d: Date) => d.toISOString().slice(0, 10);
const NOMES = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const fmtH = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
};

function segundaDe(d: Date): Date {
  const dow = d.getUTCDay();
  return new Date(d.getTime() + (dow === 0 ? -6 : 1 - dow) * DIA);
}

function MinhasHoras() {
  const qc = useQueryClient();
  const hoje = new Date(
    `${new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}T12:00:00Z`,
  );
  const [inicio, setInicio] = useState(() => segundaDe(hoje));
  const fim = new Date(inicio.getTime() + 6 * DIA);
  const de = texto(inicio);
  const ate = texto(fim);

  const horas = useQuery({
    queryKey: ["minhas-horas", de],
    queryFn: () => minhasHorasFn({ data: { de, ate } }),
  });
  const tarefas = useQuery({ queryKey: ["minhas-tarefas"], queryFn: () => minhasTarefasFn() });
  const excluir = useMutation({
    mutationFn: (id: string) => excluirHorasFn({ data: { id } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["minhas-horas"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const projetoDe = useMemo(
    () => new Map((tarefas.data ?? []).map((t) => [t.id, t.projetoId])),
    [tarefas.data],
  );
  const dias = Array.from({ length: 7 }, (_, i) => texto(new Date(inicio.getTime() + i * DIA)));
  const lista = horas.data ?? [];
  const totalDia = (d: string) =>
    lista.filter((a) => a.data === d).reduce((s, a) => s + a.minutos, 0);
  const totalSemana = lista.reduce((s, a) => s + a.minutos, 0);

  return (
    <AppShell
      trilha="Projetos"
      title="Minhas horas"
      subtitle="Aponte o tempo nas suas tarefas. O custo e a curva S do projeto saem daqui."
    >
      <div className="space-y-4">
        <LancarHoras
          tarefas={(tarefas.data ?? []).map((t) => ({
            id: t.id,
            rotulo: `${t.projetoNome} › ${t.nome}`,
          }))}
          projetoDaTarefa={(id) => projetoDe.get(id) ?? ""}
          aoLancar={() => void qc.invalidateQueries({ queryKey: ["minhas-horas"] })}
        />
        {tarefas.data && tarefas.data.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Você não é responsável por nenhuma tarefa em projetos em andamento. Peça ao gerente do
            projeto para incluir você como responsável.
          </p>
        ) : null}

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Semana anterior"
              onClick={() => setInicio(new Date(inicio.getTime() - 7 * DIA))}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="text-sm font-medium">
              {de.split("-").reverse().slice(0, 2).join("/")} a {ate.split("-").reverse().join("/")}
            </span>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Próxima semana"
              onClick={() => setInicio(new Date(inicio.getTime() + 7 * DIA))}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
          <span className="text-sm">
            Total da semana: <strong>{fmtH(totalSemana)}</strong>
          </span>
        </div>

        <div className="grid grid-cols-7 gap-2">
          {dias.map((d, i) => (
            <div
              key={d}
              className={
                "rounded-lg border p-2 text-center " +
                (d === texto(hoje) ? "border-primary/50 bg-primary/5" : "border-border")
              }
            >
              <p className="text-xs text-muted-foreground">
                {NOMES[i]} {d.slice(8, 10)}
              </p>
              <p className="font-mono text-sm">{totalDia(d) ? fmtH(totalDia(d)) : "—"}</p>
            </div>
          ))}
        </div>

        <div className="panel overflow-hidden">
          {horas.isPending ? (
            <Loader2 className="m-4 size-4 animate-spin text-muted-foreground" />
          ) : lista.length === 0 ? (
            <p className="px-4 py-3 text-xs text-muted-foreground">Nenhuma hora nesta semana.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {lista.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-4 py-2">
                  <span className="w-20 shrink-0 font-mono text-xs text-muted-foreground">
                    {a.data.split("-").reverse().join("/")}
                  </span>
                  <span className="w-14 shrink-0 font-mono">{fmtH(a.minutos)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {a.projetoNome} › {a.tarefaNome}
                    {a.descricao ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {a.descricao}
                      </span>
                    ) : null}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label="Excluir lançamento"
                    onClick={() => excluir.mutate(a.id)}
                  >
                    <Trash2 className="size-3.5 text-muted-foreground" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </AppShell>
  );
}
