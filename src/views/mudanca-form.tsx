import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SeletorUsuario } from "@/views/seletor-usuario";
import {
  IMPACTOS_MUDANCA,
  IMPACTO_MUDANCA_LABEL,
  RISCOS_MUDANCA,
  RISCO_MUDANCA_LABEL,
  TIPOS_MUDANCA,
  TIPO_MUDANCA_AJUDA,
  TIPO_MUDANCA_LABEL,
  type ImpactoMudanca,
  type Mudanca,
  type RiscoMudanca,
  type TipoMudanca,
} from "@/models/mudancas";
import {
  listarEquipesFn,
  listarSistemasFn,
  listarUsuariosFn,
} from "@/services/cadastros.functions";
import {
  atualizarMudancaFn,
  buscarChamadosParaMudancaFn,
  criarMudancaFn,
  listarProjetosParaMudancaFn,
  type MudancaInput,
} from "@/services/mudancas.functions";
import { cn } from "@/lib/utils";

/** Valor sentinela dos selects: Radix não aceita SelectItem com value="". */
const NENHUM = "__nenhum__";

/** ISO → valor do <input type="datetime-local"> no fuso do navegador. */
function paraInputLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const deInputLocal = (v: string): string | null => (v ? new Date(v).toISOString() : null);

export function DialogoMudanca({
  mudanca,
  aberto,
  onAbertoChange,
  onSalva,
}: {
  mudanca?: Mudanca | undefined;
  aberto: boolean;
  onAbertoChange: (v: boolean) => void;
  onSalva?: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [tipo, setTipo] = useState<TipoMudanca>("normal");
  const [risco, setRisco] = useState<RiscoMudanca>("medio");
  const [impacto, setImpacto] = useState<ImpactoMudanca>("medio");
  const [sistemaIds, setSistemaIds] = useState<string[]>([]);
  const [buscaSistema, setBuscaSistema] = useState("");
  const [equipeId, setEquipeId] = useState<string>(NENHUM);
  const [responsavelId, setResponsavelId] = useState<string | null>(null);
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [planoImplantacao, setPlanoImplantacao] = useState("");
  const [planoRetorno, setPlanoRetorno] = useState("");
  const [planoTeste, setPlanoTeste] = useState("");
  const [aprovadores, setAprovadores] = useState<{ usuarioId: string; ordem: number }[]>([]);
  // Vínculos de origem (só na criação; depois ficam na tela da mudança).
  const [chamados, setChamados] = useState<{ id: string; codigo: string; titulo: string }[]>([]);
  const [projetoIds, setProjetoIds] = useState<string[]>([]);
  const [buscaChamado, setBuscaChamado] = useState("");
  const [tentou, setTentou] = useState(false);

  const sistemas = useQuery({
    queryKey: ["sistemas"],
    queryFn: () => listarSistemasFn(),
    enabled: aberto,
  });
  const equipes = useQuery({
    queryKey: ["equipes"],
    queryFn: () => listarEquipesFn(),
    enabled: aberto,
  });
  const usuarios = useQuery({
    queryKey: ["usuarios"],
    queryFn: () => listarUsuariosFn(),
    enabled: aberto,
  });
  const resultadoChamados = useQuery({
    queryKey: ["mudanca-busca-chamados", buscaChamado],
    queryFn: () => buscarChamadosParaMudancaFn({ data: { termo: buscaChamado } }),
    enabled: aberto && !mudanca && buscaChamado.trim().length >= 2,
  });
  const projetos = useQuery({
    queryKey: ["mudanca-projetos"],
    queryFn: () => listarProjetosParaMudancaFn(),
    enabled: aberto && !mudanca,
  });
  const nomePorId = useMemo(
    () => new Map((usuarios.data ?? []).map((u) => [u.id, u.nome])),
    [usuarios.data],
  );

  useEffect(() => {
    if (!aberto) return;
    const m = mudanca;
    setTentou(false);
    setTitulo(m?.titulo ?? "");
    setDescricao(m?.descricao ?? "");
    setTipo(m?.tipo ?? "normal");
    setRisco(m?.risco ?? "medio");
    setImpacto(m?.impacto ?? "medio");
    setSistemaIds(m?.sistemaIds ?? []);
    setBuscaSistema("");
    setChamados([]);
    setProjetoIds([]);
    setBuscaChamado("");
    setEquipeId(m?.equipeId ?? NENHUM);
    setResponsavelId(m?.responsavelId ?? null);
    setInicio(paraInputLocal(m?.inicioPrevisto ?? null));
    setFim(paraInputLocal(m?.fimPrevisto ?? null));
    setPlanoImplantacao(m?.planoImplantacao ?? "");
    setPlanoRetorno(m?.planoRetorno ?? "");
    setPlanoTeste(m?.planoTeste ?? "");
    setAprovadores(m?.aprovadores.map((a) => ({ usuarioId: a.usuarioId, ordem: a.ordem })) ?? []);
  }, [aberto, mudanca]);

  // Padrão é só para risco baixo: escolher padrão ajusta o risco.
  function mudarTipo(t: TipoMudanca) {
    setTipo(t);
    if (t === "padrao") setRisco("baixo");
  }

  const erros = {
    titulo: titulo.trim().length < 3 ? "Informe o título." : null,
    descricao: descricao.trim().length < 3 ? "Descreva a mudança e o motivo." : null,
    risco: tipo === "padrao" && risco !== "baixo" ? "Mudança padrão é só para risco baixo." : null,
    fim:
      inicio && fim && Date.parse(fim) <= Date.parse(inicio)
        ? "O fim precisa ser depois do início."
        : null,
    vinculos:
      !mudanca && chamados.length + projetoIds.length === 0
        ? "Ligue a pelo menos um incidente, problema ou demanda."
        : null,
  };
  const temErro = Object.values(erros).some((e) => e !== null);

  const salvar = useMutation({
    mutationFn: async () => {
      const dados: MudancaInput = {
        titulo: titulo.trim(),
        descricao: descricao.trim(),
        tipo,
        risco,
        impacto,
        sistemaIds,
        servicoId: mudanca?.servicoId ?? null,
        responsavelId,
        equipeId: equipeId === NENHUM ? null : equipeId,
        planoImplantacao: planoImplantacao || null,
        planoRetorno: planoRetorno || null,
        planoTeste: planoTeste || null,
        inicioPrevisto: deInputLocal(inicio),
        fimPrevisto: deInputLocal(fim),
        aprovadores: tipo === "padrao" ? [] : aprovadores,
        ...(mudanca ? {} : { chamadoIds: chamados.map((c) => c.id), projetoIds }),
      };
      if (mudanca) {
        await atualizarMudancaFn({ data: { id: mudanca.id, dados } });
        return mudanca.id;
      }
      return (await criarMudancaFn({ data: dados })).id;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["mudancas"] });
      qc.invalidateQueries({ queryKey: ["mudanca", id] });
      toast.success(mudanca ? "Mudança atualizada" : "Mudança registrada como rascunho", {
        description: mudanca ? undefined : "Revise e envie para aprovação quando estiver pronta.",
      });
      onAbertoChange(false);
      onSalva?.(id);
    },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  function enviar() {
    setTentou(true);
    if (temErro) return;
    salvar.mutate();
  }

  const Erro = ({ msg }: { msg: string | null }) =>
    tentou && msg ? <p className="text-xs text-destructive">{msg}</p> : null;

  const campo = (rotulo: ReactNode, conteudo: ReactNode, className?: string) => (
    <div className={cn("space-y-1.5", className)}>
      <Label>{rotulo}</Label>
      {conteudo}
    </div>
  );

  const obrigatorio = <span className="text-destructive">*</span>;

  return (
    <Dialog open={aberto} onOpenChange={onAbertoChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{mudanca ? `Editar ${mudanca.codigo}` : "Nova mudança"}</DialogTitle>
          <DialogDescription>
            Fica como rascunho até ser enviada. Para enviar, preencha os planos de implantação e de
            retorno, a janela e (exceto na padrão) os aprovadores.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          {campo(
            <>Título {obrigatorio}</>,
            <>
              <Input
                maxLength={200}
                value={titulo}
                placeholder="Ex.: Atualizar o firewall da matriz"
                onChange={(e) => setTitulo(e.target.value)}
              />
              <Erro msg={erros.titulo} />
            </>,
            "sm:col-span-2",
          )}

          {campo(
            <>O que muda e por quê {obrigatorio}</>,
            <>
              <Textarea
                rows={3}
                maxLength={10000}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
              <Erro msg={erros.descricao} />
            </>,
            "sm:col-span-2",
          )}

          {campo(
            "Tipo",
            <>
              <Select value={tipo} onValueChange={(v) => mudarTipo(v as TipoMudanca)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS_MUDANCA.map((t) => (
                    <SelectItem key={t} value={t}>
                      {TIPO_MUDANCA_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{TIPO_MUDANCA_AJUDA[tipo]}</p>
            </>,
          )}

          <div className="grid grid-cols-2 gap-3">
            {campo(
              "Risco",
              <>
                <Select value={risco} onValueChange={(v) => setRisco(v as RiscoMudanca)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RISCOS_MUDANCA.map((r) => (
                      <SelectItem key={r} value={r} disabled={tipo === "padrao" && r !== "baixo"}>
                        {RISCO_MUDANCA_LABEL[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Erro msg={erros.risco} />
              </>,
            )}
            {campo(
              "Impacto",
              <Select value={impacto} onValueChange={(v) => setImpacto(v as ImpactoMudanca)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {IMPACTOS_MUDANCA.map((i) => (
                    <SelectItem key={i} value={i}>
                      {IMPACTO_MUDANCA_LABEL[i]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>,
            )}
          </div>

          {campo(
            <>
              Sistemas afetados{" "}
              <span className="font-normal text-muted-foreground">
                ({sistemaIds.length || "nenhum"})
              </span>
            </>,
            <div className="rounded-md border border-border">
              <div className="relative border-b border-border">
                <Search className="pointer-events-none absolute left-2 top-2.5 size-3.5 text-muted-foreground" />
                <input
                  value={buscaSistema}
                  onChange={(e) => setBuscaSistema(e.target.value)}
                  placeholder="Filtrar sistemas"
                  aria-label="Filtrar sistemas"
                  className="h-9 w-full bg-transparent pl-7 pr-2 text-sm outline-none"
                />
              </div>
              <div className="max-h-36 overflow-y-auto p-1">
                {(sistemas.data ?? [])
                  .filter(
                    (x) =>
                      !buscaSistema.trim() ||
                      x.nome.toLowerCase().includes(buscaSistema.trim().toLowerCase()),
                  )
                  .map((x) => (
                    <label
                      key={x.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted/60"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--primary)]"
                        checked={sistemaIds.includes(x.id)}
                        onChange={(e) =>
                          setSistemaIds((l) =>
                            e.target.checked ? [...l, x.id] : l.filter((y) => y !== x.id),
                          )
                        }
                      />
                      {x.nome}
                    </label>
                  ))}
                {sistemas.data?.length === 0 ? (
                  <p className="px-2 py-1.5 text-xs text-muted-foreground">
                    Nenhum sistema cadastrado.
                  </p>
                ) : null}
              </div>
            </div>,
          )}

          {campo(
            "Equipe",
            <Select value={equipeId} onValueChange={setEquipeId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NENHUM}>Nenhuma</SelectItem>
                {(equipes.data ?? [])
                  .filter((e) => e.ativo || e.id === mudanca?.equipeId)
                  .map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nome}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>,
          )}

          {campo(
            "Responsável pela execução",
            <SeletorUsuario
              valor={responsavelId}
              onMudar={(id) => setResponsavelId(id)}
              rotuloVazio="Sem responsável"
            />,
            "sm:col-span-2",
          )}

          {campo(
            "Início previsto",
            <Input
              type="datetime-local"
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
            />,
          )}
          {campo(
            "Fim previsto",
            <>
              <Input type="datetime-local" value={fim} onChange={(e) => setFim(e.target.value)} />
              <Erro msg={erros.fim} />
            </>,
          )}

          {mudanca ? null : (
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Origem: incidente, problema ou demanda {obrigatorio}</Label>
              {chamados.length || projetoIds.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {chamados.map((c) => (
                    <span
                      key={c.id}
                      className="flex items-center gap-1 rounded-full border border-border bg-muted/50 py-0.5 pl-2.5 pr-1 text-xs"
                    >
                      <span className="font-mono">{c.codigo}</span> {c.titulo}
                      <button
                        type="button"
                        className="rounded-full p-0.5 hover:bg-muted"
                        aria-label={`Tirar ${c.codigo}`}
                        onClick={() => setChamados((l) => l.filter((x) => x.id !== c.id))}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                  {projetoIds.map((pid) => (
                    <span
                      key={pid}
                      className="flex items-center gap-1 rounded-full border border-border bg-muted/50 py-0.5 pl-2.5 pr-1 text-xs"
                    >
                      Demanda: {projetos.data?.find((p) => p.id === pid)?.nome ?? "…"}
                      <button
                        type="button"
                        className="rounded-full p-0.5 hover:bg-muted"
                        aria-label="Tirar demanda"
                        onClick={() => setProjetoIds((l) => l.filter((x) => x !== pid))}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="relative">
                  <Input
                    value={buscaChamado}
                    onChange={(e) => setBuscaChamado(e.target.value)}
                    placeholder="Chamado: digite o código ou o título"
                    aria-label="Buscar chamado"
                  />
                  {buscaChamado.trim().length >= 2 && (resultadoChamados.data?.length ?? 0) > 0 ? (
                    <div className="absolute z-50 mt-1 max-h-52 w-full overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-md">
                      {resultadoChamados.data!.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                          onClick={() => {
                            if (!chamados.some((x) => x.id === c.id)) setChamados((l) => [...l, c]);
                            setBuscaChamado("");
                          }}
                        >
                          <span className="font-mono text-xs text-muted-foreground">
                            {c.codigo}
                          </span>
                          <span className="min-w-0 flex-1 truncate">{c.titulo}</span>
                          <span className="text-xs capitalize text-muted-foreground">{c.tipo}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <Select
                  value={NENHUM}
                  onValueChange={(v) => {
                    if (v !== NENHUM && !projetoIds.includes(v)) setProjetoIds((l) => [...l, v]);
                  }}
                >
                  <SelectTrigger aria-label="Ligar demanda">
                    <SelectValue placeholder="Demanda ou projeto" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NENHUM}>Demanda ou projeto…</SelectItem>
                    {(projetos.data ?? []).map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Erro msg={erros.vinculos} />
            </div>
          )}

          {campo(
            "Plano de implantação",
            <Textarea
              rows={3}
              value={planoImplantacao}
              placeholder="Passo a passo da execução"
              onChange={(e) => setPlanoImplantacao(e.target.value)}
            />,
            "sm:col-span-2",
          )}
          {campo(
            "Plano de retorno",
            <Textarea
              rows={3}
              value={planoRetorno}
              placeholder="Como desfazer se algo der errado"
              onChange={(e) => setPlanoRetorno(e.target.value)}
            />,
            "sm:col-span-2",
          )}
          {campo(
            "Plano de testes (opcional)",
            <Textarea
              rows={2}
              value={planoTeste}
              placeholder="Como confirmar que deu certo"
              onChange={(e) => setPlanoTeste(e.target.value)}
            />,
            "sm:col-span-2",
          )}
          <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">
            Arquivos (roteiros, evidências, planilhas) são anexados em cada plano, na tela da
            mudança.
          </p>

          {tipo === "padrao" ? null : (
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Aprovadores (comitê de mudanças)</Label>
              <p className="text-xs text-muted-foreground">
                A aprovação segue os níveis: o nível 1 vota primeiro, depois o 2, e assim por
                diante. Pessoas no mesmo nível votam juntas.{" "}
                {tipo === "emergencial"
                  ? "Emergencial: basta uma aprovação."
                  : "Normal: todos precisam aprovar."}{" "}
                Uma rejeição devolve a mudança para ajuste.
              </p>
              {aprovadores.length ? (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {[...aprovadores]
                    .sort((a, b) => a.ordem - b.ordem)
                    .map((a) => (
                      <li key={a.usuarioId} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                        <span className="min-w-0 flex-1 truncate">
                          {nomePorId.get(a.usuarioId) ?? "…"}
                        </span>
                        <Select
                          value={String(a.ordem)}
                          onValueChange={(v) =>
                            setAprovadores((l) =>
                              l.map((x) =>
                                x.usuarioId === a.usuarioId ? { ...x, ordem: Number(v) } : x,
                              ),
                            )
                          }
                        >
                          <SelectTrigger className="h-8 w-28" aria-label="Nível">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <SelectItem key={n} value={String(n)}>
                                Nível {n}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <button
                          type="button"
                          className="rounded p-1 text-muted-foreground hover:bg-muted"
                          aria-label="Tirar aprovador"
                          onClick={() =>
                            setAprovadores((l) => l.filter((x) => x.usuarioId !== a.usuarioId))
                          }
                        >
                          <X className="size-3.5" />
                        </button>
                      </li>
                    ))}
                </ul>
              ) : null}
              <SeletorUsuario
                valor={null}
                placeholder="Digite o nome para incluir um aprovador"
                onMudar={(id) => {
                  if (id && !aprovadores.some((a) => a.usuarioId === id))
                    setAprovadores((l) => [
                      ...l,
                      { usuarioId: id, ordem: Math.max(1, ...l.map((x) => x.ordem)) },
                    ]);
                }}
              />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onAbertoChange(false)} disabled={salvar.isPending}>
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
