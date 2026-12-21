import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  CheckCircle2,
  Link2,
  Link2Off,
  Loader2,
  Search,
  SearchCode,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/views/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { PriorityBadge, StatusBadge } from "@/views/badges";
import { SeletorBusca } from "@/views/seletor-busca";
import { NewTicketDialog } from "@/views/new-ticket-dialog";
import {
  FASES_PROBLEMA,
  FASE_PROBLEMA_DESCRICAO,
  FASE_PROBLEMA_LABEL,
  idadeEmDias,
  incidenteAberto,
  type FaseProblema,
  type Problema,
} from "@/models/problemas";
import {
  listarProblemasFn,
  registrarErroConhecidoFn,
  resolverProblemaFn,
  salvarAnaliseProblemaFn,
} from "@/services/problemas.functions";
import { atualizarChamadoFn, listarChamadosFn } from "@/services/chamados.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/problemas")({
  head: () => ({
    meta: [
      { title: "Problemas · BeagleOne" },
      {
        name: "description",
        content:
          "Gestão de problemas ITIL: causa raiz, erro conhecido com solução de contorno e solução definitiva dos incidentes recorrentes.",
      },
    ],
  }),
  // ?id=... abre o problema direto (link do incidente e dos e-mails).
  validateSearch: (s: Record<string, unknown>): { id?: string } => {
    const id = s["id"];
    return typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id) ? { id } : {};
  },
  component: Problemas,
});

const FILTROS = [
  { value: "abertos", label: "Em aberto" },
  { value: "investigacao", label: "Em investigação" },
  { value: "erro_conhecido", label: "Erros conhecidos" },
  { value: "resolvido", label: "Resolvidos" },
  { value: "todos", label: "Todos" },
] as const;
type Filtro = (typeof FILTROS)[number]["value"];

const GRID = "lg:grid-cols-[6.5rem_1fr_9rem_7rem_6rem_4.5rem]";

const COR_FASE: Record<FaseProblema, string> = {
  investigacao: "border-warning/40 bg-warning/10 text-warning",
  erro_conhecido: "border-primary/40 bg-primary/10 text-primary",
  resolvido: "border-success/40 bg-success/10 text-success",
};

function SeloFase({ fase }: { fase: FaseProblema }) {
  return (
    <Badge variant="outline" className={cn("text-[10px]", COR_FASE[fase])}>
      {FASE_PROBLEMA_LABEL[fase]}
    </Badge>
  );
}

