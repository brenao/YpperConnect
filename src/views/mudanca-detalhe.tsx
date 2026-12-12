import { useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Link2,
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
  type Mudanca,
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
  sistemaNome,
  equipeNome,
  meuId,
  isTi,
  onFechar,
  onEditar,
}: {
  mudanca: Mudanca | null;
  conflitos: Mudanca[];
  nomes: Map<string, string>;
  sistemaNome: string | null;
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

  const meuVoto = m?.aprovadores.find((a) => a.usuarioId === meuId);
  const souAprovadorPendente = m?.status === "em_aprovacao" && meuVoto?.decisao === "pendente";
  const ocupado = enviar.isPending || aprovar.isPending || iniciar.isPending;

  return (
    <Sheet open={!!m} onOpenChange={(o) => (o ? null : onFechar())}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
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
                      No mesmo sistema e no mesmo horário:{" "}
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
                <Dado rotulo="Sistema">{sistemaNome ?? "—"}</Dado>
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
              <Bloco titulo="Plano de implantação" texto={m.planoImplantacao} />
              <Bloco titulo="Plano de retorno" texto={m.planoRetorno} />
              <Bloco titulo="Plano de testes" texto={m.planoTeste} />
              {m.resultado ? (
                <Bloco titulo="Resultado (revisão pós-implantação)" texto={m.resultado} />
              ) : null}

              {/* ------------------------------------------- aprovadores */}
              {m.tipo !== "padrao" ? (
                <section>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Aprovadores {m.tipo === "emergencial" ? "· basta um" : "· todos"}
                  </h3>
                  {m.aprovadores.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nenhum aprovador escolhido.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {m.aprovadores.map((a) => (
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
                                  ? "aguardando"
                                  : "—"
                                : `${a.decisao === "aprovada" ? "aprovou" : "rejeitou"} em ${fmtData(a.decididoEm)}`}
                            </span>
                            {a.comentario ? (
                              <p className="text-xs text-muted-foreground">“{a.comentario}”</p>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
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
