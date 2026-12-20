import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileUp, Loader2, Plus, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import type { Ativo } from "@/models/ativos";
import { lerCsvAtivos, MODELO_CSV } from "@/models/importar-ativos";
import {
  alocarLicencaFn,
  criarRelacaoFn,
  importarAtivosFn,
  liberarLicencaFn,
  mapaCmdbFn,
  removerRelacaoFn,
  TIPOS_RELACAO,
  type Relacao,
  type TipoRelacao,
} from "@/services/ativos-cmdb.functions";

/** Como a relação se lê a partir da origem e a partir do destino. */
export const ROTULO_RELACAO: Record<TipoRelacao, { ida: string; volta: string }> = {
  depende_de: { ida: "depende de", volta: "é necessário para" },
  hospeda: { ida: "hospeda", volta: "roda em" },
  conecta_a: { ida: "conecta a", volta: "conecta a" },
  usa: { ida: "usa", volta: "é usado por" },
  faz_parte_de: { ida: "faz parte de", volta: "contém" },
};

export function useMapaCmdb() {
  return useQuery({ queryKey: ["ativos", "cmdb"], queryFn: () => mapaCmdbFn() });
}

/**
 * Ativos afetados se `id` parar: quem depende dele, usa, faz parte, roda
 * nele ou se conecta a ele — em cadeia.
 */
export function impactoDe(id: string, relacoes: Relacao[]): Set<string> {
  const afetados = new Set<string>();
  const fila = [id];
  while (fila.length) {
    const atual = fila.shift()!;
    for (const r of relacoes) {
      let alvo: string | null = null;
      if (r.destinoId === atual && r.tipo !== "hospeda") alvo = r.origemId;
      if (r.origemId === atual && (r.tipo === "hospeda" || r.tipo === "conecta_a"))
        alvo = r.destinoId;
      if (alvo && alvo !== id && !afetados.has(alvo)) {
        afetados.add(alvo);
        fila.push(alvo);
      }
    }
  }
  return afetados;
}

const COR_TIPO: Record<string, string> = {
  hardware: "var(--chart-1)",
  software: "var(--chart-2)",
  licenca: "var(--chart-3)",
  contrato: "var(--chart-4)",
  nuvem: "var(--chart-5)",
  rede: "var(--chart-1)",
  outro: "var(--muted-foreground)",
};

