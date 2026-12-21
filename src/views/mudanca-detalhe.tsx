import { useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Link2,
  Paperclip,
  Loader2,
  Pencil,
  Play,
  Send,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { STATUS_LABEL, type TicketStatus } from "@/models/itsm-types";
import {
  EVENTO_MUDANCA_LABEL,
  IMPACTO_MUDANCA_LABEL,
  RISCO_MUDANCA_LABEL,
  STATUS_MUDANCA_COR,
  STATUS_MUDANCA_LABEL,
  TIPO_MUDANCA_LABEL,
  cancelavel,
  editavel,
  fmtData,
  fmtTamanho,
  nivelAtual,
  PLANO_MUDANCA_LABEL,
  TAMANHO_MAXIMO_ANEXO,
  type AnexoMudanca,
  type Mudanca,
  type PlanoMudanca,
} from "@/models/mudancas";
import {
  cancelarMudancaFn,
  concluirMudancaFn,
  decidirMudancaFn,
  desvincularChamadoMudancaFn,
  detalheMudancaFn,
  enviarMudancaFn,
  iniciarMudancaFn,
  vincularChamadoMudancaFn,
  desvincularProjetoMudancaFn,
  excluirAnexoMudancaFn,
  linkAnexoMudancaFn,
  listarProjetosParaMudancaFn,
  prepararAnexoMudancaFn,
  registrarAnexoMudancaFn,
  vincularProjetoMudancaFn,
} from "@/services/mudancas.functions";
import { cn } from "@/lib/utils";
import { AtivosVinculados } from "@/views/ativos-vinculados";

export function SeloStatusMudanca({ status }: { status: Mudanca["status"] }) {
  return (
    <Badge variant="outline" className={cn("text-[10px]", STATUS_MUDANCA_COR[status])}>
      {STATUS_MUDANCA_LABEL[status]}
    </Badge>
  );
}

type Pedido = { tipo: "rejeitar" } | { tipo: "concluir"; sucesso: boolean } | { tipo: "cancelar" };

export function DetalheMudancaSheet({
  mudanca: m,
  conflitos,
  nomes,
  sistemasNomes,
  equipeNome,
  meuId,
  isTi,
  onFechar,
  onEditar,
}: {
  mudanca: Mudanca | null;
  conflitos: Mudanca[];
  nomes: Map<string, string>;
  sistemasNomes: string[];
  equipeNome: string | null;
  meuId: string | null;
  isTi: boolean;
  onFechar: () => void;
  onEditar: () => void;
}) {
  const qc = useQueryClient();
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [codigo, setCodigo] = useState("");

  const detalhe = useQuery({
    queryKey: ["mudanca", m?.id],
    queryFn: () => detalheMudancaFn({ data: { id: m!.id } }),
    enabled: !!m,
  });

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["mudancas"] });
    qc.invalidateQueries({ queryKey: ["mudanca", m?.id] });
  };
  const erro = (titulo: string) => (e: Error) => toast.error(titulo, { description: e.message });

  const enviar = useMutation({
    mutationFn: () => enviarMudancaFn({ data: { id: m!.id } }),
    onSuccess: (r) => {
      atualizar();
      toast.success(
        r.status === "aprovada"
          ? "Mudança padrão: já está aprovada"
          : "Enviada. Os aprovadores foram avisados por e-mail.",
      );
    },
    onError: erro("Não foi possível enviar"),
  });
  const aprovar = useMutation({
    mutationFn: () => decidirMudancaFn({ data: { id: m!.id, aprovar: true, comentario: null } }),
    onSuccess: (r) => {
      atualizar();
      toast.success(r.status === "aprovada" ? "Mudança aprovada" : "Voto registrado");
    },
    onError: erro("Não foi possível aprovar"),
  });
  const iniciar = useMutation({
    mutationFn: () => iniciarMudancaFn({ data: { id: m!.id } }),
    onSuccess: () => {
      atualizar();
      toast.success("Execução iniciada");
    },
    onError: erro("Não foi possível iniciar"),
  });
  const vincular = useMutation({
    mutationFn: () => vincularChamadoMudancaFn({ data: { id: m!.id, codigo } }),
    onSuccess: () => {
      setCodigo("");
      atualizar();
    },
    onError: erro("Não foi possível vincular"),
  });
  const desvincular = useMutation({
    mutationFn: (chamadoId: string) =>
      desvincularChamadoMudancaFn({ data: { id: m!.id, chamadoId } }),
    onSuccess: atualizar,
    onError: erro("Não foi possível desvincular"),
  });

  const projetos = useQuery({
    queryKey: ["mudanca-projetos"],
    queryFn: () => listarProjetosParaMudancaFn(),
    enabled: !!m && isTi,
  });
  const vincularProjeto = useMutation({
    mutationFn: (projetoId: string) => vincularProjetoMudancaFn({ data: { id: m!.id, projetoId } }),
    onSuccess: atualizar,
    onError: erro("Não foi possível ligar a demanda"),
  });
  const desvincularProjeto = useMutation({
    mutationFn: (projetoId: string) =>
      desvincularProjetoMudancaFn({ data: { id: m!.id, projetoId } }),
    onSuccess: atualizar,
    onError: erro("Não foi possível desligar a demanda"),
  });

  const meuVoto = m?.aprovadores.find((a) => a.usuarioId === meuId);
  const nivel = m ? nivelAtual(m.aprovadores) : null;
  const souAprovadorPendente =
    m?.status === "em_aprovacao" && meuVoto?.decisao === "pendente" && meuVoto.ordem === nivel;
  const aguardoNivelAnterior =
    m?.status === "em_aprovacao" &&
    meuVoto?.decisao === "pendente" &&
    nivel !== null &&
    meuVoto.ordem > nivel;
  const niveis = m ? [...new Set(m.aprovadores.map((a) => a.ordem))].sort((a, b) => a - b) : [];
  const podeAnexar = !!m && isTi && editavel(m.status);
  const anexosDe = (plano: PlanoMudanca) =>
    (detalhe.data?.anexos ?? []).filter((a) => a.plano === plano);
  const ocupado = enviar.isPending || aprovar.isPending || iniciar.isPending;

  return (
    <Sheet open={!!m} onOpenChange={(o) => (o ? null : onFechar())}>
      <SheetContent className="w-full overflow-y-auto sm:w-[85vw] sm:max-w-none lg:w-[60vw] 2xl:w-[50vw]">
        {m ? (
          <>
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{m.codigo}</span>
                <SeloStatusMudanca status={m.status} />
                <Badge variant="outline" className="text-[10px]">
                  {TIPO_MUDANCA_LABEL[m.tipo]}
                </Badge>
              </div>
              <SheetTitle className="text-left">{m.titulo}</SheetTitle>
              <SheetDescription className="text-left">
                Registrada por {nomes.get(m.solicitanteId) ?? "—"} em {fmtData(m.criadoEm)}
              </SheetDescription>
            </SheetHeader>

            <div className="mt-4 space-y-5 text-sm">
              {/* ------------------------------------------------ ações */}
              <div className="flex flex-wrap gap-2">
                {souAprovadorPendente ? (
                  <>
                    <Button
                      size="sm"
                      className="gap-1.5"
                      disabled={ocupado}
                      onClick={() => aprovar.mutate()}
                    >
                      <Check className="size-4" /> Aprovar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      disabled={ocupado}
                      onClick={() => setPedido({ tipo: "rejeitar" })}
                    >
                      <X className="size-4" /> Rejeitar
                    </Button>
                  </>
                ) : null}
                {aguardoNivelAnterior ? (
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Clock className="size-3.5" /> Você vota depois que o nível {nivel} aprovar.
                  </p>
                ) : null}
                {isTi && editavel(m.status) ? (
                  <>
                    <Button
                      size="sm"
                      className="gap-1.5"
                      disabled={ocupado}
                      onClick={() => enviar.mutate()}
                    >
                      {enviar.isPending ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Send className="size-4" />
                      )}
                      {m.tipo === "padrao" ? "Aprovar (padrão)" : "Enviar para aprovação"}
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={onEditar}>
                      <Pencil className="size-4" /> Editar
                    </Button>
                  </>
                ) : null}
                {isTi && m.status === "aprovada" ? (
                  <Button
                    size="sm"
                    className="gap-1.5"
                    disabled={ocupado}
                    onClick={() => iniciar.mutate()}
                  >
                    <Play className="size-4" /> Iniciar execução
                  </Button>
                ) : null}
                {isTi && m.status === "em_execucao" ? (
                  <>
                    <Button
                      size="sm"
                      className="gap-1.5"
                      onClick={() => setPedido({ tipo: "concluir", sucesso: true })}
                    >
                      <CheckCircle2 className="size-4" /> Concluir com sucesso
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() => setPedido({ tipo: "concluir", sucesso: false })}
                    >
                      <XCircle className="size-4" /> Registrar falha
                    </Button>
                  </>
                ) : null}
                {isTi && cancelavel(m.status) ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-1.5 text-muted-foreground"
                    onClick={() => setPedido({ tipo: "cancelar" })}
                  >
                    <Ban className="size-4" /> Cancelar mudança
                  </Button>
                ) : null}
              </div>

              {conflitos.length ? (
                <div className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
                  <AlertTriangle className="size-4 shrink-0 text-warning" />
                  <div>
                    <p className="font-medium text-foreground">Janela em conflito</p>
                    <p className="text-muted-foreground">
                      Nos mesmos sistemas e no mesmo horário:{" "}
                      {conflitos
                        .map((c) => `${c.codigo} (${STATUS_MUDANCA_LABEL[c.status]})`)
                        .join(", ")}
                      .
                    </p>
                  </div>
                </div>
              ) : null}

              {/* ------------------------------------------------ dados */}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                <Dado rotulo="Risco">{RISCO_MUDANCA_LABEL[m.risco]}</Dado>
                <Dado rotulo="Impacto">{IMPACTO_MUDANCA_LABEL[m.impacto]}</Dado>
                <Dado rotulo={sistemasNomes.length > 1 ? "Sistemas" : "Sistema"}>
                  {sistemasNomes.length ? sistemasNomes.join(", ") : "—"}
                </Dado>
                <Dado rotulo="Equipe">{equipeNome ?? "—"}</Dado>
                <Dado rotulo="Responsável">
                  {m.responsavelId ? (nomes.get(m.responsavelId) ?? "—") : "—"}
                </Dado>
                <Dado rotulo="Janela prevista">
                  {fmtData(m.inicioPrevisto)}
                  <span className="block text-muted-foreground">até {fmtData(m.fimPrevisto)}</span>
                </Dado>
                {m.inicioReal ? (
                  <Dado rotulo="Execução real">
                    {fmtData(m.inicioReal)}
                    <span className="block text-muted-foreground">até {fmtData(m.fimReal)}</span>
                  </Dado>
                ) : null}
              </dl>

              <Bloco titulo="O que muda e por quê" texto={m.descricao} />
              {(
                [
                  ["implantacao", m.planoImplantacao],
                  ["teste", m.planoTeste],
                  ["retorno", m.planoRetorno],
                ] as [PlanoMudanca, string | null][]
              ).map(([plano, texto]) => (
                <BlocoPlano
                  key={plano}
                  mudancaId={m.id}
                  plano={plano}
                  texto={texto}
                  anexos={anexosDe(plano)}
                  podeAnexar={podeAnexar}
                  onMudou={atualizar}
                />
              ))}
              {m.resultado ? (
                <Bloco titulo="Resultado (revisão pós-implantação)" texto={m.resultado} />
              ) : null}

              {/* ------------------------------------------- aprovadores */}
              {m.tipo !== "padrao" ? (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Aprovação em níveis{" "}
                    {m.tipo === "emergencial" ? "· basta uma aprovação" : "· todos aprovam"}
                  </h3>
                  {m.aprovadores.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nenhum aprovador escolhido.</p>
                  ) : (
                    <ol className="space-y-3">
                      {niveis.map((n) => (
                        <li key={n}>
                          <p className="mb-1 flex items-center gap-2 text-xs font-medium">
                            Nível {n}
                            {m.status === "em_aprovacao" && n === nivel ? (
                              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] text-primary">
                                votando agora
                              </span>
                            ) : null}
                          </p>
                          <ul className="space-y-1.5 border-l border-border pl-3">
                            {m.aprovadores
                              .filter((a) => a.ordem === n)
                              .map((a) => (
                                <li key={a.usuarioId} className="flex items-start gap-2">
                                  {a.decisao === "aprovada" ? (
                                    <CheckCircle2 className="mt-0.5 size-4 text-success" />
                                  ) : a.decisao === "rejeitada" ? (
                                    <XCircle className="mt-0.5 size-4 text-destructive" />
                                  ) : (
                                    <Clock className="mt-0.5 size-4 text-muted-foreground" />
                                  )}
                                  <div>
                                    <span>{nomes.get(a.usuarioId) ?? "—"}</span>
                                    <span className="ml-2 text-xs text-muted-foreground">
                                      {a.decisao === "pendente"
                                        ? m.status === "em_aprovacao"
                                          ? n === nivel
                                            ? "aguardando"
                                            : "na fila"
                                          : "—"
                                        : `${a.decisao === "aprovada" ? "aprovou" : "rejeitou"} em ${fmtData(a.decididoEm)}`}
                                    </span>
                                    {a.comentario ? (
                                      <p className="text-xs text-muted-foreground">
                                        “{a.comentario}”
                                      </p>
                                    ) : null}
                                  </div>
                                </li>
                              ))}
                          </ul>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              ) : null}

              {/* ---------------------------------------- chamados ligados */}
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Chamados ligados
                </h3>
                {(detalhe.data?.chamados.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Nenhum. Ligue o incidente, problema ou requisição que originou a mudança.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {detalhe.data!.chamados.map((c) => (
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
                        {isTi ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-6"
                            title="Desligar"
                            onClick={() => desvincular.mutate(c.id)}
                          >
                            <Trash2 className="size-3 text-muted-foreground" />
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
                {isTi ? (
                  <form
                    className="mt-2 flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (codigo.trim().length >= 3) vincular.mutate();
                    }}
                  >
                    <Input
                      value={codigo}
                      onChange={(e) => setCodigo(e.target.value)}
                      placeholder="Código do chamado, ex.: INC-1042"
                      className="h-8 max-w-56 font-mono text-xs"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      disabled={vincular.isPending || codigo.trim().length < 3}
                    >
                      <Link2 className="size-3.5" /> Ligar
                    </Button>
                  </form>
                ) : null}
              </section>

              {/* ---------------------------------------- demandas ligadas */}
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Demandas e projetos ligados
                </h3>
                {(detalhe.data?.projetos.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhum.</p>
                ) : (
                  <ul className="space-y-1">
                    {detalhe.data!.projetos.map((p) => (
                      <li key={p.id} className="flex items-center gap-2">
                        <Link
                          to="/projetos/$projectId"
                          params={{ projectId: p.id }}
                          className="min-w-0 flex-1 truncate text-primary hover:underline"
                        >
                          {p.nome}
                        </Link>
                        {isTi ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-6"
                            title="Desligar"
                            onClick={() => desvincularProjeto.mutate(p.id)}
                          >
                            <Trash2 className="size-3 text-muted-foreground" />
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
                {isTi ? (
                  <select
                    className="mt-2 h-8 w-full max-w-xs rounded-md border border-border bg-background px-2 text-xs"
                    value=""
                    aria-label="Ligar demanda ou projeto"
                    onChange={(e) => {
                      if (e.target.value) vincularProjeto.mutate(e.target.value);
                    }}
                  >
                    <option value="">Ligar demanda ou projeto…</option>
                    {(projetos.data ?? [])
                      .filter((p) => !detalhe.data?.projetos.some((x) => x.id === p.id))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nome}
                        </option>
                      ))}
                  </select>
                ) : null}
              </section>

              {/* ------------------------------------------ ativos afetados */}
              <AtivosVinculados
                alvo="mudanca"
                alvoId={m.id}
                editavel={!["concluida", "falhou", "cancelada"].includes(m.status)}
              />

              {/* ---------------------------------------------- histórico */}
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Histórico
                </h3>
                {detalhe.isPending ? (
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                ) : (
                  <ol className="space-y-2 border-l border-border pl-4">
                    {(detalhe.data?.historico ?? []).map((h) => (
                      <li key={h.id}>
                        <p>
                          <span className="font-medium">
                            {EVENTO_MUDANCA_LABEL[h.evento] ?? h.evento}
                          </span>
                          <span className="text-muted-foreground">
                            {" "}
                            · {h.autorId ? (nomes.get(h.autorId) ?? "—") : "sistema"} ·{" "}
                            {fmtData(h.criadoEm)}
                          </span>
                        </p>
                        {h.detalhe ? (
                          <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                            {h.detalhe}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>

            <DialogoTexto
              pedido={pedido}
              mudanca={m}
              onFechar={() => setPedido(null)}
              onFeito={atualizar}
            />
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** Plano (texto) com os arquivos anexados e o envio de novos. */
function BlocoPlano({
  mudancaId,
  plano,
  texto,
  anexos,
  podeAnexar,
  onMudou,
}: {
  mudancaId: string;
  plano: PlanoMudanca;
  texto: string | null;
  anexos: AnexoMudanca[];
  podeAnexar: boolean;
  onMudou: () => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [baixando, setBaixando] = useState<string | null>(null);
  const excluir = useMutation({
    mutationFn: (anexoId: string) => excluirAnexoMudancaFn({ data: { anexoId } }),
    onSuccess: onMudou,
    onError: (e: Error) => toast.error("Não foi possível excluir", { description: e.message }),
  });

  async function enviar(arquivos: FileList | null) {
    if (!arquivos?.length) return;
    setEnviando(true);
    try {
      for (const f of Array.from(arquivos)) {
        if (f.size > TAMANHO_MAXIMO_ANEXO) {
          toast.error(`${f.name}: o limite é de 25 MB por arquivo.`);
          continue;
        }
        const { caminho, url } = await prepararAnexoMudancaFn({
          data: { id: mudancaId, nome: f.name },
        });
        const r = await fetch(url, {
          method: "PUT",
          headers: { "content-type": f.type || "application/octet-stream", "x-upsert": "false" },
          body: f,
        });
        if (!r.ok) throw new Error(`Falha ao enviar ${f.name} (${r.status}).`);
        await registrarAnexoMudancaFn({
          data: {
            id: mudancaId,
            plano,
            nome: f.name,
            caminho,
            tamanho: f.size,
            tipoMime: f.type || null,
          },
        });
      }
      onMudou();
    } catch (e) {
      toast.error("Não foi possível anexar", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setEnviando(false);
    }
  }

  async function baixar(a: AnexoMudanca) {
    setBaixando(a.id);
    try {
      const { url } = await linkAnexoMudancaFn({ data: { anexoId: a.id } });
      window.open(url, "_blank", "noopener");
    } catch (e) {
      toast.error("Não foi possível abrir o arquivo", {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setBaixando(null);
    }
  }

  return (
    <section>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {PLANO_MUDANCA_LABEL[plano]}
      </h3>
      <p className="whitespace-pre-wrap">{texto?.trim() ? texto : "—"}</p>
      {anexos.length ? (
        <ul className="mt-2 space-y-1">
          {anexos.map((a) => (
            <li key={a.id} className="flex items-center gap-2 text-xs">
              <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
              <button
                type="button"
                className="min-w-0 truncate text-primary hover:underline"
                onClick={() => void baixar(a)}
                disabled={baixando === a.id}
              >
                {a.nome}
              </button>
              <span className="shrink-0 text-muted-foreground">{fmtTamanho(a.tamanho)}</span>
              {baixando === a.id ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Download className="size-3 text-muted-foreground" aria-hidden />
              )}
              {podeAnexar ? (
                <button
                  type="button"
                  className="ml-auto rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                  aria-label={`Excluir ${a.nome}`}
                  onClick={() => excluir.mutate(a.id)}
                >
                  <Trash2 className="size-3" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {podeAnexar ? (
        <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-dashed border-border px-2.5 py-1 text-xs text-muted-foreground hover:border-primary/60 hover:text-foreground">
          {enviando ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Paperclip className="size-3.5" />
          )}
          {enviando ? "Enviando..." : "Anexar arquivo"}
          <input
            type="file"
            multiple
            className="sr-only"
            disabled={enviando}
            onChange={(e) => {
              void enviar(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      ) : null}
    </section>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{rotulo}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function Bloco({ titulo, texto }: { titulo: string; texto: string | null }) {
  return (
    <section>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {titulo}
      </h3>
      {texto ? (
        <p className="whitespace-pre-wrap">{texto}</p>
      ) : (
        <p className="text-xs text-muted-foreground">Não preenchido.</p>
      )}
    </section>
  );
}

/** Rejeitar, concluir e cancelar: todos pedem um texto antes. */
function DialogoTexto({
  pedido,
  mudanca: m,
  onFechar,
  onFeito,
}: {
  pedido: Pedido | null;
  mudanca: Mudanca;
  onFechar: () => void;
  onFeito: () => void;
}) {
  const [texto, setTexto] = useState("");

  const conf = !pedido
    ? null
    : pedido.tipo === "rejeitar"
      ? {
          titulo: `Rejeitar ${m.codigo}`,
          descricao: "A mudança volta para quem registrou ajustar e reenviar.",
          rotulo: "Motivo da rejeição",
          botao: "Rejeitar",
        }
      : pedido.tipo === "concluir"
        ? {
            titulo: pedido.sucesso ? `Concluir ${m.codigo}` : `Registrar falha em ${m.codigo}`,
            descricao: pedido.sucesso
              ? "Revisão pós-implantação: o que foi feito e como ficou."
              : "O que deu errado e se o plano de retorno foi aplicado.",
            rotulo: "Resultado",
            botao: pedido.sucesso ? "Concluir" : "Registrar falha",
          }
        : {
            titulo: `Cancelar ${m.codigo}`,
            descricao: "A mudança sai da agenda e não pode mais ser executada.",
            rotulo: "Motivo do cancelamento",
            botao: "Cancelar mudança",
          };

  const salvar = useMutation({
    mutationFn: async () => {
      if (!pedido) return;
      if (pedido.tipo === "rejeitar")
        await decidirMudancaFn({ data: { id: m.id, aprovar: false, comentario: texto.trim() } });
      else if (pedido.tipo === "concluir")
        await concluirMudancaFn({
          data: { id: m.id, sucesso: pedido.sucesso, resultado: texto.trim() },
        });
      else await cancelarMudancaFn({ data: { id: m.id, motivo: texto.trim() } });
    },
    onSuccess: () => {
      onFeito();
      toast.success("Registrado");
      setTexto("");
      onFechar();
    },
    onError: (e: Error) => toast.error("Não foi possível registrar", { description: e.message }),
  });

  return (
    <Dialog open={!!pedido} onOpenChange={(o) => (o ? null : onFechar())}>
      <DialogContent className="sm:max-w-md">
        {conf ? (
          <>
            <DialogHeader>
              <DialogTitle>{conf.titulo}</DialogTitle>
              <DialogDescription>{conf.descricao}</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="mudanca-texto">
                {conf.rotulo} <span className="text-destructive">*</span>
              </Label>
              <Textarea
                id="mudanca-texto"
                rows={4}
                maxLength={2000}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={onFechar} disabled={salvar.isPending}>
                Voltar
              </Button>
              <Button
                onClick={() => salvar.mutate()}
                disabled={salvar.isPending || texto.trim().length < 3}
                variant={pedido?.tipo === "concluir" && pedido.sucesso ? "default" : "destructive"}
              >
                {salvar.isPending ? "Salvando..." : conf.botao}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
