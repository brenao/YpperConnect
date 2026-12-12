import { useEffect, useState, type HTMLAttributes } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Webhook as IconeWebhook,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmarExclusao } from "@/views/confirmar-exclusao";
import {
  ESCOPOS_API,
  ESCOPO_API_LABEL,
  EVENTOS_WEBHOOK,
  EVENTO_WEBHOOK_LABEL,
  urlWebhookValida,
  type ChaveApi,
  type EscopoApi,
  type EventoWebhook,
  type Webhook,
} from "@/models/integracoes";
import {
  criarChaveFn,
  excluirWebhookFn,
  listarChavesFn,
  listarWebhooksFn,
  revogarChaveFn,
  salvarWebhookFn,
  testarWebhookFn,
  trocarSegredoWebhookFn,
} from "@/services/integracoes.functions";
import { CLASSE_LINHA_EDITAVEL, linhaEditavel } from "@/lib/linha-editavel";
import { cn } from "@/lib/utils";

/**
 * Integrações: chaves da API pública e webhooks de saída. Só
 * administradores (o banco confere).
 */

function fmt(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function origem(): string {
  return typeof window === "undefined" ? "https://app.beagleone.com.br" : window.location.origin;
}

async function copiar(texto: string, rotulo = "Copiado") {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success(rotulo);
  } catch {
    toast.error("Não foi possível copiar. Selecione o texto e copie manualmente.");
  }
}

export function PainelIntegracoes() {
  return (
    <div className="space-y-8">
      <PainelChaves />
      <PainelWebhooks />
      <Documentacao />
    </div>
  );
}

// ------------------------------------------------------------------ chaves

