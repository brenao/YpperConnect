import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessagesSquare, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ConfirmarExclusao } from "@/views/confirmar-exclusao";
import {
  EVENTOS_TEAMS,
  EVENTOS_TEAMS_PADRAO,
  EVENTO_TEAMS_LABEL,
  PRIORIDADES_TEAMS,
  linkTeamsValido,
  type CanalTeams,
  type EventoTeams,
  type PrioridadeTeams,
} from "@/models/teams";
import { PRIORITY_LABEL } from "@/models/itsm-types";
import { listarEquipesFn } from "@/services/cadastros.functions";
import {
  listarCanaisTeamsFn,
  criarCanalTeamsFn,
  atualizarCanalTeamsFn,
  excluirCanalTeamsFn,
  testarCanalTeamsFn,
} from "@/services/teams.functions";
import { cn } from "@/lib/utils";
import { CLASSE_LINHA_EDITAVEL, linhaEditavel } from "@/lib/linha-editavel";

/**
 * Avisos de chamados em canais do Microsoft Teams.
 *
 * Canal geral: recebe de todos os chamados. Canal de equipe: só dos
 * chamados daquela equipe. Os dois podem existir juntos.
 */

const CHAVE = ["canais-teams"];
/** Valor do select para "canal geral": Radix não aceita value="". */
const GERAL = "__geral__";

