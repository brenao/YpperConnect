import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/views/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { sessaoFn } from "@/services/sessao.functions";
import { DialogLink } from "@/views/dialog-link";
import { documentoValido, formatarDocumento } from "@/lib/documento";
import {
  atualizarAfiliadoFn,
  definirCotaIaFn,
  situacaoIaEmpresaFn,
  metricasIaFn,
  listarFaixasFn,
  definirFaixasFn,
  agendarCancelamentoFn,
  atualizarAssinaturaFn,
  salvarParametrosFn,
  codigoAfiliadoEmUsoFn,
  criarAfiliadoFn,
  sugerirCodigoAfiliadoFn,
  marcarComissaoPagaFn,
  painelComercialFn,
} from "@/services/comercial.functions";
import type {
  Afiliado,
  LinhaAssinatura,
  ParametrosComerciais,
  Plano,
} from "@/repositories/comercial.repo";
import { CLASSE_LINHA_EDITAVEL, linhaEditavel } from "@/lib/linha-editavel";

type Aba = "assinaturas" | "afiliados" | "parametros";
const ABAS: Aba[] = ["assinaturas", "afiliados", "parametros"];

export const Route = createFileRoute("/plataforma/comercial")({
  head: () => ({ meta: [{ title: "Comercial · Plataforma · BeagleOne" }] }),
  // ?aba=afiliados abre direto em Afiliados (item próprio no menu Plataforma).
  validateSearch: (s: Record<string, unknown>): { aba?: Aba } =>
    ABAS.includes(s["aba"] as Aba) ? { aba: s["aba"] as Aba } : {},
  component: Comercial,
});

const reais = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const dataBr = (d: string | null) =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString("pt-BR") : "—";

const STATUS = ["teste", "ativa", "inadimplente", "somente_leitura", "suspensa", "cancelada"];
const STATUS_LABEL: Record<string, string> = {
  teste: "Teste",
  ativa: "Ativa",
  inadimplente: "Pagamento pendente",
  somente_leitura: "Somente leitura",
  suspensa: "Suspensa",
  cancelada: "Cancelada",
};

function Kpi({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="panel p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{valor}</p>
    </div>
  );
}

function erro(e: Error) {
  toast.error("Não foi possível concluir", { description: e.message });
}

