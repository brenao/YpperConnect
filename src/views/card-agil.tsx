import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Coffee, Eye, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";
import type { EstadoPoker, QuadroTarefa, Tarefa, ValorPoker } from "@/repositories/projetos.repo";
import {
  PONTOS_CARD,
  atualizarCardFn,
  criarCardFn,
  definirPontosFn,
  estadoPokerFn,
  novaRodadaPokerFn,
  revelarPokerFn,
  votarPokerFn,
} from "@/services/projetos.functions";

const SEM = "__nenhum__";
const BARALHO: ValorPoker[] = ["0", "1", "2", "3", "5", "8", "13", "21", "40", "100", "?", "cafe"];
const COLUNAS: { key: QuadroTarefa; label: string }[] = [
  { key: "backlog", label: "Backlog" },
  { key: "todo", label: "A fazer" },
  { key: "doing", label: "Em andamento" },
  { key: "done", label: "Concluído" },
];

/**
 * Card do projeto ágil: criar e editar (nome, descrição, coluna,
 * responsável e pontos) e, no card já criado, o planning poker.
 */
export function CardAgil({
  projetoId,
  card,
  quadroInicial = "backlog",
  responsaveisAtuais,
  recursos,
  gerencia,
  onFechar,
}: {
  projetoId: string;
  card: Tarefa | null;
  quadroInicial?: QuadroTarefa | undefined;
  responsaveisAtuais: string[];
  recursos: { id: string; nome: string }[];
  /** Gerente, patrocinador ou admin: edita o card e conduz o poker. */
  gerencia: boolean;
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const [nome, setNome] = useState(card?.nome ?? "");
  const [descricao, setDescricao] = useState(card?.descricao ?? "");
  const [quadro, setQuadro] = useState<QuadroTarefa>(card?.quadro ?? quadroInicial);
  const [pontos, setPontos] = useState<string>(card?.pontos == null ? SEM : String(card.pontos));
  const [responsavel, setResponsavel] = useState<string>(responsaveisAtuais[0] ?? SEM);
  // Esforço gravado em dias (cards que vieram do cronograma) aparece em horas, 8 por dia.
  const [horas, setHoras] = useState<string>(() => {
    if (!card?.duracao) return "";
    const h = card.duracaoUnidade === "dias" ? card.duracao * 8 : card.duracao;
    return String(Math.round(h * 10) / 10).replace(".", ",");
  });

  const invalidar = () => {
    void qc.invalidateQueries({ queryKey: ["projeto", projetoId] });
    void qc.invalidateQueries({ queryKey: ["projetos"] });
  };

  const salvar = useMutation({
    mutationFn: async (): Promise<void> => {
      const base = {
        nome: nome.trim(),
        descricao: descricao.trim() || null,
        quadro,
        pontos: pontos === SEM ? null : Number(pontos),
        horas: horas.trim() ? Number(horas.replace(",", ".")) || null : null,
        responsaveis: responsavel === SEM ? [] : [responsavel],
      };
      if (card) await atualizarCardFn({ data: { id: card.id, ...base } });
      else await criarCardFn({ data: { projetoId, ...base } });
    },
    onSuccess: () => {
      toast.success(card ? "Card atualizado" : "Card criado");
      invalidar();
      onFechar();
    },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  return (
    <Dialog open onOpenChange={(o) => (!o ? onFechar() : undefined)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{card ? "Card" : "Novo card"}</DialogTitle>
          <DialogDescription>
            {card
              ? "Detalhes do card e o tamanho estimado pelo time."
              : "O que precisa ser feito. O tamanho pode ser definido depois, no planning poker."}
          </DialogDescription>
        </DialogHeader>

        <form
          id="form-card"
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate();
          }}
        >
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="card-nome">Título *</Label>
            <Input
              id="card-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Login com conta Microsoft"
              disabled={!gerencia}
              required
              minLength={3}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="card-desc">Descrição</Label>
            <Textarea
              id="card-desc"
              rows={4}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Como usuário, quero... para... Critérios de aceite:"
              disabled={!gerencia}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="card-coluna">Coluna</Label>
            <Select
              value={quadro}
              onValueChange={(v) => setQuadro(v as QuadroTarefa)}
              disabled={!gerencia}
            >
              <SelectTrigger id="card-coluna">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COLUNAS.map((c) => (
                  <SelectItem key={c.key} value={c.key}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="card-resp">Responsável</Label>
            <Select value={responsavel} onValueChange={setResponsavel} disabled={!gerencia}>
              <SelectTrigger id="card-resp">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM}>Ninguém ainda</SelectItem>
                {recursos.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="card-horas">Estimativa de horas (opcional)</Label>
            <Input
              id="card-horas"
              inputMode="decimal"
              value={horas}
              onChange={(e) => setHoras(e.target.value.replace(/[^\d,.]/g, ""))}
              placeholder="Ex.: 6 ou 2,5"
              disabled={!gerencia}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="card-pontos">Tamanho (pontos)</Label>
            <Select value={pontos} onValueChange={setPontos} disabled={!gerencia}>
              <SelectTrigger id="card-pontos">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM}>Sem estimativa</SelectItem>
                {PONTOS_CARD.map((p) => (
                  <SelectItem key={p} value={String(p)}>
                    {p} {p === 1 ? "ponto" : "pontos"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </form>

        {card ? (
          <PlanningPoker
            projetoId={projetoId}
            tarefaId={card.id}
            gerencia={gerencia}
            onPontos={(p) => setPontos(String(p))}
          />
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onFechar}>
            {gerencia ? "Cancelar" : "Fechar"}
          </Button>
          {gerencia ? (
            <Button type="submit" form="form-card" disabled={salvar.isPending}>
              {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Salvar
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function rotuloCarta(v: ValorPoker) {
  return v === "cafe" ? <Coffee className="size-4" aria-label="Pausa para o café" /> : v;
}

/**
 * Mesa do planning poker do card.
 *
 * Cada um escolhe uma carta sem ver a dos outros. Quem conduz (gerente)
 * revela; a mesa mostra a média e a carta mais votada, e ele aplica o
 * tamanho ou abre nova rodada para quem divergiu explicar e votar de novo.
 * A tela se atualiza a cada 3 segundos enquanto está aberta, para todos
 * verem os votos chegando.
 */
function PlanningPoker({
  projetoId,
  tarefaId,
  gerencia,
  onPontos,
}: {
  projetoId: string;
  tarefaId: string;
  gerencia: boolean;
  onPontos: (p: number) => void;
}) {
  const qc = useQueryClient();
  const estado = useQuery({
    queryKey: ["poker", tarefaId],
    queryFn: () => estadoPokerFn({ data: { id: tarefaId } }),
    refetchInterval: 3000,
  });
  const e: EstadoPoker | undefined = estado.data;
  const meu = e?.votos.find((v) => v.eu)?.valor ?? null;
  const [escolhido, setEscolhido] = useState<ValorPoker | null>(null);
  useEffect(() => setEscolhido(meu), [meu, e?.rodada]);

  const recarregar = () => void qc.invalidateQueries({ queryKey: ["poker", tarefaId] });
  const erro = (x: Error) => toast.error(x.message);

  const votar = useMutation({
    mutationFn: (valor: ValorPoker) => votarPokerFn({ data: { id: tarefaId, valor } }),
    onMutate: (v) => setEscolhido(v),
    onSuccess: recarregar,
    onError: erro,
  });
  const revelar = useMutation({
    mutationFn: () => revelarPokerFn({ data: { id: tarefaId } }),
    onSuccess: recarregar,
    onError: erro,
  });
  const novaRodada = useMutation({
    mutationFn: () => novaRodadaPokerFn({ data: { id: tarefaId } }),
    onSuccess: recarregar,
    onError: erro,
  });
  const aplicar = useMutation({
    mutationFn: (p: number) => definirPontosFn({ data: { id: tarefaId, pontos: p } }),
    onSuccess: (_r, p) => {
      toast.success(`Tamanho definido: ${p} ${p === 1 ? "ponto" : "pontos"}`);
      onPontos(p);
      recarregar();
      void qc.invalidateQueries({ queryKey: ["projeto", projetoId] });
    },
    onError: erro,
  });

  /** Média e moda dos votos numéricos, e a carta da escala mais próxima da média. */
  const resultado = useMemo(() => {
    if (!e?.revelado) return null;
    const nums = e.votos.map((v) => Number(v.valor)).filter((n) => Number.isFinite(n));
    if (nums.length === 0) return { media: null, moda: null, sugestao: null, consenso: false };
    const media = nums.reduce((a, b) => a + b, 0) / nums.length;
    const cont = new Map<number, number>();
    for (const n of nums) cont.set(n, (cont.get(n) ?? 0) + 1);
    const moda = [...cont.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
    const sugestao = [...PONTOS_CARD].reduce((m, p) =>
      Math.abs(p - media) < Math.abs(m - media) ? p : m,
    );
    return { media, moda, sugestao, consenso: cont.size === 1 };
  }, [e]);

  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Planning poker</h3>
          <p className="text-xs text-muted-foreground">
            Rodada {e?.rodada ?? 1} ·{" "}
            {e?.revelado
              ? "votos revelados"
              : "escolha uma carta. Ninguém vê os votos até a revelação."}
          </p>
        </div>
        {gerencia && e ? (
          <div className="flex gap-2">
            {!e.revelado ? (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={e.votos.length === 0 || revelar.isPending}
                onClick={() => revelar.mutate()}
              >
                <Eye className="size-4" /> Revelar
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              className="gap-1.5"
              disabled={novaRodada.isPending}
              onClick={() => novaRodada.mutate()}
            >
              <RotateCcw className="size-4" /> Nova rodada
            </Button>
          </div>
        ) : null}
      </div>

      {!e ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando a mesa...
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Cartas">
            {BARALHO.map((v) => (
              <button
                key={v}
                type="button"
                disabled={e.revelado || votar.isPending}
                onClick={() => votar.mutate(v)}
                aria-pressed={escolhido === v}
                className={cn(
                  "grid h-14 w-11 place-items-center rounded-lg border-2 font-mono text-sm font-semibold transition-all",
                  escolhido === v
                    ? "-translate-y-1 border-primary bg-primary text-primary-foreground shadow-md"
                    : "border-border bg-background hover:-translate-y-0.5 hover:border-primary/60",
                  e.revelado && "cursor-not-allowed opacity-60",
                )}
              >
                {rotuloCarta(v)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {e.votos.length === 0 ? (
              <p className="text-xs text-muted-foreground">Ninguém votou ainda nesta rodada.</p>
            ) : (
              e.votos.map((v) => (
                <span
                  key={v.usuarioId}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-xs"
                >
                  {v.nome}
                  {v.eu ? " (você)" : ""}
                  {e.revelado && v.valor ? (
                    <strong className="font-mono">{v.valor === "cafe" ? "☕" : v.valor}</strong>
                  ) : (
                    <Check className="size-3.5 text-success" aria-label="votou" />
                  )}
                </span>
              ))
            )}
          </div>

          {resultado ? (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
              {resultado.media === null ? (
                <span className="text-muted-foreground">
                  Nenhum voto numérico. Converse sobre o card e abra uma nova rodada.
                </span>
              ) : (
                <>
                  <span>
                    Média <strong className="font-mono">{resultado.media.toFixed(1)}</strong>
                  </span>
                  <span>
                    Mais votado <strong className="font-mono">{resultado.moda}</strong>
                  </span>
                  {!resultado.consenso ? (
                    <span className="text-xs text-muted-foreground">
                      Votos diferentes: quem deu o maior e o menor explica, e o time vota de novo.
                    </span>
                  ) : (
                    <span className="text-xs text-success">Consenso!</span>
                  )}
                  {gerencia && resultado.sugestao !== null ? (
                    <Button
                      size="sm"
                      className="ml-auto"
                      disabled={aplicar.isPending}
                      onClick={() =>
                        aplicar.mutate(
                          resultado.consenso && resultado.moda !== null
                            ? resultado.moda
                            : resultado.sugestao!,
                        )
                      }
                    >
                      Usar{" "}
                      {resultado.consenso && resultado.moda !== null
                        ? resultado.moda
                        : resultado.sugestao}{" "}
                      pontos
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
          {e.pontos !== null ? (
            <p className="text-xs text-muted-foreground">
              Tamanho atual do card: <strong>{e.pontos}</strong>{" "}
              {e.pontos === 1 ? "ponto" : "pontos"}.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