function PainelChaves() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["api-chaves"], queryFn: () => listarChavesFn() });
  const [criando, setCriando] = useState(false);
  const [revogando, setRevogando] = useState<ChaveApi | null>(null);

  const revogar = useMutation({
    mutationFn: (id: string) => revogarChaveFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Chave revogada");
      setRevogando(null);
      void qc.invalidateQueries({ queryKey: ["api-chaves"] });
    },
    onError: (e: Error) => toast.error("Não foi possível revogar", { description: e.message }),
  });

  const chaves = q.data ?? [];

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <KeyRound className="size-4" /> Chaves de API
          </h2>
          <p className="text-xs text-muted-foreground">
            Para outros sistemas abrirem e consultarem chamados e ativos. A chave age em seu nome,
            com as permissões escolhidas.
          </p>
        </div>
        <Button size="sm" className="gap-1.5" onClick={() => setCriando(true)}>
          <Plus className="size-4" /> Nova chave
        </Button>
      </div>

      {q.isPending ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : chaves.length === 0 ? (
        <p className="panel p-4 text-sm text-muted-foreground">Nenhuma chave criada.</p>
      ) : (
        <div className="panel divide-y divide-border">
          {chaves.map((k) => (
            <div key={k.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {k.nome}{" "}
                  <span className="font-mono text-xs text-muted-foreground">{k.prefixo}…</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {k.escopos.map((e) => ESCOPO_API_LABEL[e]).join(" · ")} · criada {fmt(k.criadoEm)}{" "}
                  · último uso {fmt(k.ultimoUsoEm)}
                </p>
              </div>
              {k.revogadaEm ? (
                <Badge variant="outline" className="text-[10px] text-muted-foreground">
                  Revogada em {fmt(k.revogadaEm)}
                </Badge>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  className="gap-1.5 text-muted-foreground"
                  onClick={() => setRevogando(k)}
                >
                  <Trash2 className="size-3.5" /> Revogar
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <DialogoNovaChave aberto={criando} onFechar={() => setCriando(false)} />

      <ConfirmarExclusao
        aberto={revogando !== null}
        onAbertoChange={(v) => (v ? undefined : setRevogando(null))}
        nome={revogando?.nome ?? ""}
        explicacao="A chave para de funcionar na hora e não pode ser reativada. Os sistemas que a usam precisarão de uma chave nova."
        excluindo={revogar.isPending}
        onConfirmar={() => revogando && revogar.mutate(revogando.id)}
      />
    </section>
  );
}

function DialogoNovaChave({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [escopos, setEscopos] = useState<EscopoApi[]>(["chamados:ler"]);
  const [chave, setChave] = useState<string | null>(null);

  useEffect(() => {
    if (aberto) {
      setNome("");
      setEscopos(["chamados:ler"]);
      setChave(null);
    }
  }, [aberto]);

  const criar = useMutation({
    mutationFn: () => criarChaveFn({ data: { nome, escopos } }),
    onSuccess: (r) => {
      setChave(r.chave);
      void qc.invalidateQueries({ queryKey: ["api-chaves"] });
    },
    onError: (e: Error) => toast.error("Não foi possível criar", { description: e.message }),
  });

  return (
    <Dialog open={aberto} onOpenChange={(o) => (o ? undefined : onFechar())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{chave ? "Chave criada" : "Nova chave de API"}</DialogTitle>
          <DialogDescription>
            {chave
              ? "Copie agora: a chave não aparece de novo. Guarde num cofre de senhas ou na configuração do sistema que vai usá-la."
              : "Dê um nome que diga qual sistema vai usar a chave."}
          </DialogDescription>
        </DialogHeader>
        {chave ? (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 p-3">
            <code className="min-w-0 flex-1 break-all font-mono text-xs">{chave}</code>
            <Button size="icon" variant="ghost" onClick={() => copiar(chave, "Chave copiada")}>
              <Copy className="size-4" />
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="chave-nome">Nome</Label>
              <Input
                id="chave-nome"
                value={nome}
                maxLength={80}
                placeholder="Ex.: ERP, monitoramento Zabbix"
                onChange={(e) => setNome(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Permissões</Label>
              {ESCOPOS_API.map((e) => (
                <label key={e} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={escopos.includes(e)}
                    onCheckedChange={(v) =>
                      setEscopos((x) => (v === true ? [...x, e] : x.filter((y) => y !== e)))
                    }
                  />
                  {ESCOPO_API_LABEL[e]}
                </label>
              ))}
            </div>
          </div>
        )}
        <DialogFooter>
          {chave ? (
            <Button onClick={onFechar}>
              <Check className="size-4" /> Já copiei
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={onFechar}>
                Cancelar
              </Button>
              <Button
                disabled={criar.isPending || nome.trim().length < 2 || escopos.length === 0}
                onClick={() => criar.mutate()}
              >
                {criar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                Criar chave
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ webhooks

function PainelWebhooks() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["webhooks"], queryFn: () => listarWebhooksFn() });
  const [editando, setEditando] = useState<Webhook | null>(null);
  const [criando, setCriando] = useState(false);
  const [excluindo, setExcluindo] = useState<Webhook | null>(null);

  const atualizar = () => void qc.invalidateQueries({ queryKey: ["webhooks"] });

  const testar = useMutation({
    mutationFn: (id: string) => testarWebhookFn({ data: { id } }),
    onSuccess: (r) => {
      if (r.erro) toast.error("O sistema não respondeu com sucesso", { description: r.erro });
      else toast.success(`Teste entregue (HTTP ${r.status})`);
      atualizar();
    },
    onError: (e: Error) => toast.error("Não foi possível testar", { description: e.message }),
  });

  const excluir = useMutation({
    mutationFn: (id: string) => excluirWebhookFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Webhook removido");
      setExcluindo(null);
      atualizar();
    },
    onError: (e: Error) => toast.error("Não foi possível remover", { description: e.message }),
  });

  const webhooks = q.data?.webhooks ?? [];
  const entregas = q.data?.entregas ?? [];
  const nomeDe = new Map(webhooks.map((w) => [w.id, w.nome]));

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <IconeWebhook className="size-4" /> Webhooks
          </h2>
          <p className="text-xs text-muted-foreground">
            O BeagleOne avisa outro sistema (POST com JSON assinado) quando algo acontece.
          </p>
        </div>
        <Button size="sm" className="gap-1.5" onClick={() => setCriando(true)}>
          <Plus className="size-4" /> Novo webhook
        </Button>
      </div>

      {q.isPending ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : webhooks.length === 0 ? (
        <p className="panel p-4 text-sm text-muted-foreground">Nenhum webhook cadastrado.</p>
      ) : (
        <div className="panel divide-y divide-border">
          {webhooks.map((w) => (
            <div
              key={w.id}
              {...(linhaEditavel(true) as unknown as HTMLAttributes<HTMLDivElement>)}
              className={cn(
                "flex flex-wrap items-center gap-3 px-4 py-3 text-sm",
                CLASSE_LINHA_EDITAVEL,
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-medium">
                  {w.nome}
                  {!w.ativo ? (
                    <Badge variant="outline" className="text-[10px] text-muted-foreground">
                      Pausado
                    </Badge>
                  ) : w.falhasSeguidas > 0 ? (
                    <Badge
                      variant="outline"
                      className="border-destructive/40 text-[10px] text-destructive"
                    >
                      {w.falhasSeguidas} falha(s) seguida(s)
                    </Badge>
                  ) : null}
                </p>
                <p className="truncate font-mono text-xs text-muted-foreground">{w.url}</p>
                <p className="text-xs text-muted-foreground">
                  {w.eventos.length} evento(s) · último envio {fmt(w.ultimoEnvioEm)}
                  {w.ultimoStatus ? ` (HTTP ${w.ultimoStatus})` : ""}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={testar.isPending}
                onClick={() => testar.mutate(w.id)}
              >
                {testar.isPending && testar.variables === w.id ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5" />
                )}
                Testar
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="size-8"
                title="Editar"
                data-editar
                onClick={() => setEditando(w)}
              >
                <Pencil className="size-4 text-muted-foreground" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="size-8"
                aria-label={`Remover ${w.nome}`}
                onClick={() => setExcluindo(w)}
              >
                <Trash2 className="size-4 text-muted-foreground" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {entregas.length ? (
        <details className="panel p-4 text-sm">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
            Últimas entregas ({entregas.length})
          </summary>
          <ul className="mt-3 divide-y divide-border text-xs">
            {entregas.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 py-1.5">
                <span className="w-28 font-mono text-muted-foreground">{fmt(e.criadoEm)}</span>
                <span className="w-36 truncate">{nomeDe.get(e.webhookId) ?? "—"}</span>
                <span className="font-mono">{e.evento}</span>
                <span
                  className={cn(
                    "ml-auto",
                    e.status === "enviado"
                      ? "text-success"
                      : e.status === "erro"
                        ? "text-destructive"
                        : "text-muted-foreground",
                  )}
                >
                  {e.status === "enviado"
                    ? `entregue${e.respostaStatus ? ` · HTTP ${e.respostaStatus}` : ""}`
                    : e.status === "erro"
                      ? `falhou (${e.tentativas}x) · ${e.erro ?? ""}`
                      : "pendente"}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <DialogoWebhook
        aberto={criando || editando !== null}
        webhook={editando}
        onFechar={() => {
          setCriando(false);
          setEditando(null);
        }}
      />

      <ConfirmarExclusao
        aberto={excluindo !== null}
        onAbertoChange={(v) => (v ? undefined : setExcluindo(null))}
        nome={excluindo?.nome ?? ""}
        explicacao="O sistema deixa de receber os avisos. O histórico de entregas deste webhook também é apagado."
        excluindo={excluir.isPending}
        onConfirmar={() => excluindo && excluir.mutate(excluindo.id)}
      />
    </section>
  );
}

function DialogoWebhook({
  aberto,
  webhook,
  onFechar,
}: {
  aberto: boolean;
  webhook: Webhook | null;
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const [nome, setNome] = useState("");
  const [url, setUrl] = useState("");
  const [eventos, setEventos] = useState<EventoWebhook[]>([]);
  const [ativo, setAtivo] = useState(true);
  const [mostrarSegredo, setMostrarSegredo] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setNome(webhook?.nome ?? "");
    setUrl(webhook?.url ?? "");
    setEventos(webhook?.eventos ?? ["chamado.criado", "chamado.resolvido"]);
    setAtivo(webhook?.ativo ?? true);
    setMostrarSegredo(false);
  }, [aberto, webhook]);

  const salvar = useMutation({
    mutationFn: () =>
      salvarWebhookFn({ data: { id: webhook?.id ?? null, nome, url, eventos, ativo } }),
    onSuccess: () => {
      toast.success(webhook ? "Webhook atualizado" : "Webhook criado");
      void qc.invalidateQueries({ queryKey: ["webhooks"] });
      onFechar();
    },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  const trocar = useMutation({
    mutationFn: () => trocarSegredoWebhookFn({ data: { id: webhook!.id } }),
    onSuccess: () => {
      toast.success("Segredo trocado. Atualize o sistema que recebe os avisos.");
      void qc.invalidateQueries({ queryKey: ["webhooks"] });
      onFechar();
    },
    onError: (e: Error) => toast.error("Não foi possível trocar", { description: e.message }),
  });

  const urlOk = urlWebhookValida(url);

  return (
    <Dialog open={aberto} onOpenChange={(o) => (o ? undefined : onFechar())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{webhook ? "Editar webhook" : "Novo webhook"}</DialogTitle>
          <DialogDescription>
            O endereço precisa aceitar POST em https. O segredo é criado pelo BeagleOne e serve para
            o seu sistema conferir que o aviso veio daqui.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="wh-nome">Nome</Label>
            <Input
              id="wh-nome"
              value={nome}
              maxLength={80}
              onChange={(e) => setNome(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="wh-url">Endereço (URL)</Label>
            <Input
              id="wh-url"
              value={url}
              maxLength={1000}
              placeholder="https://sistema.suaempresa.com.br/webhooks/beagleone"
              onChange={(e) => setUrl(e.target.value)}
            />
            {url && !urlOk ? (
              <p className="text-[11px] text-destructive">Use um endereço https completo.</p>
            ) : null}
          </div>
          <div className="space-y-2">
            <Label>Eventos</Label>
            {EVENTOS_WEBHOOK.map((e) => (
              <label key={e} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={eventos.includes(e)}
                  onCheckedChange={(v) =>
                    setEventos((x) => (v === true ? [...x, e] : x.filter((y) => y !== e)))
                  }
                />
                {EVENTO_WEBHOOK_LABEL[e]}
                <span className="font-mono text-[10px] text-muted-foreground">{e}</span>
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={ativo} onCheckedChange={setAtivo} /> Ativo
          </label>

          {webhook ? (
            <div className="space-y-1">
              <Label>Segredo de assinatura</Label>
              <div className="flex items-center gap-1.5">
                <code className="min-w-0 flex-1 truncate rounded border border-border bg-muted/40 px-2 py-1.5 font-mono text-xs">
                  {mostrarSegredo ? webhook.segredo : "whsec_••••••••••••••••••••"}
                </code>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  aria-label={mostrarSegredo ? "Esconder" : "Mostrar"}
                  onClick={() => setMostrarSegredo((v) => !v)}
                >
                  {mostrarSegredo ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  aria-label="Copiar segredo"
                  onClick={() => copiar(webhook.segredo, "Segredo copiado")}
                >
                  <Copy className="size-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  aria-label="Trocar segredo"
                  disabled={trocar.isPending}
                  onClick={() => trocar.mutate()}
                >
                  <RefreshCw className="size-4" />
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Depois de salvar, abra o webhook para copiar o segredo.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            disabled={salvar.isPending || nome.trim().length < 2 || !urlOk || eventos.length === 0}
            onClick={() => salvar.mutate()}
          >
            {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ docs

function Bloco({ children }: { children: string }) {
  return (
    <div className="group relative">
      <pre className="overflow-x-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed">
        {children}
      </pre>
      <Button
        size="icon"
        variant="ghost"
        className="absolute right-1 top-1 size-7 opacity-0 group-hover:opacity-100"
        aria-label="Copiar"
        onClick={() => copiar(children)}
      >
        <Copy className="size-3.5" />
      </Button>
    </div>
  );
}

function Documentacao() {
  const base = `${origem()}/api/v1`;
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold">Como usar</h2>
      <div className="panel space-y-4 p-4 text-sm">
        <div className="space-y-1.5">
          <p className="font-medium">API</p>
          <ul className="space-y-0.5 font-mono text-xs text-muted-foreground">
            <li>GET {base}/chamados?status=novo,em_andamento&atualizadoDesde=2026-12-01</li>
            <li>GET {base}/chamados/INC-1042</li>
            <li>POST {base}/chamados</li>
            <li>POST {base}/chamados/INC-1042/comentarios</li>
            <li>GET {base}/ativos?tipo=hardware</li>
          </ul>
          <p className="text-xs text-muted-foreground">Abrir um chamado:</p>
          <Bloco>{`curl -X POST ${base}/chamados \\
  -H "Authorization: Bearer bo_SUA_CHAVE" \\
  -H "Content-Type: application/json" \\
  -d '{"titulo":"Servidor de arquivos fora do ar","descricao":"Alerta do monitoramento","impacto":"alto","urgencia":"alta","solicitanteEmail":"pessoa@suaempresa.com.br"}'`}</Bloco>
          <p className="text-[11px] text-muted-foreground">
            tipo: incidente ou requisicao · impacto: alto, medio, baixo · urgencia: alta, media,
            baixa · sistemaId (opcional) direciona para a equipe do sistema. Limite: 120 chamadas
            por minuto por chave (acima disso, HTTP 429).
          </p>
        </div>
        <div className="space-y-1.5">
          <p className="font-medium">Webhooks</p>
          <p className="text-xs text-muted-foreground">
            Cada aviso é um POST com JSON <code>{`{ id, evento, criadoEm, dados }`}</code> e os
            cabeçalhos <code>X-BeagleOne-Evento</code>, <code>X-BeagleOne-Timestamp</code> e{" "}
            <code>X-BeagleOne-Assinatura</code> (sha256=HMAC do texto "timestamp.corpo" com o
            segredo). Responda com 2xx em até 8 segundos; o que falhar é reenviado uma vez por dia,
            até 5 tentativas.
          </p>
          <Bloco>{`// Node.js: conferir a assinatura
import { createHmac, timingSafeEqual } from "node:crypto";
const esperado = "sha256=" + createHmac("sha256", SEGREDO)
  .update(req.headers["x-beagleone-timestamp"] + "." + corpoBruto).digest("hex");
const ok = timingSafeEqual(Buffer.from(esperado), Buffer.from(req.headers["x-beagleone-assinatura"]));`}</Bloco>
        </div>
      </div>
    </section>
  );
}