function fmt(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function PainelTeams() {
  const q = useQuery({ queryKey: CHAVE, queryFn: () => listarCanaisTeamsFn() });
  const [excluindo, setExcluindo] = useState<CanalTeams | null>(null);
  const qc = useQueryClient();

  const excluir = useMutation({
    mutationFn: (id: string) => excluirCanalTeamsFn({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CHAVE });
      setExcluindo(null);
      toast.success("Canal removido");
    },
    onError: (e: Error) => toast.error("Não foi possível remover", { description: e.message }),
  });

  const lista = q.data ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <MessagesSquare className="size-4" /> Avisos no Microsoft Teams
          </h2>
          <p className="text-xs text-muted-foreground">
            Cada evento de chamado vira um cartão no canal, com o link para abrir no BeagleOne.
          </p>
        </div>
        <DialogoCanal
          canais={lista}
          trigger={
            <Button size="sm" className="gap-2">
              <Plus className="size-4" /> Conectar canal
            </Button>
          }
        />
      </div>

      {q.isPending ? (
        <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando...
        </p>
      ) : q.isError ? (
        <div className="panel p-4 text-sm text-destructive">{q.error.message}</div>
      ) : lista.length === 0 ? (
        <div className="panel p-5 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">Nenhum canal conectado.</p>
          <ComoConectar />
        </div>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 font-medium">Canal</th>
                <th className="px-4 py-2 font-medium">Recebe</th>
                <th className="px-4 py-2 font-medium">Último envio</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {lista.map((k) => (
                <LinhaCanal key={k.id} canal={k} canais={lista} onExcluir={() => setExcluindo(k)} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmarExclusao
        aberto={excluindo !== null}
        onAbertoChange={(v) => (v ? null : setExcluindo(null))}
        nome={excluindo?.nome ?? ""}
        explicacao={
          <>
            O BeagleOne para de publicar neste canal. O fluxo continua no Teams; apague-o lá se não
            for mais usar.
          </>
        }
        excluindo={excluir.isPending}
        onConfirmar={() => excluindo && excluir.mutate(excluindo.id)}
      />
    </div>
  );
}

function ComoConectar() {
  return (
    <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs">
      <li>No Teams, abra o canal, clique em “⋯” e escolha “Workflows”.</li>
      <li>
        Escolha o modelo “Enviar alertas de webhook para um canal” (em inglês, “Send webhook alerts
        to a channel”) e conclua.
      </li>
      <li>Copie o link que o Teams mostra no final.</li>
      <li>Aqui, clique em “Conectar canal”, cole o link e escolha os eventos.</li>
    </ol>
  );
}

function LinhaCanal({
  canal: k,
  canais,
  onExcluir,
}: {
  canal: CanalTeams;
  canais: CanalTeams[];
  onExcluir: () => void;
}) {
  const qc = useQueryClient();
  const testar = useMutation({
    mutationFn: () => testarCanalTeamsFn({ data: { id: k.id } }),
    onSuccess: () => toast.success("Cartão de teste enviado. Confira o canal no Teams."),
    onError: (e: Error) => toast.error("O teste falhou", { description: e.message }),
    onSettled: () => qc.invalidateQueries({ queryKey: CHAVE }),
  });

  return (
    <tr
      {...linhaEditavel()}
      className={cn(
        "border-b border-border/60 align-top",
        CLASSE_LINHA_EDITAVEL,
        k.ativo ? "" : "opacity-60",
      )}
    >
      <td className="px-4 py-2">
        <span className="block font-medium">{k.nome}</span>
        <span className="block text-[11px] text-muted-foreground">
          {k.equipeId ? `Equipe ${k.equipeNome ?? "—"}` : "Geral: todos os chamados"}
        </span>
        <span className="block font-mono text-[10px] text-muted-foreground">{k.linkMascarado}</span>
      </td>
      <td className="px-4 py-2">
        <span className="flex flex-wrap gap-1">
          {k.eventos.map((e) => (
            <Badge key={e} variant="outline" className="text-[10px]">
              {EVENTO_TEAMS_LABEL[e]}
            </Badge>
          ))}
        </span>
        <span className="mt-1 block text-[11px] text-muted-foreground">
          {k.prioridades ? `Só ${k.prioridades.join(", ")}` : "Todas as prioridades"}
          {k.ativo ? "" : " · desligado"}
        </span>
      </td>
      <td className="px-4 py-2">
        <span className="block font-mono text-xs text-muted-foreground">
          {fmt(k.ultimoEnvioEm)}
        </span>
        {k.ultimoErro ? (
          <span className="mt-1 block max-w-xs text-[11px] text-destructive">{k.ultimoErro}</span>
        ) : null}
      </td>
      <td className="px-4 py-2">
        <span className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            title="Enviar cartão de teste"
            disabled={testar.isPending}
            onClick={() => testar.mutate()}
          >
            {testar.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Send className="size-3.5" />
            )}
          </Button>
          <DialogoCanal
            canal={k}
            canais={canais}
            trigger={
              <Button variant="ghost" size="icon" className="size-7" title="Editar" data-editar>
                <Pencil className="size-3.5" />
              </Button>
            }
          />
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            title="Remover"
            onClick={onExcluir}
          >
            <Trash2 className="size-3.5 text-muted-foreground" />
          </Button>
        </span>
      </td>
    </tr>
  );
}

function DialogoCanal({
  canal,
  canais,
  trigger,
}: {
  canal?: CanalTeams;
  canais: CanalTeams[];
  trigger: ReactNode;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [nome, setNome] = useState("");
  const [equipe, setEquipe] = useState<string>(GERAL);
  const [link, setLink] = useState("");
  const [eventos, setEventos] = useState<EventoTeams[]>(EVENTOS_TEAMS_PADRAO);
  const [todasPrioridades, setTodasPrioridades] = useState(true);
  const [prioridades, setPrioridades] = useState<PrioridadeTeams[]>(["P1", "P2"]);
  const [ativo, setAtivo] = useState(true);
  const [tentou, setTentou] = useState(false);

  const equipes = useQuery({
    queryKey: ["equipes"],
    queryFn: () => listarEquipesFn(),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    setTentou(false);
    setNome(canal?.nome ?? "");
    setEquipe(canal?.equipeId ?? GERAL);
    setLink("");
    setEventos(canal?.eventos ?? EVENTOS_TEAMS_PADRAO);
    setTodasPrioridades(canal ? canal.prioridades === null : true);
    setPrioridades(canal?.prioridades ?? ["P1", "P2"]);
    setAtivo(canal?.ativo ?? true);
  }, [open, canal]);

  // Equipes que já têm canal (fora este) não aparecem de novo.
  const ocupadas = new Set(
    canais.filter((k) => k.id !== canal?.id).map((k) => k.equipeId ?? GERAL),
  );

  const salvar = useMutation({
    mutationFn: async () => {
      const dados = {
        nome: nome.trim(),
        equipeId: equipe === GERAL ? null : equipe,
        webhookUrl: link.trim() || undefined,
        eventos,
        prioridades: todasPrioridades ? null : prioridades,
        ativo,
      };
      if (canal) await atualizarCanalTeamsFn({ data: { id: canal.id, ...dados } });
      else await criarCanalTeamsFn({ data: dados });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CHAVE });
      toast.success(canal ? "Canal atualizado" : "Canal conectado", {
        description: canal ? undefined : "Use o botão de envio para mandar um cartão de teste.",
      });
      setOpen(false);
    },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  const erros = {
    nome: nome.trim().length < 2 ? "Informe um nome para o canal." : null,
    link:
      !canal && !link.trim()
        ? "Cole o link do fluxo do Teams."
        : link.trim() && !linkTeamsValido(link.trim())
          ? "Esse não parece um link do Workflows do Teams."
          : null,
    eventos: eventos.length === 0 ? "Escolha pelo menos um evento." : null,
    prioridades:
      !todasPrioridades && prioridades.length === 0 ? "Escolha pelo menos uma prioridade." : null,
    equipe: ocupadas.has(equipe)
      ? equipe === GERAL
        ? "A empresa já tem um canal geral."
        : "Esta equipe já tem um canal."
      : null,
  };
  const temErro = Object.values(erros).some((e) => e !== null);

  function enviar() {
    setTentou(true);
    if (temErro) return;
    salvar.mutate();
  }

  function alternar<T>(lista: T[], v: T, marcado: boolean): T[] {
    return marcado ? [...lista, v] : lista.filter((x) => x !== v);
  }

  const Erro = ({ msg }: { msg: string | null }) =>
    tentou && msg ? <p className="text-xs text-destructive">{msg}</p> : null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{canal ? "Editar canal do Teams" : "Conectar canal do Teams"}</DialogTitle>
          <DialogDescription>
            O link vem do app Workflows do Teams. Ele dá acesso ao canal: fica guardado só no
            servidor e não aparece de novo na tela.
          </DialogDescription>
        </DialogHeader>

        {!canal ? (
          <div className="rounded-md border border-border bg-muted/40 p-3 text-muted-foreground">
            <ComoConectar />
          </div>
        ) : null}

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="teams-nome">
              Nome <span className="text-destructive">*</span>
            </Label>
            <Input
              id="teams-nome"
              maxLength={80}
              placeholder="Ex.: TI · Service Desk"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
            <Erro msg={erros.nome} />
          </div>

          <div className="space-y-1.5">
            <Label>Chamados de</Label>
            <Select value={equipe} onValueChange={setEquipe}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={GERAL}>Todas as equipes (canal geral)</SelectItem>
                {(equipes.data ?? [])
                  .filter((e) => e.ativo || e.id === canal?.equipeId)
                  .map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      Equipe {e.nome}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <Erro msg={erros.equipe} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="teams-link">
              Link do fluxo {canal ? null : <span className="text-destructive">*</span>}
            </Label>
            <Input
              id="teams-link"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={
                canal ? `Atual: ${canal.linkMascarado} (deixe vazio para manter)` : "https://..."
              }
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
            <Erro msg={erros.link} />
          </div>

          <div className="space-y-2">
            <Label>Eventos</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {EVENTOS_TEAMS.map((e) => (
                <label key={e} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={eventos.includes(e)}
                    onCheckedChange={(v) => setEventos((l) => alternar(l, e, v === true))}
                  />
                  {EVENTO_TEAMS_LABEL[e]}
                </label>
              ))}
            </div>
            <Erro msg={erros.eventos} />
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <Switch
                id="teams-todas"
                checked={todasPrioridades}
                onCheckedChange={setTodasPrioridades}
              />
              <Label htmlFor="teams-todas" className="text-sm">
                Todas as prioridades
              </Label>
            </div>
            {todasPrioridades ? null : (
              <div className="grid gap-2 sm:grid-cols-2">
                {PRIORIDADES_TEAMS.map((p) => (
                  <label key={p} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={prioridades.includes(p)}
                      onCheckedChange={(v) => setPrioridades((l) => alternar(l, p, v === true))}
                    />
                    {PRIORITY_LABEL[p]}
                  </label>
                ))}
              </div>
            )}
            <Erro msg={erros.prioridades} />
          </div>

          <div className="flex items-center gap-3">
            <Switch id="teams-ativo" checked={ativo} onCheckedChange={setAtivo} />
            <Label htmlFor="teams-ativo" className="text-sm">
              Ligado
            </Label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={salvar.isPending}>
            Cancelar
          </Button>
          <Button onClick={enviar} disabled={salvar.isPending}>
            {salvar.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
