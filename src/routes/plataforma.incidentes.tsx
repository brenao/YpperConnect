import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/views/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  COMPONENTES_STATUS,
  COMPONENTE_LABEL,
  SEVERIDADES,
  SITUACAO_LABEL,
  type ComponenteStatus,
  type IncidenteStatus,
  type Severidade,
} from "@/models/status";
import { listarIncidentesFn, salvarIncidenteFn } from "@/services/status.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/plataforma/incidentes")({
  head: () => ({ meta: [{ title: "Incidentes da plataforma · BeagleOne" }] }),
  component: Incidentes,
});

function fmt(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function Incidentes() {
  const q = useQuery({ queryKey: ["status-incidentes"], queryFn: () => listarIncidentesFn() });
  const [editando, setEditando] = useState<IncidenteStatus | null>(null);
  const [criando, setCriando] = useState(false);

  return (
    <AppShell
      trilha="Plataforma"
      title="Incidentes"
      subtitle="O que aparece na página pública de status"
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="gap-1.5" asChild>
            <a href="/status" target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" /> Ver página
            </a>
          </Button>
          <Button size="sm" className="gap-1.5" onClick={() => setCriando(true)}>
            <Plus className="size-4" /> Novo incidente
          </Button>
        </div>
      }
    >
      {q.isPending ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : q.isError ? (
        <p className="text-sm text-destructive">{q.error.message}</p>
      ) : (q.data ?? []).length === 0 ? (
        <p className="panel p-5 text-sm text-muted-foreground">
          Nenhum incidente publicado. A página de status mostra a verificação automática dos
          componentes; publique aqui manutenções programadas e problemas que os clientes precisam
          saber.
        </p>
      ) : (
        <div className="panel divide-y divide-border">
          {q.data!.map((i) => (
            <button
              key={i.id}
              type="button"
              onClick={() => setEditando(i)}
              className="flex w-full items-start gap-3 px-4 py-3 text-left text-sm hover:bg-muted/40"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium">{i.titulo}</p>
                <p className="text-[11px] text-muted-foreground">
                  {fmt(i.inicio)}
                  {i.fim ? ` até ${fmt(i.fim)}` : " · em andamento"} ·{" "}
                  {i.componentes.map((c) => COMPONENTE_LABEL[c].split(" (")[0]).join(", ") ||
                    "todos"}
                </p>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px]",
                  i.fim ? "text-muted-foreground" : "border-warning/40 text-warning",
                )}
              >
                {i.fim ? "Resolvido" : SITUACAO_LABEL[i.severidade]}
              </Badge>
            </button>
          ))}
        </div>
      )}

      <DialogoIncidente
        aberto={criando || editando !== null}
        incidente={editando}
        onFechar={() => {
          setCriando(false);
          setEditando(null);
        }}
      />
    </AppShell>
  );
}

function DialogoIncidente({
  aberto,
  incidente,
  onFechar,
}: {
  aberto: boolean;
  incidente: IncidenteStatus | null;
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [severidade, setSeveridade] = useState<Severidade>("degradado");
  const [componentes, setComponentes] = useState<ComponenteStatus[]>([]);

  const salvar = useMutation({
    mutationFn: (resolver: boolean) =>
      salvarIncidenteFn({
        data: {
          id: incidente?.id ?? null,
          titulo,
          descricao: descricao || null,
          severidade,
          componentes,
          resolver,
        },
      }),
    onSuccess: (_r, resolver) => {
      toast.success(resolver ? "Incidente resolvido" : "Incidente publicado");
      void qc.invalidateQueries({ queryKey: ["status-incidentes"] });
      onFechar();
    },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  return (
    <Dialog
      open={aberto}
      onOpenChange={(o) => {
        if (o) return;
        onFechar();
      }}
    >
      <DialogContent
        onOpenAutoFocus={() => {
          setTitulo(incidente?.titulo ?? "");
          setDescricao(incidente?.descricao ?? "");
          setSeveridade(incidente?.severidade ?? "degradado");
          setComponentes(incidente?.componentes ?? []);
        }}
      >
        <DialogHeader>
          <DialogTitle>{incidente ? "Atualizar incidente" : "Novo incidente"}</DialogTitle>
          <DialogDescription>
            Aparece na hora em app.beagleone.com.br/status. Escreva para o cliente: o que está
            acontecendo e o que fazer enquanto isso.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="inc-titulo">Título</Label>
            <Input
              id="inc-titulo"
              value={titulo}
              maxLength={200}
              onChange={(e) => setTitulo(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>Situação</Label>
            <Select value={severidade} onValueChange={(v) => setSeveridade(v as Severidade)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SEVERIDADES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {SITUACAO_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Componentes afetados (nenhum = todos)</Label>
            {COMPONENTES_STATUS.map((c) => (
              <label key={c} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={componentes.includes(c)}
                  onCheckedChange={(v) =>
                    setComponentes((x) => (v === true ? [...x, c] : x.filter((y) => y !== c)))
                  }
                />
                {COMPONENTE_LABEL[c]}
              </label>
            ))}
          </div>
          <div className="space-y-1">
            <Label htmlFor="inc-desc">Atualização para os clientes</Label>
            <Textarea
              id="inc-desc"
              rows={4}
              maxLength={5000}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          {incidente && !incidente.fim ? (
            <Button
              variant="outline"
              className="mr-auto"
              disabled={salvar.isPending || titulo.trim().length < 3}
              onClick={() => salvar.mutate(true)}
            >
              Marcar como resolvido
            </Button>
          ) : null}
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            disabled={salvar.isPending || titulo.trim().length < 3}
            onClick={() => salvar.mutate(false)}
          >
            {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {incidente ? "Salvar" : "Publicar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
