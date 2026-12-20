import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { gerarWbsFn, type WbsGerada } from "@/services/ai-projetos.functions";
import { criarTarefaFn } from "@/services/projetos.functions";
import { sessaoFn } from "@/services/sessao.functions";

/**
 * Gera um rascunho de cronograma com IA. A pessoa revisa, desmarca o que
 * não quer e só então as tarefas são criadas (fases como agrupadoras).
 */
export function GeradorWbs({
  projetoId,
  projetoNome,
  objetivo,
  inicio,
}: {
  projetoId: string;
  projetoNome: string;
  objetivo: string | null;
  inicio: Date | string;
}) {
  const qc = useQueryClient();
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const [aberto, setAberto] = useState(false);
  const [descricao, setDescricao] = useState(objetivo ?? "");
  const [wbs, setWbs] = useState<WbsGerada | null>(null);
  const [fora, setFora] = useState<Set<string>>(new Set());

  const gerar = useMutation({
    mutationFn: () => gerarWbsFn({ data: { nome: projetoNome, descricao } }),
    onSuccess: (r) => {
      setWbs(r);
      setFora(new Set());
    },
    onError: (e: Error) => toast.error("Não foi possível gerar", { description: e.message }),
  });

  const total = wbs
    ? wbs.fases.reduce(
        (n, f, i) => n + f.tarefas.filter((_, j) => !fora.has(`${i}-${j}`)).length,
        0,
      )
    : 0;

  const criar = useMutation({
    mutationFn: async () => {
      if (!wbs) return;
      const hoje = new Date();
      const base = new Date(inicio) > hoje ? new Date(inicio) : hoje;
      for (const [i, f] of wbs.fases.entries()) {
        const tarefas = f.tarefas.filter((_, j) => !fora.has(`${i}-${j}`));
        if (tarefas.length === 0) continue;
        const fase = await criarTarefaFn({ data: { projetoId, nome: f.nome, inicio: base } });
        for (const t of tarefas) {
          await criarTarefaFn({
            data: {
              projetoId,
              paiId: fase.id,
              nome: t.nome,
              inicio: base,
              marco: t.marco,
              ...(t.marco ? {} : { duracao: t.horas, duracaoUnidade: "horas" as const }),
            },
          });
        }
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["projeto", projetoId] });
      toast.success(`${total} tarefa(s) criada(s)`, {
        description: "Defina responsáveis e predecessoras para o cronograma se acertar.",
      });
      setAberto(false);
      setWbs(null);
    },
    onError: (e: Error) =>
      toast.error("Parte das tarefas não foi criada", { description: e.message }),
  });

  if (sessao.data?.plano?.ia !== true) return null;

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" className="gap-2">
          <Sparkles className="size-4 text-primary" /> Gerar com IA
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Gerar cronograma com IA</DialogTitle>
          <DialogDescription>
            Descreva o projeto e as entregas. A IA sugere fases, tarefas, esforço e marcos; você
            revisa antes de criar.
          </DialogDescription>
        </DialogHeader>

        <Textarea
          rows={5}
          maxLength={4000}
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          placeholder="Ex.: implantar o novo ERP na unidade de São Paulo: levantamento, parametrização, migração de dados, treinamento e entrada em produção."
        />
        <Button
          variant="outline"
          className="gap-2 self-start"
          disabled={gerar.isPending || descricao.trim().length < 20}
          onClick={() => gerar.mutate()}
        >
          {gerar.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Sparkles className="size-4" />
          )}
          {wbs ? "Gerar de novo" : "Gerar rascunho"}
        </Button>

        {wbs ? (
          <div className="space-y-3">
            {wbs.fases.map((f, i) => (
              <div key={i} className="rounded-lg border border-border p-3">
                <p className="text-sm font-medium">{f.nome}</p>
                <ul className="mt-2 space-y-1">
                  {f.tarefas.map((t, j) => {
                    const chave = `${i}-${j}`;
                    return (
                      <li key={chave}>
                        <label className="flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={!fora.has(chave)}
                            onCheckedChange={(v) =>
                              setFora((s) => {
                                const n = new Set(s);
                                if (v === true) n.delete(chave);
                                else n.add(chave);
                                return n;
                              })
                            }
                          />
                          <span className="min-w-0 flex-1">{t.nome}</span>
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">
                            {t.marco ? "marco" : `${t.horas}h`}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="ghost" onClick={() => setAberto(false)} disabled={criar.isPending}>
            Cancelar
          </Button>
          <Button disabled={!wbs || total === 0 || criar.isPending} onClick={() => criar.mutate()}>
            {criar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Criar {total} tarefa(s)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