function Problemas() {
  const busca = Route.useSearch();
  const navigate = Route.useNavigate();

  const q = useQuery({ queryKey: ["problemas"], queryFn: () => listarProblemasFn() });
  const [filtro, setFiltro] = useState<Filtro>("abertos");
  const [texto, setTexto] = useState("");
  const [selecionado, setSelecionado] = useState<string | null>(busca.id ?? null);

  useEffect(() => {
    if (busca.id) setSelecionado(busca.id);
  }, [busca.id]);

  const todos = useMemo(() => q.data?.problemas ?? [], [q.data]);
  const podeTratar = q.data?.podeTratar ?? false;

  const lista = useMemo(() => {
    const termo = texto.trim().toLowerCase();
    let l = todos.filter((p) => {
      if (filtro === "abertos") return p.fase !== "resolvido";
      if (filtro === "todos") return true;
      return p.fase === filtro;
    });
    if (termo)
      l = l.filter(
        (p) =>
          p.codigo.toLowerCase().includes(termo) ||
          p.titulo.toLowerCase().includes(termo) ||
          (p.sistemaNome ?? "").toLowerCase().includes(termo) ||
          (p.causaRaiz ?? "").toLowerCase().includes(termo),
      );
    return l;
  }, [todos, filtro, texto]);

  const kpis = useMemo(() => {
    const desde = Date.now() - 90 * 86400000;
    return {
      investigacao: todos.filter((p) => p.fase === "investigacao").length,
      erroConhecido: todos.filter((p) => p.fase === "erro_conhecido").length,
      incidentesAbertos: todos
        .filter((p) => p.fase !== "resolvido")
        .reduce((n, p) => n + p.incidentes.filter(incidenteAberto).length, 0),
      resolvidos90: todos.filter(
        (p) => p.fase === "resolvido" && p.resolvidoEm && Date.parse(p.resolvidoEm) >= desde,
      ).length,
    };
  }, [todos]);

  const atual = todos.find((p) => p.id === selecionado) ?? null;

  function fechar() {
    setSelecionado(null);
    if (busca.id) void navigate({ search: {}, replace: true });
  }

  return (
    <AppShell
      title="Problemas"
      subtitle="Causa raiz dos incidentes recorrentes, erros conhecidos e solução definitiva"
      actions={
        podeTratar ? <NewTicketDialog tipoInicial="problema" rotulo="Novo problema" /> : undefined
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <Kpi rotulo="Em investigação" valor={kpis.investigacao} />
          <Kpi
            rotulo="Erros conhecidos"
            valor={kpis.erroConhecido}
            detalhe="Com solução de contorno"
          />
          <Kpi
            rotulo="Incidentes ligados em aberto"
            valor={kpis.incidentesAbertos}
            detalhe="Aguardam a solução do problema"
          />
          <Kpi rotulo="Resolvidos em 90 dias" valor={kpis.resolvidos90} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {FILTROS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFiltro(f.value)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                filtro === f.value
                  ? "border-primary/40 bg-primary/15 text-primary"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label}
            </button>
          ))}
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Buscar por código, título, sistema ou causa"
              className="h-9 pl-8"
            />
          </div>
        </div>

        {q.isPending ? (
          <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando...
          </p>
        ) : q.isError ? (
          <div className="panel p-5 text-sm text-destructive">{q.error.message}</div>
        ) : lista.length === 0 ? (
          <div className="panel flex flex-col items-center gap-2 px-5 py-10 text-center text-sm text-muted-foreground">
            <SearchCode className="size-6" />
            {todos.length === 0 ? (
              <>
                <p className="font-medium text-foreground">Nenhum problema registrado.</p>
                <p className="max-w-md">
                  Quando um mesmo sistema acumula incidentes, a fila de chamados sugere abrir um
                  problema. Aqui a TI registra a causa raiz, publica a solução de contorno e resolve
                  os incidentes ligados de uma vez.
                </p>
              </>
            ) : (
              <p>Nenhum problema neste filtro.</p>
            )}
          </div>
        ) : (
          <div className="panel overflow-hidden">
            <div
              className={cn(
                "hidden gap-3 border-b border-border px-4 py-2 text-xs uppercase tracking-wide text-muted-foreground lg:grid",
                GRID,
              )}
            >
              <span>Código</span>
              <span>Problema</span>
              <span>Fase</span>
              <span>Incidentes</span>
              <span>Prioridade</span>
              <span>Idade</span>
            </div>
            {lista.map((p) => {
              const abertos = p.incidentes.filter(incidenteAberto).length;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelecionado(p.id)}
                  className={cn(
                    "grid w-full gap-1 border-b border-border/60 px-4 py-3 text-left text-sm hover:bg-muted/40 lg:items-center lg:gap-3",
                    GRID,
                  )}
                >
                  <span className="font-mono text-xs text-muted-foreground">{p.codigo}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{p.titulo}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {p.sistemaNome ?? p.servicoNome ?? "Sem sistema"}
                      {p.responsavelNome ? ` · ${p.responsavelNome}` : ""}
                    </span>
                  </span>
                  <span>
                    <SeloFase fase={p.fase} />
                  </span>
                  <span className="text-xs">
                    {p.incidentes.length}
                    {abertos ? (
                      <span className="text-muted-foreground"> · {abertos} em aberto</span>
                    ) : null}
                  </span>
                  <span>
                    <PriorityBadge value={p.prioridade} />
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {idadeEmDias(p.criadoEm)}d
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <DetalheProblema problema={atual} podeTratar={podeTratar} onFechar={fechar} />
    </AppShell>
  );
}

function Kpi({ rotulo, valor, detalhe }: { rotulo: string; valor: number; detalhe?: string }) {
  return (
    <div className="panel px-4 py-3">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className="mt-1 font-mono text-2xl font-semibold">{valor}</p>
      {detalhe ? <p className="text-[11px] text-muted-foreground">{detalhe}</p> : null}
    </div>
  );
}

// ------------------------------------------------------------------ detalhe

function DetalheProblema({
  problema,
  podeTratar,
  onFechar,
}: {
  problema: Problema | null;
  podeTratar: boolean;
  onFechar: () => void;
}) {
  return (
    <Sheet open={!!problema} onOpenChange={(o) => (o ? undefined : onFechar())}>
      <SheetContent className="w-full overflow-y-auto sm:w-[85vw] sm:max-w-none lg:w-[60vw] 2xl:w-[50vw]">
        {problema ? (
          // key: trocar de problema zera o formulário.
          <ConteudoProblema key={problema.id} p={problema} podeTratar={podeTratar} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function ConteudoProblema({ p, podeTratar }: { p: Problema; podeTratar: boolean }) {
  const qc = useQueryClient();
  const resolvido = p.fase === "resolvido";
  const editavel = podeTratar && !resolvido;

  const [causa, setCausa] = useState(p.causaRaiz ?? "");
  const [contorno, setContorno] = useState(p.solucaoContorno ?? "");
  const [definitiva, setDefinitiva] = useState(p.solucaoDefinitiva ?? "");
  const [publicar, setPublicar] = useState(true);
  const [resolverIncidentes, setResolverIncidentes] = useState(true);

  const alterado =
    causa.trim() !== (p.causaRaiz ?? "") ||
    contorno.trim() !== (p.solucaoContorno ?? "") ||
    definitiva.trim() !== (p.solucaoDefinitiva ?? "");

  const atualizar = () => {
    void qc.invalidateQueries({ queryKey: ["problemas"] });
    void qc.invalidateQueries({ queryKey: ["chamados"] });
  };
  const erro = (e: Error) => toast.error("Não foi possível concluir", { description: e.message });

  const analise = () => ({
    id: p.id,
    causaRaiz: causa,
    solucaoContorno: contorno,
    solucaoDefinitiva: definitiva,
  });

  const salvar = useMutation({
    mutationFn: () => salvarAnaliseProblemaFn({ data: analise() }),
    onSuccess: () => {
      toast.success("Análise salva");
      atualizar();
    },
    onError: erro,
  });

  // Ações de fase salvam antes o que está no formulário: ninguém precisa
  // lembrar de clicar em "Salvar" para o texto entrar no artigo.
  const erroConhecido = useMutation({
    mutationFn: async () => {
      if (alterado) await salvarAnaliseProblemaFn({ data: analise() });
      return registrarErroConhecidoFn({ data: { id: p.id, publicar } });
    },
    onSuccess: (r) => {
      toast.success("Erro conhecido registrado", {
        description: r.artigoId
          ? "A solução de contorno está publicada na base de conhecimento."
          : "A solução de contorno aparece para quem atende os incidentes ligados.",
      });
      atualizar();
    },
    onError: erro,
  });

  const resolver = useMutation({
    mutationFn: async () => {
      if (alterado) await salvarAnaliseProblemaFn({ data: analise() });
      return resolverProblemaFn({ data: { id: p.id, resolverIncidentes } });
    },
    onSuccess: (r) => {
      toast.success("Problema resolvido", {
        description: r.incidentesResolvidos
          ? `${r.incidentesResolvidos} incidente(s) resolvido(s); os solicitantes foram avisados para confirmar.`
          : undefined,
      });
      atualizar();
    },
    onError: erro,
  });

  const ocupado = salvar.isPending || erroConhecido.isPending || resolver.isPending;
  const abertos = p.incidentes.filter(incidenteAberto);
  const faseIdx = FASES_PROBLEMA.indexOf(p.fase);

  return (
    <>
      <SheetHeader>
        <SheetTitle className="font-mono text-sm text-muted-foreground">{p.codigo}</SheetTitle>
        <SheetDescription className="text-base text-foreground">{p.titulo}</SheetDescription>
      </SheetHeader>

      <div className="space-y-5 px-4 pb-8">
        <div className="flex flex-wrap items-center gap-2">
          <SeloFase fase={p.fase} />
          <PriorityBadge value={p.prioridade} full />
          <StatusBadge value={p.status} />
          <Link
            to="/chamados"
            search={{ id: p.id }}
            className="ml-auto text-xs text-primary hover:underline"
          >
            Abrir como chamado
          </Link>
        </div>

        {/* Ciclo do problema */}
        <ol className="grid grid-cols-3 gap-2">
          {FASES_PROBLEMA.map((f, i) => (
            <li
              key={f}
              className={cn(
                "rounded-lg border p-2 text-xs",
                i < faseIdx || resolvido
                  ? "border-success/30 bg-success/5"
                  : i === faseIdx
                    ? "border-primary/40 bg-primary/5"
                    : "border-border text-muted-foreground",
              )}
            >
              <p className="font-medium">{FASE_PROBLEMA_LABEL[f]}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {FASE_PROBLEMA_DESCRICAO[f]}
              </p>
            </li>
          ))}
        </ol>

        <p className="whitespace-pre-line text-sm text-muted-foreground">{p.descricao}</p>

        <dl className="grid grid-cols-2 gap-3 text-sm">
          {[
            ["Sistema", p.sistemaNome ?? "—"],
            ["Serviço", p.servicoNome ?? "—"],
            ["Responsável", p.responsavelNome ?? "Não atribuído"],
            ["Equipe", p.equipeNome ?? "—"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-border bg-surface p-3">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="mt-0.5">{v}</dd>
            </div>
          ))}
        </dl>

        {/* Análise */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Análise de causa raiz</h3>
          <CampoTexto
            id="causa"
            rotulo="Causa raiz"
            ajuda="O que de fato provoca os incidentes (não o sintoma)."
            valor={causa}
            onChange={setCausa}
            editavel={editavel}
          />
          <CampoTexto
            id="contorno"
            rotulo="Solução de contorno"
            ajuda="Como restabelecer o serviço enquanto a solução definitiva não sai."
            valor={contorno}
            onChange={setContorno}
            editavel={editavel}
          />
          <CampoTexto
            id="definitiva"
            rotulo="Solução definitiva"
            ajuda="O que foi (ou será) feito para o problema não voltar."
            valor={definitiva}
            onChange={setDefinitiva}
            editavel={editavel}
          />
          {editavel ? (
            <Button
              size="sm"
              variant="outline"
              disabled={!alterado || ocupado}
              onClick={() => salvar.mutate()}
            >
              {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Salvar análise
            </Button>
          ) : null}

          {p.artigoId ? (
            <Link
              to="/conhecimento"
              className="flex items-center gap-1.5 text-xs text-primary hover:underline"
            >
              <BookOpen className="size-3.5" /> Publicado na base de conhecimento
            </Link>
          ) : null}
        </section>

        {/* Ações de fase */}
        {editavel ? (
          <section className="space-y-3">
            {p.fase === "investigacao" ? (
              <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                <p className="flex items-center gap-2 font-medium">
                  <ShieldAlert className="size-4 text-primary" /> Registrar erro conhecido
                </p>
                <p className="text-xs text-muted-foreground">
                  Com a causa e o contorno definidos, quem atende os incidentes passa a ver a
                  solução de contorno no próprio chamado.
                </p>
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox checked={publicar} onCheckedChange={(v) => setPublicar(v === true)} />
                  Publicar na base de conhecimento
                </label>
                <Button
                  size="sm"
                  disabled={ocupado || !causa.trim() || !contorno.trim()}
                  onClick={() => erroConhecido.mutate()}
                >
                  {erroConhecido.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                  Registrar erro conhecido
                </Button>
              </div>
            ) : null}

            <div className="space-y-2 rounded-lg border border-success/30 bg-success/5 p-3 text-sm">
              <p className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="size-4 text-success" /> Resolver o problema
              </p>
              <p className="text-xs text-muted-foreground">
                Exige a causa raiz e a solução definitiva. O artigo publicado ganha a solução
                definitiva.
              </p>
              {abertos.length ? (
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox
                    checked={resolverIncidentes}
                    onCheckedChange={(v) => setResolverIncidentes(v === true)}
                  />
                  Resolver também os {abertos.length} incidente(s) ligado(s) em aberto (cada
                  solicitante confirma a solução)
                </label>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                className="border-success/40"
                disabled={ocupado || !causa.trim() || !definitiva.trim()}
                onClick={() => resolver.mutate()}
              >
                {resolver.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                Resolver problema
              </Button>
            </div>
          </section>
        ) : null}

        <Incidentes p={p} editavel={editavel} />
      </div>
    </>
  );
}

function CampoTexto({
  id,
  rotulo,
  ajuda,
  valor,
  onChange,
  editavel,
}: {
  id: string;
  rotulo: string;
  ajuda: string;
  valor: string;
  onChange: (v: string) => void;
  editavel: boolean;
}) {
  if (!editavel) {
    return (
      <div className="rounded-lg border border-border bg-surface p-3 text-sm">
        <p className="text-xs text-muted-foreground">{rotulo}</p>
        <p className="mt-1 whitespace-pre-line">{valor || "—"}</p>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{rotulo}</Label>
      <Textarea
        id={id}
        rows={3}
        maxLength={20000}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
      />
      <p className="text-[11px] text-muted-foreground">{ajuda}</p>
    </div>
  );
}

// ------------------------------------------------------------------ incidentes

function Incidentes({ p, editavel }: { p: Problema; editavel: boolean }) {
  const qc = useQueryClient();
  const [escolhido, setEscolhido] = useState("");

  // Só carrega a fila quando dá para vincular.
  const fila = useQuery({
    queryKey: ["chamados", "abertos-para-problema"],
    queryFn: () =>
      listarChamadosFn({ data: { status: ["novo", "triagem", "em_andamento", "aguardando"] } }),
    enabled: editavel,
  });

  const opcoes = useMemo(
    () =>
      (fila.data ?? [])
        .filter((c) => c.tipo === "incidente" && c.problemaVinculadoId !== p.id)
        .map((c) => ({
          value: c.id,
          label: `${c.codigo} · ${c.titulo}`,
          detalhe: c.sistemaNome ?? c.servicoNome ?? null,
        })),
    [fila.data, p.id],
  );

  const vincular = useMutation({
    mutationFn: (v: { id: string; problemaId: string | null }) =>
      atualizarChamadoFn({ data: { id: v.id, problemaVinculadoId: v.problemaId } }),
    onSuccess: (_r, v) => {
      toast.success(v.problemaId ? "Incidente vinculado" : "Vínculo removido");
      setEscolhido("");
      void qc.invalidateQueries({ queryKey: ["problemas"] });
      void qc.invalidateQueries({ queryKey: ["chamados"] });
    },
    onError: (e: Error) =>
      toast.error("Não foi possível alterar o vínculo", { description: e.message }),
  });

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">Incidentes ligados ({p.incidentes.length})</h3>

      {editavel ? (
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <SeletorBusca
              opcoes={opcoes}
              value={escolhido}
              onChange={setEscolhido}
              placeholder={fila.isPending ? "Carregando incidentes..." : "Vincular incidente"}
              vazio="Nenhum incidente em aberto."
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={!escolhido || vincular.isPending}
            onClick={() => vincular.mutate({ id: escolhido, problemaId: p.id })}
          >
            <Link2 className="size-4" /> Vincular
          </Button>
        </div>
      ) : null}

      {p.incidentes.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nenhum incidente ligado.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {p.incidentes.map((i) => (
            <li key={i.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <Link to="/chamados" search={{ id: i.id }} className="min-w-0 flex-1 hover:underline">
                <span className="font-mono text-xs text-muted-foreground">{i.codigo}</span>{" "}
                <span className="truncate">{i.titulo}</span>
                <span className="block text-[11px] text-muted-foreground">{i.solicitanteNome}</span>
              </Link>
              <StatusBadge value={i.status} />
              {editavel ? (
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-7"
                  aria-label={`Desvincular ${i.codigo}`}
                  disabled={vincular.isPending}
                  onClick={() => vincular.mutate({ id: i.id, problemaId: null })}
                >
                  <Link2Off className="size-3.5" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