/** Mapa radial: o ativo no centro, vizinhos diretos e os do segundo nível. */
function Mapa({
  centro,
  ativos,
  relacoes,
  onAbrir,
}: {
  centro: Ativo;
  ativos: Map<string, Ativo>;
  relacoes: Relacao[];
  onAbrir: (id: string) => void;
}) {
  const vizinhos = (id: string) =>
    relacoes
      .filter((r) => r.origemId === id || r.destinoId === id)
      .map((r) => (r.origemId === id ? r.destinoId : r.origemId));
  const n1 = [...new Set(vizinhos(centro.id))].slice(0, 12);
  const n2 = [
    ...new Set(n1.flatMap((v) => vizinhos(v)).filter((v) => v !== centro.id && !n1.includes(v))),
  ].slice(0, 18);
  const L = 420;
  const c = L / 2;
  const pos = new Map<string, { x: number; y: number }>([[centro.id, { x: c, y: c }]]);
  n1.forEach((id, i) => {
    const a = (2 * Math.PI * i) / Math.max(n1.length, 1) - Math.PI / 2;
    pos.set(id, { x: c + 110 * Math.cos(a), y: c + 110 * Math.sin(a) });
  });
  n2.forEach((id, i) => {
    const a = (2 * Math.PI * i) / Math.max(n2.length, 1) - Math.PI / 2 + 0.2;
    pos.set(id, { x: c + 185 * Math.cos(a), y: c + 185 * Math.sin(a) });
  });
  const linhas = relacoes.filter((r) => pos.has(r.origemId) && pos.has(r.destinoId));
  const nome = (id: string) => {
    const n = ativos.get(id)?.nome ?? "?";
    return n.length > 18 ? `${n.slice(0, 17)}…` : n;
  };
  if (n1.length === 0) {
    return <p className="text-xs text-muted-foreground">Sem relações para desenhar o mapa.</p>;
  }
  return (
    <svg viewBox={`0 0 ${L} ${L}`} className="w-full rounded-lg border border-border bg-surface">
      {linhas.map((r) => {
        const a = pos.get(r.origemId)!;
        const b = pos.get(r.destinoId)!;
        return (
          <g key={r.id}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--border)" strokeWidth={1.5} />
            <text
              x={(a.x + b.x) / 2}
              y={(a.y + b.y) / 2 - 3}
              fontSize={8}
              textAnchor="middle"
              fill="var(--muted-foreground)"
            >
              {ROTULO_RELACAO[r.tipo].ida}
            </text>
          </g>
        );
      })}
      {[...pos.entries()].map(([id, p]) => {
        const a = ativos.get(id);
        const eCentro = id === centro.id;
        return (
          <g
            key={id}
            className={eCentro ? undefined : "cursor-pointer"}
            onClick={() => (eCentro ? undefined : onAbrir(id))}
          >
            <circle
              cx={p.x}
              cy={p.y}
              r={eCentro ? 9 : 6}
              fill={COR_TIPO[a?.tipo ?? "outro"]}
              stroke="var(--background)"
              strokeWidth={2}
            />
            <text
              x={p.x}
              y={p.y + (eCentro ? 22 : 17)}
              fontSize={eCentro ? 11 : 9}
              fontWeight={eCentro ? 600 : 400}
              textAnchor="middle"
              fill="var(--foreground)"
            >
              {nome(id)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Relações do ativo, mapa e impacto (no detalhe do ativo). */
export function RelacoesAtivo({
  ativo,
  todos,
  podeGerir,
  onAbrir,
}: {
  ativo: Ativo;
  todos: Ativo[];
  podeGerir: boolean;
  onAbrir: (id: string) => void;
}) {
  const qc = useQueryClient();
  const mapa = useMapaCmdb();
  const porId = useMemo(() => new Map(todos.map((a) => [a.id, a])), [todos]);
  const relacoes = useMemo(() => mapa.data?.relacoes ?? [], [mapa.data]);
  const minhas = relacoes.filter((r) => r.origemId === ativo.id || r.destinoId === ativo.id);
  const impacto = useMemo(() => impactoDe(ativo.id, relacoes), [ativo.id, relacoes]);
  const [tipo, setTipo] = useState<TipoRelacao>("depende_de");
  const [alvo, setAlvo] = useState("");
  const [verMapa, setVerMapa] = useState(false);

  const invalidar = () => void qc.invalidateQueries({ queryKey: ["ativos", "cmdb"] });
  const criar = useMutation({
    mutationFn: () => criarRelacaoFn({ data: { origemId: ativo.id, destinoId: alvo, tipo } }),
    onSuccess: () => {
      setAlvo("");
      invalidar();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remover = useMutation({
    mutationFn: (id: string) => removerRelacaoFn({ data: { id } }),
    onSuccess: invalidar,
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Relações ({minhas.length})
        </h3>
        {minhas.length ? (
          <Button size="sm" variant="ghost" onClick={() => setVerMapa((v) => !v)}>
            {verMapa ? "Esconder mapa" : "Ver mapa"}
          </Button>
        ) : null}
      </div>
      {impacto.size ? (
        <p className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          Se este ativo parar, afeta {impacto.size} ativo(s):{" "}
          {[...impacto]
            .slice(0, 8)
            .map((id) => porId.get(id)?.nome ?? "?")
            .join(", ")}
          {impacto.size > 8 ? "…" : ""}
        </p>
      ) : null}
      {verMapa ? (
        <Mapa centro={ativo} ativos={porId} relacoes={relacoes} onAbrir={onAbrir} />
      ) : null}
      {minhas.length ? (
        <ul className="space-y-1 text-sm">
          {minhas.map((r) => {
            const ida = r.origemId === ativo.id;
            const outro = porId.get(ida ? r.destinoId : r.origemId);
            return (
              <li key={r.id} className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {ida ? ROTULO_RELACAO[r.tipo].ida : ROTULO_RELACAO[r.tipo].volta}
                </span>
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left hover:underline"
                  onClick={() => outro && onAbrir(outro.id)}
                >
                  <span className="font-mono text-xs text-muted-foreground">{outro?.codigo}</span>{" "}
                  {outro?.nome ?? "—"}
                </button>
                {podeGerir ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label="Remover relação"
                    onClick={() => remover.mutate(r.id)}
                  >
                    <X className="size-3.5" />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : mapa.isPending ? null : (
        <p className="text-xs text-muted-foreground">
          Nenhuma. Ex.: o sistema ERP depende do servidor; o servidor hospeda o banco.
        </p>
      )}
      {podeGerir ? (
        <div className="flex flex-wrap items-center gap-2">
          <Select value={tipo} onValueChange={(v) => setTipo(v as TipoRelacao)}>
            <SelectTrigger className="h-8 w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TIPOS_RELACAO.map((t) => (
                <SelectItem key={t} value={t}>
                  {ROTULO_RELACAO[t].ida}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={alvo} onValueChange={setAlvo}>
            <SelectTrigger className="h-8 min-w-0 flex-1">
              <SelectValue placeholder="Escolha o ativo" />
            </SelectTrigger>
            <SelectContent>
              {todos
                .filter((a) => a.id !== ativo.id && a.status !== "descartado")
                .map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.codigo} · {a.nome}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="outline"
            className="gap-1"
            disabled={!alvo || criar.isPending}
            onClick={() => criar.mutate()}
          >
            <Plus className="size-3.5" /> Ligar
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/** Licenças em uso × compradas (licença e software). */
export function AlocacoesLicenca({
  ativo,
  todos,
  usuarios,
  podeGerir,
}: {
  ativo: Ativo;
  todos: Ativo[];
  usuarios: { id: string; nome: string }[];
  podeGerir: boolean;
}) {
  const qc = useQueryClient();
  const mapa = useMapaCmdb();
  const minhas = (mapa.data?.alocacoes ?? []).filter((a) => a.licencaId === ativo.id);
  const nomeUsuario = new Map(usuarios.map((u) => [u.id, u.nome]));
  const nomeAtivo = new Map(todos.map((a) => [a.id, `${a.codigo} · ${a.nome}`]));
  const [alvo, setAlvo] = useState("");
  const total = ativo.quantidadeLicencas;
  const cheio = total !== null && minhas.length >= total;

  const invalidar = () => void qc.invalidateQueries({ queryKey: ["ativos", "cmdb"] });
  const alocar = useMutation({
    mutationFn: () => {
      const [tipo, id] = alvo.split(":");
      return alocarLicencaFn({
        data: {
          licencaId: ativo.id,
          usuarioId: tipo === "u" ? id! : null,
          ativoId: tipo === "a" ? id! : null,
        },
      });
    },
    onSuccess: () => {
      setAlvo("");
      invalidar();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const liberar = useMutation({
    mutationFn: (id: string) => liberarLicencaFn({ data: { id } }),
    onSuccess: invalidar,
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Licenças em uso: {minhas.length}
        {total !== null ? ` de ${total}` : ""}
      </h3>
      {total !== null ? (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cheio ? "h-full bg-warning" : "h-full bg-primary"}
            style={{ width: `${Math.min(100, (minhas.length / Math.max(total, 1)) * 100)}%` }}
          />
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Informe a quantidade comprada em Editar para controlar o saldo.
        </p>
      )}
      {minhas.length ? (
        <ul className="space-y-1 text-sm">
          {minhas.map((a) => (
            <li key={a.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">
                {a.usuarioId
                  ? (nomeUsuario.get(a.usuarioId) ?? "Pessoa")
                  : (nomeAtivo.get(a.ativoId ?? "") ?? "Equipamento")}
              </span>
              {podeGerir ? (
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-7"
                  aria-label="Liberar licença"
                  onClick={() => liberar.mutate(a.id)}
                >
                  <Trash2 className="size-3.5 text-muted-foreground" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {podeGerir && !cheio ? (
        <div className="flex items-center gap-2">
          <Select value={alvo} onValueChange={setAlvo}>
            <SelectTrigger className="h-8 min-w-0 flex-1">
              <SelectValue placeholder="Alocar para pessoa ou equipamento" />
            </SelectTrigger>
            <SelectContent>
              {usuarios.map((u) => (
                <SelectItem key={`u:${u.id}`} value={`u:${u.id}`}>
                  {u.nome}
                </SelectItem>
              ))}
              {todos
                .filter((a) => a.tipo === "hardware" && a.status !== "descartado")
                .map((a) => (
                  <SelectItem key={`a:${a.id}`} value={`a:${a.id}`}>
                    {a.codigo} · {a.nome}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="outline"
            disabled={!alvo || alocar.isPending}
            onClick={() => alocar.mutate()}
          >
            Alocar
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/** Importação de ativos por planilha (CSV). */
export function ImportarAtivos() {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [leitura, setLeitura] = useState<ReturnType<typeof lerCsvAtivos> | null>(null);
  const [nomeArquivo, setNomeArquivo] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const importar = useMutation({
    mutationFn: () => importarAtivosFn({ data: { linhas: leitura!.linhas } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ["ativos"] });
      toast.success(`${r.importados} ativo(s) importado(s)`, {
        description: r.erros.length || r.avisos.length ? "Veja os avisos na janela." : undefined,
      });
      setLeitura({ linhas: [], erros: [...r.erros, ...r.avisos] });
      if (!r.erros.length && !r.avisos.length) setAberto(false);
    },
    onError: (e: Error) => toast.error("Não foi possível importar", { description: e.message }),
  });

  return (
    <>
      <Button variant="outline" className="gap-2" onClick={() => setAberto(true)}>
        <Upload className="size-4" /> Importar
      </Button>
      <Dialog
        open={aberto}
        onOpenChange={(o) => {
          setAberto(o);
          if (!o) setLeitura(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Importar ativos</DialogTitle>
            <DialogDescription>
              Baixe o modelo, preencha no Excel ou Google Sheets e salve como CSV. Departamento,
              localidade, sistema e fornecedor são achados pelo nome; o responsável, pelo e-mail.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                const url = URL.createObjectURL(
                  new Blob(["\uFEFF" + MODELO_CSV], { type: "text/csv;charset=utf-8" }),
                );
                const a = document.createElement("a");
                a.href = url;
                a.download = "modelo-ativos-beagleone.csv";
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download className="size-3.5" /> Baixar modelo
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => input.current?.click()}
            >
              <FileUp className="size-3.5" /> Escolher arquivo CSV
            </Button>
            <input
              ref={input}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                setNomeArquivo(f.name);
                setLeitura(lerCsvAtivos(await f.text()));
              }}
            />
          </div>
          {leitura ? (
            <div className="space-y-2 text-sm">
              {leitura.linhas.length ? (
                <p>
                  <strong>{leitura.linhas.length}</strong> ativo(s) prontos em {nomeArquivo}.
                </p>
              ) : null}
              {leitura.erros.length ? (
                <ul className="max-h-48 space-y-0.5 overflow-y-auto rounded-md border border-border p-2 text-xs text-muted-foreground">
                  {leitura.erros.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button
              disabled={!leitura?.linhas.length || importar.isPending}
              onClick={() => importar.mutate()}
            >
              {importar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Importar {leitura?.linhas.length ?? 0} ativo(s)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
