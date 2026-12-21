import { createFileRoute, Link } from "@tanstack/react-router";
import { AlocacoesLicenca, ImportarAtivos, RelacoesAtivo } from "@/views/ativos-cmdb";
import { useEffect, useMemo, useState, type ComponentProps, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, HardDrive, Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/views/app-shell";
import { Badge } from "@/components/ui/badge";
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { SeletorBusca } from "@/views/seletor-busca";
import {
  STATUS_ATIVO,
  STATUS_ATIVO_LABEL,
  TIPOS_ATIVO,
  TIPO_ATIVO_LABEL,
  USA_LICENCAS,
  USA_SERIE,
  USA_VENCIMENTO,
  fmtDataCurta,
  proximoPrazo,
  situacaoPrazo,
  type Ativo,
  type OpcoesAtivo,
  type StatusAtivo,
  type TipoAtivo,
} from "@/models/ativos";
import {
  detalheAtivoFn,
  excluirAtivoFn,
  listarAtivosFn,
  salvarAtivoFn,
  type AtivoFormulario,
} from "@/services/ativos.functions";
import { listarUsuariosFn } from "@/services/cadastros.functions";
import { STATUS_LABEL, type TicketStatus } from "@/models/itsm-types";
import { STATUS_MUDANCA_LABEL, type StatusMudanca } from "@/models/mudancas";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/ativos")({
  head: () => ({
    meta: [
      { title: "Ativos · BeagleOne" },
      {
        name: "description",
        content:
          "Inventário de TI (CMDB): hardware, software, licenças e contratos, com dono, local, vencimentos e ligação com chamados e mudanças.",
      },
    ],
  }),
  // ?id=... abre o ativo direto (link do e-mail de vencimento).
  validateSearch: (s: Record<string, unknown>): { id?: string } => {
    const id = s["id"];
    return typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id) ? { id } : {};
  },
  component: Ativos,
});

const FILTROS = [
  { value: "ativos", label: "Em uso e estoque" },
  { value: "vencendo", label: "Vencendo em 30 dias" },
  { value: "manutencao", label: "Em manutenção" },
  { value: "descartado", label: "Descartados" },
  { value: "todos", label: "Todos" },
] as const;
type Filtro = (typeof FILTROS)[number]["value"];

const GRID = "lg:grid-cols-[6.5rem_1fr_8rem_8rem_9rem_7.5rem]";

const COR_PRAZO = {
  vencido: "text-destructive",
  critico: "text-destructive",
  atencao: "text-warning",
  ok: "text-muted-foreground",
} as const;

