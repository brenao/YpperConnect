import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, GitPullRequestArrow, Loader2, Plus, Search } from "lucide-react";
import { AppShell } from "@/views/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  RISCO_MUDANCA_LABEL,
  TIPO_MUDANCA_LABEL,
  conflitosDeJanela,
  fmtData,
  type Mudanca,
} from "@/models/mudancas";
import { listarMudancasFn } from "@/services/mudancas.functions";
import {
  listarEquipesFn,
  listarSistemasFn,
  listarUsuariosFn,
  usuarioAtualFn,
} from "@/services/cadastros.functions";
import { DialogoMudanca } from "@/views/mudanca-form";
import { DetalheMudancaSheet, SeloStatusMudanca } from "@/views/mudanca-detalhe";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/mudancas")({
  head: () => ({
    meta: [
      { title: "Mudanças · BeagleOne" },
      {
        name: "description",
        content:
          "Gestão de mudanças ITIL: pedido, avaliação de risco, aprovação pelo comitê, janela de execução e revisão pós-implantação.",
      },
    ],
  }),
  // ?id=... abre a mudança direto (links dos e-mails de aprovação).
  validateSearch: (s: Record<string, unknown>): { id?: string } => {
    const id = s["id"];
    return typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id) ? { id } : {};
  },
  component: Mudancas,
});

const FILTROS = [
  { value: "abertas", label: "Em andamento" },
  { value: "meu_voto", label: "Aguardando meu voto" },
  { value: "agenda", label: "Agenda" },
  { value: "encerradas", label: "Encerradas" },
  { value: "todas", label: "Todas" },
] as const;
type Filtro = (typeof FILTROS)[number]["value"];

const ENCERRADAS = new Set(["concluida", "falhou", "cancelada"]);
const GRID = "lg:grid-cols-[6.5rem_1fr_7rem_5rem_10rem_7.5rem]";

