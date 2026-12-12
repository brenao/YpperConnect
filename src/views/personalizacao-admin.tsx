import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CORES_PADRAO, COR_VALIDA, corDoTexto, type CoresCards } from "@/models/cores-cards";
import { coresCardsFn, definirCoresCardsFn } from "@/services/cores-cards.functions";

/** Administração › Personalização: cores dos cards do quadro do projeto. */

const CAMPOS: { chave: keyof CoresCards; rotulo: string; exemplo: string }[] = [
  { chave: "padrao", rotulo: "Card padrão", exemplo: "Levantar requisitos" },
  { chave: "atraso", rotulo: "Card em atraso", exemplo: "Migrar a base" },
  { chave: "concluido", rotulo: "Card concluído", exemplo: "Kickoff com a área" },
];

export function PainelPersonalizacao() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["cores-cards"], queryFn: () => coresCardsFn() });
  const [cores, setCores] = useState<CoresCards>(CORES_PADRAO);
  useEffect(() => {
    if (q.data)
      setCores({ padrao: q.data.padrao, atraso: q.data.atraso, concluido: q.data.concluido });
  }, [q.data]);

  const salvar = useMutation({
    mutationFn: (c: CoresCards | null) => definirCoresCardsFn({ data: { cores: c } }),
    onSuccess: (_r, c) => {
      toast.success(c ? "Cores salvas" : "Cores padrão restauradas");
      void qc.invalidateQueries({ queryKey: ["cores-cards"] });
    },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  if (q.isPending) return <Loader2 className="size-4 animate-spin text-muted-foreground" />;
  const validas = CAMPOS.every((c) => COR_VALIDA.test(cores[c.chave]));
  const alterado =
    !!q.data && CAMPOS.some((c) => cores[c.chave].toLowerCase() !== q.data[c.chave].toLowerCase());

  return (
    <section className="panel space-y-5 p-5">
      <div>
        <h2 className="text-sm font-semibold">Cores dos cards do quadro</h2>
        <p className="text-xs text-muted-foreground">
          Valem para os cards de tarefa no quadro (kanban) de todos os projetos da empresa, nos
          temas claro e escuro. A cor do texto se ajusta sozinha para continuar legível.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {CAMPOS.map((c) => (
          <div key={c.chave} className="space-y-2">
            <Label htmlFor={`cor-${c.chave}`}>{c.rotulo}</Label>
            <div className="flex items-center gap-2">
              <input
                id={`cor-${c.chave}`}
                type="color"
                value={COR_VALIDA.test(cores[c.chave]) ? cores[c.chave] : "#000000"}
                onChange={(e) => setCores((x) => ({ ...x, [c.chave]: e.target.value }))}
                className="h-9 w-12 cursor-pointer rounded border border-border bg-transparent"
              />
              <Input
                value={cores[c.chave]}
                maxLength={7}
                aria-label={`${c.rotulo} em hexadecimal`}
                className="h-9 font-mono text-xs"
                onChange={(e) => setCores((x) => ({ ...x, [c.chave]: e.target.value.trim() }))}
              />
            </div>
            {/* Prévia: o mesmo post-it do quadro. */}
            <div
              className="rounded-sm p-3 text-left shadow-sm [clip-path:polygon(0_0,100%_0,100%_calc(100%-14px),calc(100%-14px)_100%,0_100%)]"
              style={{
                backgroundColor: COR_VALIDA.test(cores[c.chave]) ? cores[c.chave] : "#cccccc",
                color: corDoTexto(cores[c.chave]),
              }}
            >
              <p
                className={
                  c.chave === "concluido"
                    ? "text-sm font-medium line-through opacity-70"
                    : "text-sm font-medium"
                }
              >
                {c.exemplo}
              </p>
              <p className="mt-1.5 flex items-center gap-1 font-mono text-[11px] opacity-75">
                {c.chave === "atraso" ? <TriangleAlert className="size-3" /> : null}
                02/03 — 06/03
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!validas || !alterado || salvar.isPending}
          onClick={() => salvar.mutate(cores)}
        >
          {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
          Salvar cores
        </Button>
        <Button
          variant="outline"
          className="gap-1.5"
          disabled={salvar.isPending || !q.data?.personalizadas}
          onClick={() => {
            setCores(CORES_PADRAO);
            salvar.mutate(null);
          }}
        >
          <RotateCcw className="size-4" /> Restaurar padrão
        </Button>
      </div>
    </section>
  );
}