function Ativos() {
  const busca = Route.useSearch();
  const navigate = Route.useNavigate();
  const q = useQuery({ queryKey: ["ativos", "lista"], queryFn: () => listarAtivosFn() });
  const usuarios = useQuery({ queryKey: ["usuarios"], queryFn: () => listarUsuariosFn() });

  const [filtro, setFiltro] = useState<Filtro>("ativos");
  const [tipo, setTipo] = useState<TipoAtivo | "todos">("todos");
  const [texto, setTexto] = useState("");
  const [selecionado, setSelecionado] = useState<string | null>(busca.id ?? null);
  const [editando, setEditando] = useState<Ativo | null>(null);
  const [criando, setCriando] = useState(false);

  useEffect(() => {
    if (busca.id) setSelecionado(busca.id);
  }, [busca.id]);

  const todos = useMemo(() => q.data?.ativos ?? [], [q.data]);
  const opcoes = q.data?.opcoes;
  const podeGerir = q.data?.podeGerir ?? false;

  const nomes = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of usuarios.data ?? []) m.set(u.id, u.nome);
    for (const lista of Object.values(opcoes ?? {})) for (const o of lista) m.set(o.id, o.nome);
    return m;
  }, [usuarios.data, opcoes]);

  const lista = useMemo(() => {
    const termo = texto.trim().toLowerCase();
    return todos.filter((a) => {
      if (tipo !== "todos" && a.tipo !== tipo) return false;
      if (filtro === "ativos" && !(a.status === "em_uso" || a.status === "estoque")) return false;
      if (filtro === "manutencao" && a.status !== "manutencao") return false;
      if (filtro === "descartado" && a.status !== "descartado") return false;
      if (filtro === "vencendo") {
        const p = proximoPrazo(a);
        if (!p || p.dias > 30) return false;
      }
      if (!termo) return true;
      return [
        a.codigo,
        a.nome,
        a.categoria,
        a.patrimonio,
        a.numeroSerie,
        a.fabricante,
        a.modelo,
        a.responsavelId ? nomes.get(a.responsavelId) : null,
      ].some((v) => (v ?? "").toLowerCase().includes(termo));
    });
  }, [todos, filtro, tipo, texto, nomes]);

  const kpis = useMemo(() => {
    let vencendo = 0;
    let vencidos = 0;
    for (const a of todos) {
      const p = proximoPrazo(a);
      if (!p) continue;
      if (p.dias < 0) vencidos += 1;
      else if (p.dias <= 30) vencendo += 1;
    }
    return {
      emUso: todos.filter((a) => a.status === "em_uso").length,
      estoque: todos.filter((a) => a.status === "estoque").length,
      vencendo,
      vencidos,
    };
  }, [todos]);

  const atual = todos.find((a) => a.id === selecionado) ?? null;

  function fechar() {
    setSelecionado(null);
    if (busca.id) void navigate({ search: {}, replace: true });
  }

  return (
    <AppShell
      title="Ativos"
      subtitle="Inventário de TI: equipamentos, software, licenças e contratos"
      actions={
        podeGerir ? (
          <div className="flex gap-2">
            <ImportarAtivos />
            <Button size="sm" className="gap-1.5" onClick={() => setCriando(true)}>
              <Plus className="size-4" /> Novo ativo
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <Kpi rotulo="Em uso" valor={kpis.emUso} />
          <Kpi rotulo="Em estoque" valor={kpis.estoque} />
          <Kpi
            rotulo="Vencendo em 30 dias"
            valor={kpis.vencendo}
            detalhe="Garantia, licença ou contrato"
            alerta={kpis.vencendo > 0}
          />
          <Kpi rotulo="Vencidos" valor={kpis.vencidos} alerta={kpis.vencidos > 0} />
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
          <Select value={tipo} onValueChange={(v) => setTipo(v as TipoAtivo | "todos")}>
            <SelectTrigger className="h-8 w-40 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os tipos</SelectItem>
              {TIPOS_ATIVO.map((t) => (
                <SelectItem key={t} value={t}>
                  {TIPO_ATIVO_LABEL[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative ml-auto w-full sm:w-72">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Código, nome, patrimônio, série ou responsável"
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
            <HardDrive className="size-6" />
            {todos.length === 0 ? (
              <>
                <p className="font-medium text-foreground">Nenhum ativo cadastrado.</p>
                <p className="max-w-md">
                  Cadastre os equipamentos, licenças e contratos da empresa. Ligados aos chamados e
                  às mudanças, eles mostram o que quebrou, o impacto de cada mudança e o que está
                  para vencer.
                </p>
              </>
            ) : (
              <p>Nenhum ativo neste filtro.</p>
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
              <span>Ativo</span>
              <span>Tipo</span>
              <span>Status</span>
              <span>Responsável</span>
              <span>Próximo prazo</span>
            </div>
            {lista.map((a) => {
              const p = proximoPrazo(a);
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelecionado(a.id)}
                  className={cn(
                    "grid w-full gap-1 border-b border-border/60 px-4 py-3 text-left text-sm hover:bg-muted/40 lg:items-center lg:gap-3",
                    GRID,
                  )}
                >
                  <span className="font-mono text-xs text-muted-foreground">{a.codigo}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{a.nome}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[a.categoria, a.patrimonio, a.numeroSerie].filter(Boolean).join(" · ") ||
                        "—"}
                    </span>
                  </span>
                  <span className="text-xs">{TIPO_ATIVO_LABEL[a.tipo]}</span>
                  <span>
                    <SeloStatus status={a.status} />
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {a.responsavelId ? (nomes.get(a.responsavelId) ?? "—") : "—"}
                  </span>
                  <span className="text-xs">
                    {p ? (
                      <span className={COR_PRAZO[situacaoPrazo(p.dias)]}>
                        {fmtDataCurta(p.data)}
                        <span className="block text-[10px]">
                          {p.rotulo} · {p.dias < 0 ? `venceu há ${-p.dias}d` : `${p.dias}d`}
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <DetalheAtivo
        ativo={atual}
        nomes={nomes}
        podeGerir={podeGerir}
        onFechar={fechar}
        onEditar={() => setEditando(atual)}
        todos={q.data?.ativos ?? []}
        usuarios={(usuarios.data ?? []).map((u) => ({ id: u.id, nome: u.nome }))}
        onAbrir={(id) => setSelecionado(id)}
      />

      {opcoes ? (
        <DialogoAtivo
          aberto={criando || editando !== null}
          ativo={editando}
          opcoes={opcoes}
          usuarios={(usuarios.data ?? []).map((u) => ({ id: u.id, nome: u.nome }))}
          onFechar={() => {
            setCriando(false);
            setEditando(null);
          }}
          onSalvo={(id) => setSelecionado(id)}
        />
      ) : null}
    </AppShell>
  );
}

function Kpi({
  rotulo,
  valor,
  detalhe,
  alerta,
}: {
  rotulo: string;
  valor: number;
  detalhe?: string;
  alerta?: boolean;
}) {
  return (
    <div className="panel px-4 py-3">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className={cn("mt-1 font-mono text-2xl font-semibold", alerta && "text-warning")}>
        {valor}
      </p>
      {detalhe ? <p className="text-[11px] text-muted-foreground">{detalhe}</p> : null}
    </div>
  );
}

const COR_STATUS: Record<StatusAtivo, string> = {
  em_uso: "border-success/40 text-success",
  estoque: "border-primary/40 text-primary",
  manutencao: "border-warning/40 text-warning",
  descartado: "border-border text-muted-foreground",
};

function SeloStatus({ status }: { status: StatusAtivo }) {
  return (
    <Badge variant="outline" className={cn("text-[10px]", COR_STATUS[status])}>
      {STATUS_ATIVO_LABEL[status]}
    </Badge>
  );
}

// ------------------------------------------------------------------ detalhe

function DetalheAtivo({
  ativo,
  nomes,
  podeGerir,
  onFechar,
  onEditar,
  todos,
  usuarios,
  onAbrir,
}: {
  ativo: Ativo | null;
  nomes: Map<string, string>;
  podeGerir: boolean;
  onFechar: () => void;
  onEditar: () => void;
  todos: Ativo[];
  usuarios: { id: string; nome: string }[];
  onAbrir: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [confirmando, setConfirmando] = useState(false);
  const detalhe = useQuery({
    queryKey: ["ativos", "detalhe", ativo?.id],
    queryFn: () => detalheAtivoFn({ data: { id: ativo!.id } }),
    enabled: !!ativo,
  });
  const excluir = useMutation({
    mutationFn: () => excluirAtivoFn({ data: { id: ativo!.id } }),
    onSuccess: () => {
      toast.success("Ativo excluído");
      setConfirmando(false);
      onFechar();
      void qc.invalidateQueries({ queryKey: ["ativos"] });
    },
    onError: (e: Error) => toast.error("Não foi possível excluir", { description: e.message }),
  });

  const a = ativo;
  const nome = (id: string | null) => (id ? (nomes.get(id) ?? "—") : "—");
  const moeda = (v: number | null) =>
    v === null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const p = a ? proximoPrazo(a) : null;

  return (
    <Sheet open={!!a} onOpenChange={(o) => (o ? undefined : onFechar())}>
      <SheetContent className="w-full overflow-y-auto sm:w-[85vw] sm:max-w-none lg:w-[60vw] 2xl:w-[50vw]">
        {a ? (
          <>
            <SheetHeader>
              <SheetTitle className="font-mono text-sm text-muted-foreground">
                {a.codigo}
              </SheetTitle>
              <SheetDescription className="text-base text-foreground">{a.nome}</SheetDescription>
            </SheetHeader>
            <div className="space-y-5 px-4 pb-8">
              <div className="flex flex-wrap items-center gap-2">
                <SeloStatus status={a.status} />
                <Badge variant="outline" className="text-[10px]">
                  {TIPO_ATIVO_LABEL[a.tipo]}
                </Badge>
                {podeGerir ? (
                  <div className="ml-auto flex gap-1.5">
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={onEditar}>
                      <Pencil className="size-3.5" /> Editar
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      aria-label="Excluir ativo"
                      onClick={() => setConfirmando(true)}
                    >
                      <Trash2 className="size-4 text-muted-foreground" />
                    </Button>
                  </div>
                ) : null}
              </div>

              {p && p.dias <= 30 ? (
                <p
                  className={cn(
                    "flex items-center gap-2 rounded-md border px-3 py-2 text-xs",
                    p.dias <= 7
                      ? "border-destructive/30 bg-destructive/10 text-destructive"
                      : "border-warning/30 bg-warning/10 text-warning",
                  )}
                >
                  <CalendarClock className="size-4 shrink-0" />
                  {p.rotulo}{" "}
                  {p.dias < 0
                    ? `venceu há ${-p.dias} dia(s)`
                    : p.dias === 0
                      ? "vence hoje"
                      : `vence em ${p.dias} dia(s)`}{" "}
                  ({fmtDataCurta(p.data)}).
                </p>
              ) : null}

              <dl className="grid grid-cols-2 gap-3 text-sm">
                {(
                  [
                    ["Categoria", a.categoria ?? "—"],
                    ["Responsável", nome(a.responsavelId)],
                    [
                      "Fabricante / modelo",
                      [a.fabricante, a.modelo].filter(Boolean).join(" ") || "—",
                    ],
                    ["Departamento", nome(a.departamentoId)],
                    ["Patrimônio", a.patrimonio ?? "—"],
                    ["Localidade", nome(a.localidadeId)],
                    ["Número de série", a.numeroSerie ?? "—"],
                    ["Sistema que sustenta", nome(a.sistemaId)],
                    ["Fornecedor", nome(a.fornecedorId)],
                    ["Licenças", a.quantidadeLicencas?.toString() ?? "—"],
                    ["Aquisição", `${fmtDataCurta(a.dataAquisicao)} · ${moeda(a.valorAquisicao)}`],
                    ["Garantia até", fmtDataCurta(a.garantiaAte)],
                    ["Vencimento", fmtDataCurta(a.vencimento)],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-border bg-surface p-3">
                    <dt className="text-xs text-muted-foreground">{k}</dt>
                    <dd className="mt-0.5 break-words">{v}</dd>
                  </div>
                ))}
              </dl>

              {a.observacoes ? (
                <div className="rounded-lg border border-border bg-surface p-3 text-sm">
                  <p className="text-xs text-muted-foreground">Observações</p>
                  <p className="mt-1 whitespace-pre-line">{a.observacoes}</p>
                </div>
              ) : null}

              {a.tipo === "licenca" || a.tipo === "software" ? (
                <AlocacoesLicenca
                  ativo={a}
                  todos={todos}
                  usuarios={usuarios}
                  podeGerir={podeGerir}
                />
              ) : null}

              <RelacoesAtivo ativo={a} todos={todos} podeGerir={podeGerir} onAbrir={onAbrir} />

              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Chamados ({detalhe.data?.chamados.length ?? 0})
                </h3>
                {detalhe.isPending ? (
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                ) : detalhe.data?.chamados.length ? (
                  <ul className="space-y-1 text-sm">
                    {detalhe.data.chamados.map((c) => (
                      <li key={c.id} className="flex items-center gap-2">
                        <Link
                          to="/chamados"
                          search={{ id: c.id }}
                          className="font-mono text-xs text-primary hover:underline"
                        >
                          {c.codigo}
                        </Link>
                        <span className="min-w-0 flex-1 truncate">{c.titulo}</span>
                        <span className="text-xs text-muted-foreground">
                          {STATUS_LABEL[c.status as TicketStatus] ?? c.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Nenhum. Ligue o ativo pelo próprio chamado.
                  </p>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Mudanças ({detalhe.data?.mudancas.length ?? 0})
                </h3>
                {detalhe.data?.mudancas.length ? (
                  <ul className="space-y-1 text-sm">
                    {detalhe.data.mudancas.map((m) => (
                      <li key={m.id} className="flex items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">{m.codigo}</span>
                        <span className="min-w-0 flex-1 truncate">{m.titulo}</span>
                        <span className="text-xs text-muted-foreground">
                          {STATUS_MUDANCA_LABEL[m.status as StatusMudanca] ?? m.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : detalhe.isPending ? null : (
                  <p className="text-xs text-muted-foreground">
                    Nenhuma. Ligue o ativo pela própria mudança.
                  </p>
                )}
              </section>
            </div>

            <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Excluir {a.codigo}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    O ativo sai do inventário. Os chamados e mudanças antigos continuam com o
                    histórico. Para equipamento que saiu de uso, prefira o status "Descartado".
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction
                    disabled={excluir.isPending}
                    onClick={(e) => {
                      e.preventDefault();
                      excluir.mutate();
                    }}
                  >
                    Excluir
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

// ------------------------------------------------------------------ formulário

type Form = Record<
  | "nome"
  | "categoria"
  | "fabricante"
  | "modelo"
  | "numeroSerie"
  | "patrimonio"
  | "responsavelId"
  | "departamentoId"
  | "localidadeId"
  | "sistemaId"
  | "fornecedorId"
  | "dataAquisicao"
  | "valorAquisicao"
  | "garantiaAte"
  | "vencimento"
  | "quantidadeLicencas"
  | "observacoes",
  string
> & { tipo: TipoAtivo; status: StatusAtivo };

function formDe(a: Ativo | null): Form {
  return {
    nome: a?.nome ?? "",
    tipo: a?.tipo ?? "hardware",
    status: a?.status ?? "em_uso",
    categoria: a?.categoria ?? "",
    fabricante: a?.fabricante ?? "",
    modelo: a?.modelo ?? "",
    numeroSerie: a?.numeroSerie ?? "",
    patrimonio: a?.patrimonio ?? "",
    responsavelId: a?.responsavelId ?? "",
    departamentoId: a?.departamentoId ?? "",
    localidadeId: a?.localidadeId ?? "",
    sistemaId: a?.sistemaId ?? "",
    fornecedorId: a?.fornecedorId ?? "",
    dataAquisicao: a?.dataAquisicao ?? "",
    valorAquisicao: a?.valorAquisicao?.toString() ?? "",
    garantiaAte: a?.garantiaAte ?? "",
    vencimento: a?.vencimento ?? "",
    quantidadeLicencas: a?.quantidadeLicencas?.toString() ?? "",
    observacoes: a?.observacoes ?? "",
  };
}

function numeroOuNulo(s: string): number | null {
  const t = s.trim().replace(/\./g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function DialogoAtivo({
  aberto,
  ativo,
  opcoes,
  usuarios,
  onFechar,
  onSalvo,
}: {
  aberto: boolean;
  ativo: Ativo | null;
  opcoes: OpcoesAtivo;
  usuarios: { id: string; nome: string }[];
  onFechar: () => void;
  onSalvo: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState<Form>(formDe(ativo));
  useEffect(() => {
    if (aberto) setF(formDe(ativo));
  }, [aberto, ativo]);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const salvar = useMutation({
    mutationFn: () => {
      const dados: AtivoFormulario = {
        nome: f.nome,
        tipo: f.tipo,
        status: f.status,
        categoria: f.categoria,
        fabricante: f.fabricante,
        modelo: f.modelo,
        numeroSerie: USA_SERIE.has(f.tipo) ? f.numeroSerie : "",
        patrimonio: f.patrimonio,
        responsavelId: f.responsavelId,
        departamentoId: f.departamentoId,
        localidadeId: f.localidadeId,
        sistemaId: f.sistemaId,
        fornecedorId: f.fornecedorId,
        dataAquisicao: f.dataAquisicao,
        valorAquisicao: numeroOuNulo(f.valorAquisicao),
        garantiaAte: f.garantiaAte,
        vencimento: USA_VENCIMENTO.has(f.tipo) ? f.vencimento : "",
        quantidadeLicencas: USA_LICENCAS.has(f.tipo) ? numeroOuNulo(f.quantidadeLicencas) : null,
        observacoes: f.observacoes,
      };
      return salvarAtivoFn({ data: { id: ativo?.id ?? null, ativo: dados } });
    },
    onSuccess: (a) => {
      toast.success(ativo ? "Ativo atualizado" : `Ativo ${a.codigo} cadastrado`);
      void qc.invalidateQueries({ queryKey: ["ativos"] });
      onSalvo(a.id);
      onFechar();
    },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (f.nome.trim().length < 2) {
      toast.error("Informe o nome do ativo");
      return;
    }
    salvar.mutate();
  }

  const seletor = (
    k: "responsavelId" | "departamentoId" | "localidadeId" | "sistemaId" | "fornecedorId",
    lista: { id: string; nome: string }[],
    rotulo: string,
  ) => (
    <div className="space-y-1">
      <Label>{rotulo}</Label>
      <SeletorBusca
        opcoes={[
          { value: "", label: "Nenhum" },
          ...lista.map((o) => ({ value: o.id, label: o.nome })),
        ]}
        value={f[k]}
        onChange={(v) => set(k, v)}
        placeholder="Nenhum"
      />
    </div>
  );

  const campo = (
    k: keyof Omit<Form, "tipo" | "status">,
    rotulo: string,
    props: ComponentProps<typeof Input> = {},
  ) => (
    <div className="space-y-1">
      <Label htmlFor={`ativo-${k}`}>{rotulo}</Label>
      <Input id={`ativo-${k}`} value={f[k]} onChange={(e) => set(k, e.target.value)} {...props} />
    </div>
  );

  return (
    <Dialog open={aberto} onOpenChange={(o) => (o ? undefined : onFechar())}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{ativo ? `Editar ${ativo.codigo}` : "Novo ativo"}</DialogTitle>
          <DialogDescription>
            Os campos mudam conforme o tipo. Só o nome é obrigatório.
          </DialogDescription>
        </DialogHeader>
        <form id="form-ativo" onSubmit={enviar} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            {campo("nome", "Nome", { maxLength: 200, autoFocus: true })}
          </div>
          <div className="space-y-1">
            <Label>Tipo</Label>
            <Select value={f.tipo} onValueChange={(v) => set("tipo", v as TipoAtivo)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIPOS_ATIVO.map((t) => (
                  <SelectItem key={t} value={t}>
                    {TIPO_ATIVO_LABEL[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Status</Label>
            <Select value={f.status} onValueChange={(v) => set("status", v as StatusAtivo)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_ATIVO.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_ATIVO_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {campo("categoria", "Categoria", {
            maxLength: 80,
            placeholder: "Ex.: Notebook, Servidor, ERP",
          })}
          {campo("patrimonio", "Patrimônio", { maxLength: 60 })}
          {campo("fabricante", "Fabricante", { maxLength: 120 })}
          {campo("modelo", "Modelo / edição", { maxLength: 120 })}
          {USA_SERIE.has(f.tipo)
            ? campo("numeroSerie", "Número de série", { maxLength: 120 })
            : null}
          {USA_LICENCAS.has(f.tipo)
            ? campo("quantidadeLicencas", "Quantidade de licenças", { inputMode: "numeric" })
            : null}
          {seletor("responsavelId", usuarios, "Responsável")}
          {seletor("departamentoId", opcoes.departamentos, "Departamento")}
          {seletor("localidadeId", opcoes.localidades, "Localidade")}
          {seletor("sistemaId", opcoes.sistemas, "Sistema que sustenta")}
          {seletor("fornecedorId", opcoes.fornecedores, "Fornecedor")}
          {campo("dataAquisicao", "Data de aquisição", { type: "date" })}
          {campo("valorAquisicao", "Valor de aquisição (R$)", {
            inputMode: "decimal",
            placeholder: "0,00",
          })}
          {campo("garantiaAte", "Garantia até", { type: "date" })}
          {USA_VENCIMENTO.has(f.tipo)
            ? campo("vencimento", "Vencimento (licença / contrato)", { type: "date" })
            : null}
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="ativo-obs">Observações</Label>
            <Textarea
              id="ativo-obs"
              rows={3}
              maxLength={5000}
              value={f.observacoes}
              onChange={(e) => set("observacoes", e.target.value)}
            />
          </div>
        </form>
        <p className="text-[11px] text-muted-foreground">
          Garantia e vencimento geram aviso por e-mail 30 dias, 7 dias e no dia, para o responsável
          (ou para os administradores, se não houver responsável).
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button type="submit" form="form-ativo" disabled={salvar.isPending}>
            {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