function Mudancas() {
  const busca = Route.useSearch();
  const navigate = Route.useNavigate();

  const usuario = useQuery({ queryKey: ["usuario-atual"], queryFn: () => usuarioAtualFn() });
  const q = useQuery({ queryKey: ["mudancas"], queryFn: () => listarMudancasFn() });
  const usuarios = useQuery({ queryKey: ["usuarios"], queryFn: () => listarUsuariosFn() });
  const sistemas = useQuery({ queryKey: ["sistemas"], queryFn: () => listarSistemasFn() });
  const equipes = useQuery({ queryKey: ["equipes"], queryFn: () => listarEquipesFn() });

  const meuId = usuario.data?.id ?? null;
  const isTi = usuario.data ? usuario.data.admin || usuario.data.equipeId !== null : false;

  const [filtro, setFiltro] = useState<Filtro>("abertas");
  const [texto, setTexto] = useState("");
  const [selecionada, setSelecionada] = useState<string | null>(busca.id ?? null);
  const [editando, setEditando] = useState<Mudanca | null>(null);
  const [criando, setCriando] = useState(false);

  const todas = useMemo(() => q.data ?? [], [q.data]);
  const nomes = useMemo(
    () => new Map((usuarios.data ?? []).map((u) => [u.id, u.nome])),
    [usuarios.data],
  );
  const nomeSistema = useMemo(
    () => new Map((sistemas.data ?? []).map((s) => [s.id, s.nome])),
    [sistemas.data],
  );
  const nomeEquipe = useMemo(
    () => new Map((equipes.data ?? []).map((e) => [e.id, e.nome])),
    [equipes.data],
  );

  const aguardandoMeuVoto = (m: Mudanca) =>
    m.status === "em_aprovacao" &&
    m.aprovadores.some((a) => a.usuarioId === meuId && a.decisao === "pendente");

  const lista = useMemo(() => {
    const termo = texto.trim().toLowerCase();
    let l = todas.filter((m) => {
      if (filtro === "abertas") return !ENCERRADAS.has(m.status);
      if (filtro === "encerradas") return ENCERRADAS.has(m.status);
      if (filtro === "meu_voto") return aguardandoMeuVoto(m);
      if (filtro === "agenda")
        return (
          (m.status === "aprovada" || m.status === "em_aprovacao" || m.status === "em_execucao") &&
          m.inicioPrevisto !== null
        );
      return true;
    });
    if (termo)
      l = l.filter(
        (m) =>
          m.codigo.toLowerCase().includes(termo) ||
          m.titulo.toLowerCase().includes(termo) ||
          m.sistemaIds.some((x) => (nomeSistema.get(x) ?? "").toLowerCase().includes(termo)),
      );
    if (filtro === "agenda")
      l = [...l].sort((a, b) => Date.parse(a.inicioPrevisto!) - Date.parse(b.inicioPrevisto!));
    return l;
    // aguardandoMeuVoto depende só de meuId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todas, filtro, texto, nomeSistema, meuId]);

  // Indicadores: taxa de sucesso dos últimos 90 dias (prática ITIL).
  const kpis = useMemo(() => {
    const desde = Date.now() - 90 * 86400000;
    const recentes = todas.filter(
      (m) =>
        (m.status === "concluida" || m.status === "falhou") &&
        m.fimReal &&
        Date.parse(m.fimReal) >= desde,
    );
    const sucesso = recentes.filter((m) => m.status === "concluida").length;
    return {
      emAprovacao: todas.filter((m) => m.status === "em_aprovacao").length,
      agendadas: todas.filter((m) => m.status === "aprovada").length,
      emExecucao: todas.filter((m) => m.status === "em_execucao").length,
      taxa: recentes.length ? Math.round((sucesso / recentes.length) * 100) : null,
      base: recentes.length,
    };
  }, [todas]);

  const meusVotos = todas.filter(aguardandoMeuVoto).length;
  const atual = todas.find((m) => m.id === selecionada) ?? null;

  function fechar() {
    setSelecionada(null);
    if (busca.id) void navigate({ search: {}, replace: true });
  }

  return (
    <AppShell
      title="Mudanças"
      subtitle="Pedido, risco, aprovação pelo comitê, janela de execução e revisão pós-implantação"
      actions={
        isTi ? (
          <Button size="sm" className="gap-2" onClick={() => setCriando(true)}>
            <Plus className="size-4" /> Nova mudança
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <Kpi rotulo="Em aprovação" valor={String(kpis.emAprovacao)} />
          <Kpi rotulo="Aprovadas, aguardando a janela" valor={String(kpis.agendadas)} />
          <Kpi rotulo="Em execução" valor={String(kpis.emExecucao)} />
          <Kpi
            rotulo="Sucesso nos últimos 90 dias"
            valor={kpis.taxa === null ? "—" : `${kpis.taxa}%`}
            detalhe={kpis.base ? `${kpis.base} concluída(s)` : "Sem mudanças concluídas"}
          />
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
              {f.value === "meu_voto" && meusVotos > 0 ? (
                <span className="ml-1.5 rounded-full bg-warning/20 px-1.5 text-warning">
                  {meusVotos}
                </span>
              ) : null}
            </button>
          ))}
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Buscar por código, título ou sistema"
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
            <GitPullRequestArrow className="size-6" />
            {todas.length === 0 ? (
              <>
                <p className="font-medium text-foreground">Nenhuma mudança registrada.</p>
                <p className="max-w-md">
                  Registre aqui toda alteração em sistemas e infraestrutura: o que muda, o risco, o
                  plano de retorno, quem aprova e quando será feita.
                </p>
              </>
            ) : (
              <p>Nenhuma mudança neste filtro.</p>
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
              <span>Mudança</span>
              <span>Tipo</span>
              <span>Risco</span>
              <span>Janela</span>
              <span>Status</span>
            </div>
            {lista.map((m) => {
              const conflitos = conflitosDeJanela(m, todas);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelecionada(m.id)}
                  className={cn(
                    "grid w-full gap-1 border-b border-border/60 px-4 py-3 text-left text-sm hover:bg-muted/40 lg:items-center lg:gap-3",
                    GRID,
                  )}
                >
                  <span className="font-mono text-xs text-muted-foreground">{m.codigo}</span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{m.titulo}</span>
                      {conflitos.length && !ENCERRADAS.has(m.status) ? (
                        <AlertTriangle
                          className="size-3.5 shrink-0 text-warning"
                          aria-label="Janela em conflito"
                        />
                      ) : null}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {m.sistemaIds.length
                        ? m.sistemaIds.map((x) => nomeSistema.get(x) ?? "—").join(", ")
                        : "Sem sistema"}
                      {m.responsavelId ? ` · ${nomes.get(m.responsavelId) ?? ""}` : ""}
                    </span>
                  </span>
                  <span className="text-xs">{TIPO_MUDANCA_LABEL[m.tipo]}</span>
                  <span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px]",
                        m.risco === "alto"
                          ? "border-destructive/40 text-destructive"
                          : m.risco === "medio"
                            ? "border-warning/40 text-warning"
                            : "border-success/40 text-success",
                      )}
                    >
                      {RISCO_MUDANCA_LABEL[m.risco]}
                    </Badge>
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {fmtData(m.inicioPrevisto)}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <SeloStatusMudanca status={m.status} />
                    {aguardandoMeuVoto(m) ? (
                      <span className="text-[10px] font-medium text-warning">seu voto</span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <DetalheMudancaSheet
        mudanca={atual}
        conflitos={atual && !ENCERRADAS.has(atual.status) ? conflitosDeJanela(atual, todas) : []}
        nomes={nomes}
        sistemasNomes={(atual?.sistemaIds ?? []).map((x) => nomeSistema.get(x) ?? "—")}
        equipeNome={atual?.equipeId ? (nomeEquipe.get(atual.equipeId) ?? null) : null}
        meuId={meuId}
        isTi={isTi}
        onFechar={fechar}
        onEditar={() => setEditando(atual)}
      />

      <DialogoMudanca
        aberto={criando || editando !== null}
        mudanca={editando ?? undefined}
        onAbertoChange={(v) => {
          if (v) return;
          setCriando(false);
          setEditando(null);
        }}
        onSalva={(id) => setSelecionada(id)}
      />
    </AppShell>
  );
}

function Kpi({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="panel px-4 py-3">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className="mt-1 font-mono text-2xl font-semibold">{valor}</p>
      {detalhe ? <p className="text-[11px] text-muted-foreground">{detalhe}</p> : null}
    </div>
  );
}