function DialogAssinatura({
  linha,
  planos,
  onFechar,
}: {
  linha: LinhaAssinatura;
  planos: Plano[];
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    plano: linha.plano ?? planos[0]?.codigo ?? "",
    ciclo: linha.ciclo ?? "anual",
    usuarios: linha.usuariosContratados || 3,
    addonIa: linha.addonIa,
    status: linha.status ?? "ativa",
    cortesia: linha.cortesia,
    periodoFim: linha.periodoFim ?? "",
    afiliadoCodigo: linha.afiliadoCodigo ?? "",
  });
  const salvar = useMutation({
    mutationFn: () =>
      atualizarAssinaturaFn({
        data: {
          tenantId: linha.tenantId,
          plano: f.plano,
          ciclo: f.ciclo,
          usuarios: f.usuarios,
          addonIa: f.addonIa,
          status: f.status as never,
          cortesia: f.cortesia,
          periodoFim: f.periodoFim || null,
          afiliadoCodigo: f.afiliadoCodigo.trim() || null,
        },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["painel-comercial"] });
      toast.success("Assinatura atualizada");
      onFechar();
    },
    onError: erro,
  });
  const [confirmarCancelamento, setConfirmarCancelamento] = useState(false);
  const cancelar = useMutation({
    mutationFn: () => agendarCancelamentoFn({ data: { tenantId: linha.tenantId } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["painel-comercial"] });
      toast.success(`Cancelamento agendado. Acesso até ${dataBr(r.encerraEm)}.`);
      onFechar();
    },
    onError: erro,
  });

  return (
    <Dialog open onOpenChange={(v) => (v ? null : onFechar())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Assinatura · {linha.empresa}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Plano</Label>
            <Select value={f.plano} onValueChange={(v) => setF({ ...f, plano: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {planos.map((p) => (
                  <SelectItem key={p.codigo} value={p.codigo}>
                    {p.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Ciclo</Label>
            <Select
              value={f.ciclo}
              onValueChange={(v) => setF({ ...f, ciclo: v as "mensal" | "anual" })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="anual">Anual</SelectItem>
                <SelectItem value="mensal">Mensal</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Usuários pagantes</Label>
            <Input
              type="number"
              min={3}
              value={f.usuarios}
              onChange={(e) => setF({ ...f, usuarios: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={f.status} onValueChange={(v) => setF({ ...f, status: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Vigente até</Label>
            <Input
              type="date"
              value={f.periodoFim}
              onChange={(e) => setF({ ...f, periodoFim: e.target.value })}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Código do afiliado (opcional)</Label>
            <Input
              value={f.afiliadoCodigo}
              onChange={(e) => setF({ ...f, afiliadoCodigo: e.target.value.toUpperCase() })}
              placeholder="ex.: LUCIANA20"
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={f.addonIa} onCheckedChange={(v) => setF({ ...f, addonIa: v })} />
            Add-on IA (planos Essencial)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={f.cortesia} onCheckedChange={(v) => setF({ ...f, cortesia: v })} />
            Cortesia (sem cobrança)
          </label>
        </div>
        <CotaIa tenantId={linha.tenantId} />
        <div className="rounded-lg border border-border p-3 text-sm">
          {linha.encerraEm ? (
            <p className="text-muted-foreground">
              Cancelamento agendado. Acesso até <strong>{dataBr(linha.encerraEm)}</strong>; a
              assinatura é encerrada no dia seguinte.
            </p>
          ) : confirmarCancelamento ? (
            <div className="space-y-2">
              <p>
                O acesso continua até o fim do período já pago (no teste, encerra hoje) e as
                próximas cobranças são canceladas no Asaas. Confirma?
              </p>
              <div className="flex gap-2">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={cancelar.isPending}
                  onClick={() => cancelar.mutate()}
                >
                  {cancelar.isPending ? "Cancelando..." : "Sim, cancelar no fim do período"}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmarCancelamento(false)}>
                  Voltar
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-muted-foreground">Pedido de cancelamento do cliente</p>
              <Button variant="outline" size="sm" onClick={() => setConfirmarCancelamento(true)}>
                Cancelar no fim do período
              </Button>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>
            Fechar
          </Button>
          <Button disabled={salvar.isPending} onClick={() => salvar.mutate()}>
            {salvar.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Cota mensal de IA da empresa: uso no mês e ajuste pelo operador. */
function CotaIa({ tenantId }: { tenantId: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["situacao-ia", tenantId],
    queryFn: () => situacaoIaEmpresaFn({ data: { tenantId } }),
  });
  const m = useQuery({
    queryKey: ["metricas-ia", tenantId],
    queryFn: () => metricasIaFn({ data: { tenantId } }),
    retry: false,
  });
  const [cota, setCota] = useState<number | null>(null);
  const valor = cota ?? q.data?.cota ?? 0;
  const salvar = useMutation({
    mutationFn: () => definirCotaIaFn({ data: { tenantId, cota: valor } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["situacao-ia", tenantId] });
      setCota(null);
      toast.success("Cota de IA atualizada");
    },
    onError: erro,
  });
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-border p-3 text-sm">
      <div className="space-y-1">
        <Label htmlFor={`cota-ia-${tenantId}`}>Cota de IA por mês</Label>
        <Input
          id={`cota-ia-${tenantId}`}
          type="number"
          min={0}
          max={100000}
          className="h-8 w-32"
          value={valor}
          onChange={(e) => setCota(Math.max(0, Math.min(100000, Number(e.target.value) || 0)))}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {q.data
          ? `${q.data.usadas} de ${q.data.cota} usos neste mês · renova em ${q.data.renovaEm.split("-").reverse().join("/")}` +
            (m.data
              ? ` · custo estimado US$ ${m.data.custoUsd.toFixed(2)} (${(m.data.tokensEntrada + m.data.tokensSaida).toLocaleString("pt-BR")} tokens)`
              : "")
          : q.isError
            ? "Não foi possível ler o uso."
            : "Carregando uso..."}
      </p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={cota === null || cota === q.data?.cota || salvar.isPending}
        onClick={() => salvar.mutate()}
      >
        Salvar cota
      </Button>
    </div>
  );
}

function DialogAfiliado({
  descontoMax,
  onFechar,
  onLink,
}: {
  descontoMax: number;
  onFechar: () => void;
  onLink: (url: string, aviso: string) => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState<{
    codigo: string;
    nome: string;
    email: string;
    documento: string;
    tipo: "afiliado" | "parceiro";
    descontoPct: number;
  }>({
    codigo: "",
    nome: "",
    email: "",
    documento: "",
    tipo: "afiliado",
    descontoPct: Math.min(10, descontoMax),
  });
  // Enquanto a pessoa não digita o código, ele acompanha nome e tipo.
  const [codigoEditado, setCodigoEditado] = useState(false);
  const [codigoDigitado, setCodigoDigitado] = useState("");

  const gerar = useMutation({
    mutationFn: () =>
      sugerirCodigoAfiliadoFn({ data: { nome: f.nome, descontoPct: f.descontoPct } }),
    onSuccess: (r) => {
      setF((atual) => ({ ...atual, codigo: r.codigo }));
      setCodigoDigitado(r.codigo);
    },
    onError: erro,
  });

  // Sugestão automática ao preencher o nome ou mudar o desconto.
  useEffect(() => {
    if (codigoEditado || f.nome.trim().length < 2) return;
    const t = setTimeout(() => gerar.mutate(), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.nome, f.descontoPct, codigoEditado]);

  // Valida o código enquanto se digita (com pausa, para não consultar a cada tecla).
  const [codigoEstavel, setCodigoEstavel] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setCodigoEstavel(f.codigo), 350);
    return () => clearTimeout(t);
  }, [f.codigo]);
  const valido = /^[A-Z0-9-]{3,30}$/.test(f.codigo);
  const emUso = useQuery({
    queryKey: ["codigo-afiliado", codigoEstavel],
    queryFn: () => codigoAfiliadoEmUsoFn({ data: { codigo: codigoEstavel } }),
    enabled: valido && codigoEstavel === f.codigo,
  });
  const ocupado = emUso.data?.emUso === true;

  const criar = useMutation({
    mutationFn: () => criarAfiliadoFn({ data: f }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["painel-comercial"] });
      toast.success("Afiliado cadastrado");
      onFechar();
      const aviso = r.emailEnviado
        ? `Cupom e convite do portal enviados por e-mail para ${f.email.trim()}. Se preferir, copie o link abaixo.`
        : `Não foi possível enviar o e-mail agora. Envie este link a ${f.email.trim()}.`;
      if (r.link) onLink(r.link, aviso);
      else if (r.emailEnviado) toast.info(`Cupom enviado por e-mail para ${f.email.trim()}`);
    },
    onError: erro,
  });

  return (
    <Dialog open onOpenChange={(v) => (v ? null : onFechar())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Novo afiliado</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Nome</Label>
            <Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>E-mail</Label>
            <Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>CPF ou CNPJ</Label>
            <Input
              inputMode="numeric"
              value={f.documento}
              onChange={(e) => setF({ ...f, documento: formatarDocumento(e.target.value) })}
            />
            {f.documento && !documentoValido(f.documento) ? (
              <p className="text-xs text-destructive">CPF ou CNPJ inválido.</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Impede que o afiliado compre com o próprio cupom.
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Tipo</Label>
            <Select
              value={f.tipo}
              onValueChange={(v) => setF({ ...f, tipo: v as "afiliado" | "parceiro" })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="afiliado">Afiliado · 20% por 12 meses</SelectItem>
                <SelectItem value="parceiro">Parceiro implantador · 30% por 12 meses</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Desconto para o cliente (%)</Label>
            <Input
              type="number"
              min={0}
              max={descontoMax}
              value={f.descontoPct}
              onChange={(e) =>
                setF({
                  ...f,
                  descontoPct: Math.min(
                    descontoMax,
                    Math.max(0, Math.round(Number(e.target.value) || 0)),
                  ),
                })
              }
            />
            <p className="text-xs text-muted-foreground">
              Quem usar o cupom paga a assinatura com este desconto (até {descontoMax}%, conforme os
              parâmetros). A comissão do afiliado é calculada sobre o valor com desconto.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>Cupom (o cliente informa na compra)</Label>
            <div className="flex gap-2">
              <Input
                className="font-mono uppercase"
                value={f.codigo}
                onChange={(e) => {
                  const v = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
                  setCodigoEditado(v !== "" && v !== codigoDigitado);
                  setF({ ...f, codigo: v });
                }}
                placeholder="LUCIANA20"
              />
              <Button
                type="button"
                variant="outline"
                disabled={gerar.isPending || f.nome.trim().length < 2}
                onClick={() => {
                  setCodigoEditado(false);
                  gerar.mutate();
                }}
              >
                {gerar.isPending ? "Gerando..." : "Gerar código"}
              </Button>
            </div>
            {f.codigo && !valido ? (
              <p className="text-xs text-destructive">
                3 a 30 caracteres: letras, números e hífen.
              </p>
            ) : ocupado ? (
              <p className="text-xs text-destructive">
                {f.codigo} já está em uso. Clique em Gerar código ou digite outro.
              </p>
            ) : valido && emUso.data?.emUso === false ? (
              <p className="text-xs text-success">{f.codigo} está disponível.</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Padrão: primeiro nome + desconto (ex.: LUCIANA20 = 20% de desconto).
              </p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            disabled={
              criar.isPending ||
              !valido ||
              ocupado ||
              emUso.isFetching ||
              !documentoValido(f.documento)
            }
            onClick={() => criar.mutate()}
          >
            Cadastrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DialogEditarAfiliado({
  afiliado,
  descontoMax,
  onFechar,
}: {
  afiliado: Afiliado;
  descontoMax: number;
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const [descontoPct, setDescontoPct] = useState(afiliado.descontoPct);
  const [ativo, setAtivo] = useState(afiliado.ativo);
  const [documento, setDocumento] = useState(formatarDocumento(afiliado.documento ?? ""));
  const documentoOk = documento === "" || documentoValido(documento);
  const salvar = useMutation({
    mutationFn: () =>
      atualizarAfiliadoFn({ data: { id: afiliado.id, descontoPct, ativo, documento } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["painel-comercial"] });
      toast.success("Afiliado atualizado");
      onFechar();
    },
    onError: erro,
  });
  return (
    <Dialog open onOpenChange={(v) => (v ? null : onFechar())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {afiliado.nome} · <span className="font-mono">{afiliado.codigo}</span>
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Desconto para o cliente (%)</Label>
            <Input
              type="number"
              min={0}
              max={descontoMax}
              value={descontoPct}
              onChange={(e) =>
                setDescontoPct(
                  Math.min(descontoMax, Math.max(0, Math.round(Number(e.target.value) || 0))),
                )
              }
            />
            <p className="text-xs text-muted-foreground">
              Vale para as próximas vendas. O código não muda, porque já foi divulgado; se ele traz
              o número do desconto antigo, considere cadastrar um novo.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>CPF ou CNPJ</Label>
            <Input
              inputMode="numeric"
              value={documento}
              onChange={(e) => setDocumento(formatarDocumento(e.target.value))}
            />
            {!documentoOk ? (
              <p className="text-xs text-destructive">CPF ou CNPJ inválido.</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Impede que o afiliado compre com o próprio cupom. Vendas já feitas para o mesmo
                documento deixam de gerar comissão.
              </p>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={ativo} onCheckedChange={setAtivo} />
            Ativo (inativo: o cupom deixa de valer e o split é retirado na próxima sincronização)
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={salvar.isPending || !documentoOk} onClick={() => salvar.mutate()}>
            {salvar.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CampoNumero({
  label,
  ajuda,
  valor,
  onChange,
  min,
  max,
  sufixo,
}: {
  label: string;
  ajuda: string;
  valor: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  sufixo: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          min={min}
          max={max}
          className="w-28"
          value={valor}
          onChange={(e) => onChange(Math.round(Number(e.target.value) || 0))}
        />
        <span className="text-sm text-muted-foreground">{sufixo}</span>
      </div>
      <p className="text-xs text-muted-foreground">{ajuda}</p>
    </div>
  );
}

function AbaParametros({ atual }: { atual: ParametrosComerciais }) {
  const qc = useQueryClient();
  const [p, setP] = useState(atual);
  useEffect(() => setP(atual), [atual]);
  const mudou = JSON.stringify(p) !== JSON.stringify(atual);
  const salvar = useMutation({
    mutationFn: () => salvarParametrosFn({ data: p }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["painel-comercial"] });
      qc.invalidateQueries({ queryKey: ["planos-publicos"] });
      toast.success("Parâmetros salvos", {
        description:
          p.diasGratisAnual !== atual.diasGratisAnual
            ? "Preços anuais recalculados. Assinaturas existentes são ajustadas na sincronização diária."
            : undefined,
      });
    },
    onError: erro,
  });
  return (
    <div className="panel max-w-2xl space-y-5 p-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <CampoNumero
          label="Teste grátis"
          sufixo="dias"
          min={0}
          max={90}
          valor={p.diasTeste}
          onChange={(v) => setP({ ...p, diasTeste: v })}
          ajuda="Para empresas novas. Quem já está em teste mantém o prazo."
        />
        <CampoNumero
          label="Plano anual: dias grátis"
          sufixo="dias"
          min={0}
          max={180}
          valor={p.diasGratisAnual}
          onChange={(v) => setP({ ...p, diasGratisAnual: v })}
          ajuda={`Preço anual = mensal × (365 − ${p.diasGratisAnual}) / 365 (≈ ${Math.round(
            (p.diasGratisAnual / 365) * 100,
          )}% de desconto).`}
        />
        <CampoNumero
          label="Desconto máximo do cupom"
          sufixo="%"
          min={0}
          max={90}
          valor={p.descontoCupomMax}
          onChange={(v) => setP({ ...p, descontoCupomMax: v })}
          ajuda="Teto para o desconto de cada afiliado."
        />
        <CampoNumero
          label="Duração do desconto do cupom"
          sufixo="meses"
          min={1}
          max={60}
          valor={p.mesesDescontoCupom}
          onChange={(v) => setP({ ...p, mesesDescontoCupom: v })}
          ajuda="Contados do fim do teste. Vale para vendas novas."
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Os descontos não se somam: no plano anual vale o maior entre o desconto do anual e o do
        cupom.
      </p>
      <div className="flex gap-2">
        <Button disabled={!mudou || salvar.isPending} onClick={() => salvar.mutate()}>
          {salvar.isPending ? "Salvando..." : "Salvar parâmetros"}
        </Button>
        {mudou ? (
          <Button variant="ghost" onClick={() => setP(atual)}>
            Descartar
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Faixas de usuários com desconto por degrau (preço por faixa). */
function FaixasPreco() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["faixas-preco"], queryFn: () => listarFaixasFn() });
  const [f, setF] = useState<{ ate: number | null; descontoPct: number }[] | null>(null);
  const lista = f ?? q.data ?? [];
  const salvar = useMutation({
    mutationFn: () => definirFaixasFn({ data: { faixas: lista } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["faixas-preco"] });
      void qc.invalidateQueries({ queryKey: ["planos-publicos"] });
      setF(null);
      toast.success("Faixas salvas", {
        description:
          "Valem para contratações e trocas. Assinaturas existentes são ajustadas na sincronização diária.",
      });
    },
    onError: erro,
  });
  const mudar = (i: number, campo: "ate" | "descontoPct", v: number) =>
    setF(lista.map((x, j) => (j === i ? { ...x, [campo]: v } : x)));
  const inicio = (i: number) => (i === 0 ? 1 : (lista[i - 1]?.ate ?? 0) + 1);

  return (
    <div className="panel max-w-2xl space-y-4 p-5">
      <div>
        <p className="font-medium">Faixas de preço</p>
        <p className="text-xs text-muted-foreground">
          Desconto por degrau: cada usuário paga o preço da faixa em que cai. Quem contrata mais
          nunca paga menos no total.
        </p>
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th className="py-1 font-medium">Do usuário</th>
            <th className="py-1 font-medium">Até o usuário</th>
            <th className="py-1 font-medium">Desconto</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {lista.map((x, i) => {
            const ultima = i === lista.length - 1;
            return (
              <tr key={i} className="border-t border-border">
                <td className="py-2 font-mono">{inicio(i)}</td>
                <td className="py-2">
                  {ultima ? (
                    <span className="text-muted-foreground">em diante</span>
                  ) : (
                    <Input
                      type="number"
                      min={inicio(i)}
                      className="h-8 w-24"
                      value={x.ate ?? ""}
                      onChange={(e) => mudar(i, "ate", Number(e.target.value) || 0)}
                    />
                  )}
                </td>
                <td className="py-2">
                  <div className="flex items-center gap-1">
                    <Input
                      type="number"
                      min={0}
                      max={99}
                      step={0.5}
                      className="h-8 w-20"
                      value={x.descontoPct}
                      onChange={(e) => mudar(i, "descontoPct", Number(e.target.value) || 0)}
                    />
                    %
                  </div>
                </td>
                <td className="py-2 text-right">
                  {lista.length > 1 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const n = lista.filter((_, j) => j !== i);
                        const ult = n[n.length - 1];
                        if (ult) ult.ate = null;
                        setF(n.map((y) => ({ ...y })));
                      }}
                    >
                      Remover
                    </Button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={lista.length >= 8}
          onClick={() => {
            const n = lista.map((y) => ({ ...y }));
            const ult = n[n.length - 1];
            const pen = n[n.length - 2];
            if (ult) ult.ate = (pen?.ate ?? 0) + 10;
            n.push({ ate: null, descontoPct: ult?.descontoPct ?? 0 });
            setF(n);
          }}
        >
          Adicionar faixa
        </Button>
        <Button size="sm" disabled={!f || salvar.isPending} onClick={() => salvar.mutate()}>
          {salvar.isPending ? "Salvando..." : "Salvar faixas"}
        </Button>
        {f ? (
          <Button variant="ghost" size="sm" onClick={() => setF(null)}>
            Descartar
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function Comercial() {
  const qc = useQueryClient();
  const { aba = "assinaturas" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const operador = sessao.data?.adminPlataforma === true;
  const painel = useQuery({
    queryKey: ["painel-comercial"],
    queryFn: () => painelComercialFn(),
    enabled: operador,
  });
  const [editando, setEditando] = useState<LinhaAssinatura | null>(null);
  const [novoAfiliado, setNovoAfiliado] = useState(false);
  const [editandoAfiliado, setEditandoAfiliado] = useState<Afiliado | null>(null);
  const [link, setLink] = useState<{ url: string; titulo: string; aviso?: string } | null>(null);
  const pagar = useMutation({
    mutationFn: (id: string) => marcarComissaoPagaFn({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["painel-comercial"] });
      toast.success("Comissão marcada como paga");
    },
    onError: erro,
  });

  const d = painel.data;
  const pagantes = (d?.assinaturas ?? []).filter(
    (a) => !a.cortesia && (a.status === "ativa" || a.status === "inadimplente"),
  );
  const mrr = pagantes.reduce((s, a) => s + a.valorMensalCentavos, 0);
  const aPagar = (d?.comissoes ?? [])
    .filter((c) => c.status === "liberada")
    .reduce((s, c) => s + c.valorCentavos, 0);

  return (
    <AppShell trilha="Plataforma" title="Comercial" subtitle="Assinaturas, receita e afiliados">
      {sessao.isPending ? null : !operador ? (
        <div className="panel p-4 text-sm text-muted-foreground">
          Esta área é exclusiva dos operadores da plataforma.
        </div>
      ) : !d ? (
        <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando...
        </p>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Kpi label="MRR" valor={reais(mrr)} />
            <Kpi
              label="Ativas"
              valor={String(d.assinaturas.filter((a) => a.status === "ativa").length)}
            />
            <Kpi
              label="Em teste"
              valor={String(d.assinaturas.filter((a) => a.status === "teste").length)}
            />
            <Kpi
              label="Inadimplentes"
              valor={String(
                d.assinaturas.filter((a) =>
                  ["inadimplente", "somente_leitura", "suspensa"].includes(a.status ?? ""),
                ).length,
              )}
            />
            <Kpi label="Comissões a pagar" valor={reais(aPagar)} />
          </div>

          <Tabs
            value={aba}
            onValueChange={(v) =>
              void navigate({ search: v === "assinaturas" ? {} : { aba: v as Aba }, replace: true })
            }
          >
            <TabsList>
              <TabsTrigger value="assinaturas">Assinaturas</TabsTrigger>
              <TabsTrigger value="afiliados">Afiliados e comissões</TabsTrigger>
              <TabsTrigger value="parametros">Parâmetros</TabsTrigger>
            </TabsList>

            <TabsContent value="parametros" className="mt-4">
              <div className="space-y-4">
                <AbaParametros atual={d.parametros} />
                <FaixasPreco />
              </div>
            </TabsContent>

            <TabsContent value="assinaturas" className="mt-4">
              <div className="panel overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-2 font-medium">Empresa</th>
                      <th className="px-4 py-2 font-medium">Plano</th>
                      <th className="px-4 py-2 font-medium">Status</th>
                      <th className="px-4 py-2 font-medium">Usuários</th>
                      <th className="px-4 py-2 font-medium">Mensal</th>
                      <th className="px-4 py-2 font-medium">Teste / vigência</th>
                      <th className="px-4 py-2 font-medium">Afiliado</th>
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {d.assinaturas.map((a) => (
                      <tr
                        key={a.tenantId}
                        {...linhaEditavel(Boolean(a.plano))}
                        className={`border-b border-border/60 ${a.plano ? CLASSE_LINHA_EDITAVEL : ""}`}
                      >
                        <td className="px-4 py-2">{a.empresa}</td>
                        <td className="px-4 py-2">
                          {d.planos.find((p) => p.codigo === a.plano)?.nome ?? "—"}
                          {a.addonIa ? " + IA" : ""}
                          <span className="block text-[11px] text-muted-foreground">{a.ciclo}</span>
                        </td>
                        <td className="px-4 py-2">
                          <Badge variant="outline" className="text-[10px]">
                            {a.cortesia ? "Cortesia" : (STATUS_LABEL[a.status ?? ""] ?? "—")}
                          </Badge>
                          {a.encerraEm ? (
                            <span className="block text-[11px] text-destructive">
                              cancela em {dataBr(a.encerraEm)}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-2">
                          {a.usuariosPagantes} / {a.cortesia ? "∞" : a.usuariosContratados}
                        </td>
                        <td className="px-4 py-2">{reais(a.valorMensalCentavos)}</td>
                        <td className="px-4 py-2 text-muted-foreground">
                          {a.status === "teste" ? dataBr(a.testeAte) : dataBr(a.periodoFim)}
                        </td>
                        <td className="px-4 py-2 font-mono text-xs">{a.afiliadoCodigo ?? "—"}</td>
                        <td className="px-4 py-2 text-right">
                          {a.plano ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              title="Ajustar assinatura"
                              data-editar
                              onClick={() => setEditando(a)}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </TabsContent>

            <TabsContent value="afiliados" className="mt-4 space-y-4">
              <Button size="sm" className="gap-2" onClick={() => setNovoAfiliado(true)}>
                <Plus className="size-4" /> Novo afiliado
              </Button>
              <div className="panel overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-2 font-medium">Afiliado</th>
                      <th className="px-4 py-2 font-medium">Código</th>
                      <th className="px-4 py-2 font-medium">Tipo</th>
                      <th className="px-4 py-2 font-medium">Desconto</th>
                      <th className="px-4 py-2 font-medium">Comissão</th>
                      <th className="px-4 py-2 font-medium">Vendas</th>
                      <th className="px-4 py-2 font-medium">Receita/mês</th>
                      <th className="px-4 py-2 font-medium">Comissões</th>
                      <th className="px-4 py-2 font-medium">Recebimento</th>
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {d.afiliados.map((a) => (
                      <tr
                        key={a.id}
                        {...linhaEditavel()}
                        className={`border-b border-border/60 ${CLASSE_LINHA_EDITAVEL} ${a.ativo ? "" : "opacity-60"}`}
                      >
                        <td className="px-4 py-2">
                          {a.nome}
                          {a.ativo ? null : (
                            <Badge variant="outline" className="ml-2 text-[10px]">
                              Inativo
                            </Badge>
                          )}
                          <span className="block text-[11px] text-muted-foreground">{a.email}</span>
                          {a.documento ? null : (
                            <span className="block text-[11px] text-destructive">sem CPF/CNPJ</span>
                          )}
                        </td>
                        <td className="px-4 py-2 font-mono text-xs">{a.codigo}</td>
                        <td className="px-4 py-2">
                          {a.tipo === "parceiro" ? "Parceiro" : "Afiliado"}
                        </td>
                        <td className="px-4 py-2">
                          {a.descontoPct > 0 ? `${a.descontoPct}%` : "—"}
                        </td>
                        <td className="px-4 py-2">
                          {a.comissaoPct}% · {a.mesesRecorrencia} meses
                        </td>
                        <td className="px-4 py-2">
                          {a.ativas} ativas
                          <span className="block text-[11px] text-muted-foreground">
                            {a.emTeste} em teste · {a.canceladas} canceladas
                          </span>
                        </td>
                        <td className="px-4 py-2">{reais(a.receitaMensalCentavos)}</td>
                        <td className="px-4 py-2">
                          {reais(a.comissaoTotalCentavos)}
                          <span className="block text-[11px] text-muted-foreground">
                            {reais(a.comissaoAPagarCentavos)} em aberto
                          </span>
                        </td>
                        <td className="px-4 py-2">
                          {a.temCarteira ? (
                            <Badge variant="outline" className="text-[10px]">
                              Split Asaas
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">Manual</span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            title="Editar afiliado"
                            data-editar
                            onClick={() => setEditandoAfiliado(a)}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h2 className="text-xs uppercase tracking-wide text-muted-foreground">Comissões</h2>
              <div className="panel overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-2 font-medium">Afiliado</th>
                      <th className="px-4 py-2 font-medium">Empresa</th>
                      <th className="px-4 py-2 font-medium">Valor</th>
                      <th className="px-4 py-2 font-medium">Status</th>
                      <th className="px-4 py-2 font-medium">Libera em</th>
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {d.comissoes.map((c) => (
                      <tr key={c.id} className="border-b border-border/60">
                        <td className="px-4 py-2">{c.afiliadoNome}</td>
                        <td className="px-4 py-2">{c.empresa}</td>
                        <td className="px-4 py-2">{reais(c.valorCentavos)}</td>
                        <td className="px-4 py-2 capitalize">
                          {c.status}
                          {c.viaSplit ? (
                            <span className="block text-[11px] normal-case text-muted-foreground">
                              via split Asaas
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-2 text-muted-foreground">{dataBr(c.liberarEm)}</td>
                        <td className="px-4 py-2 text-right">
                          {c.status === "liberada" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={pagar.isPending}
                              onClick={() => pagar.mutate(c.id)}
                            >
                              Marcar como paga
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                    {d.comissoes.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                          Nenhuma comissão ainda.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </TabsContent>
          </Tabs>

          {editando ? (
            <DialogAssinatura
              linha={editando}
              planos={d.planos}
              onFechar={() => setEditando(null)}
            />
          ) : null}
          {novoAfiliado ? (
            <DialogAfiliado
              descontoMax={d.parametros.descontoCupomMax}
              onFechar={() => setNovoAfiliado(false)}
              onLink={(url, aviso) =>
                setLink({ url, titulo: "Convite do afiliado (portal)", aviso })
              }
            />
          ) : null}
          {editandoAfiliado ? (
            <DialogEditarAfiliado
              afiliado={editandoAfiliado}
              descontoMax={d.parametros.descontoCupomMax}
              onFechar={() => setEditandoAfiliado(null)}
            />
          ) : null}
          <DialogLink link={link} onFechar={() => setLink(null)} />
        </>
      )}
    </AppShell>
  );
}
