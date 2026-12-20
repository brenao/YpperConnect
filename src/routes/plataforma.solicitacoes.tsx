import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, Mail, Phone } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/views/app-shell";
import { Button } from "@/components/ui/button";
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
import { formatarDocumento } from "@/lib/documento";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  atualizarSolicitacaoFn,
  liberarSolicitacaoFn,
  planoSugerido,
  usuariosSugeridos,
  listarSolicitacoesFn,
  NOME_FAIXA,
  NOME_MODULO,
  SITUACOES_SOLICITACAO,
  type Solicitacao,
  type SituacaoSolicitacao,
} from "@/services/solicitacoes.functions";

export const Route = createFileRoute("/plataforma/solicitacoes")({
  head: () => ({ meta: [{ title: "Solicitações de acesso · BeagleOne" }] }),
  component: Solicitacoes,
});

const ROTULO: Record<SituacaoSolicitacao, string> = {
  nova: "Nova",
  em_contato: "Em contato",
  liberada: "Liberada",
  recusada: "Recusada",
};
const COR: Record<SituacaoSolicitacao, string> = {
  nova: "border-primary/50 bg-primary/10 text-primary",
  em_contato: "border-warning/50 bg-warning/10 text-warning",
  liberada: "border-success/50 bg-success/10 text-success",
  recusada: "border-border text-muted-foreground",
};

function fmt(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function Solicitacoes() {
  const q = useQuery({ queryKey: ["solicitacoes-acesso"], queryFn: () => listarSolicitacoesFn() });
  const [filtro, setFiltro] = useState<SituacaoSolicitacao | "todas">("nova");
  const [aberta, setAberta] = useState<Solicitacao | null>(null);
  const lista = (q.data ?? []).filter((s) => filtro === "todas" || s.situacao === filtro);
  const conta = (sit: SituacaoSolicitacao) =>
    (q.data ?? []).filter((s) => s.situacao === sit).length;

  return (
    <AppShell
      trilha="Plataforma"
      title="Solicitações de acesso"
      subtitle="Empresas que pediram acesso. Fale com o contato e libere aqui mesmo."
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {(["nova", "em_contato", "liberada", "recusada", "todas"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFiltro(f)}
            className={cn(
              "h-9 rounded-full border px-4 text-sm",
              filtro === f
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {f === "todas" ? "Todas" : `${ROTULO[f]} (${conta(f)})`}
          </button>
        ))}
      </div>

      {q.isLoading ? (
        <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando...
        </p>
      ) : q.isError ? (
        <p className="py-10 text-sm text-destructive">
          {q.error instanceof Error ? q.error.message : "Não foi possível carregar."}
        </p>
      ) : lista.length === 0 ? (
        <p className="panel p-8 text-center text-sm text-muted-foreground">
          Nenhuma solicitação aqui.
        </p>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Recebida</th>
                <th className="px-4 py-2 font-medium">Empresa</th>
                <th className="px-4 py-2 font-medium">Contato</th>
                <th className="px-4 py-2 font-medium">Usuários</th>
                <th className="px-4 py-2 font-medium">Integração</th>
                <th className="px-4 py-2 font-medium">Terceiros</th>
                <th className="px-4 py-2 font-medium">Situação</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((s) => (
                <tr
                  key={s.id}
                  onClick={() => setAberta(s)}
                  className="cursor-pointer border-b border-border last:border-0 hover:bg-secondary/40"
                >
                  <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">
                    {fmt(s.criadoEm)}
                  </td>
                  <td className="px-4 py-2">
                    <span className="font-medium">{s.empresa}</span>
                    <span className="block font-mono text-xs text-muted-foreground">
                      {formatarDocumento(s.cnpj)}
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    {s.nomeContato}
                    <span className="block text-xs text-muted-foreground">{s.email}</span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2">
                    {NOME_FAIXA[s.faixaUsuarios as keyof typeof NOME_FAIXA] ?? s.faixaUsuarios}
                  </td>
                  <td className="px-4 py-2">
                    {s.integracao ? (s.integracaoQual ?? "Sim") : "Não"}
                  </td>
                  <td className="px-4 py-2">{s.terceiros ? (s.terceirosQual ?? "Sim") : "Não"}</td>
                  <td className="px-4 py-2">
                    <span
                      className={cn("rounded-full border px-2 py-0.5 text-xs", COR[s.situacao])}
                    >
                      {ROTULO[s.situacao]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {aberta ? <Detalhe s={aberta} aoFechar={() => setAberta(null)} /> : null}
    </AppShell>
  );
}

const PLANOS: [string, string][] = [
  ["itsm_essencial", "ITSM Essencial"],
  ["itsm_pro", "ITSM Pro"],
  ["projetos_essencial", "Projetos Essencial"],
  ["projetos_pro", "Projetos Pro"],
  ["suite_essencial", "Suíte Essencial"],
  ["suite_pro", "Suíte Pro"],
];

function sugerirSlug(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

/**
 * Libera a solicitação sem redigitar nada: cria a empresa em teste de 14
 * dias com o plano e os usuários escolhidos e envia o acesso ao contato.
 */
function Liberar({ s, aoLiberar }: { s: Solicitacao; aoLiberar: () => void }) {
  const qc = useQueryClient();
  const [slug, setSlug] = useState(sugerirSlug(s.empresa));
  const [plano, setPlano] = useState(planoSugerido(s.modulo));
  const [usuarios, setUsuarios] = useState(usuariosSugeridos(s.faixaUsuarios));
  const liberar = useMutation({
    mutationFn: () =>
      liberarSolicitacaoFn({
        data: { id: s.id, slug, plano: plano as "suite_pro", usuarios },
      }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ["solicitacoes-acesso"] });
      if (!r.emailEnviado && r.link) {
        try {
          await navigator.clipboard.writeText(r.link);
        } catch {
          /* sem área de transferência: o link segue em Reenviar acesso */
        }
        toast.warning("Empresa criada, mas o e-mail não foi enviado", {
          description: "O link de acesso foi copiado. Envie ao contato ou use Reenviar acesso.",
        });
      } else {
        toast.success("Acesso liberado", {
          description: `Empresa em teste de 14 dias. E-mail enviado para ${s.email}.${r.cupomAplicado ? " Afiliado aplicado." : ""}`,
        });
      }
      if (r.avisoPlano) toast.error("Ajuste o plano em Comercial", { description: r.avisoPlano });
      aoLiberar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível liberar."),
  });

  return (
    <div className="space-y-3 rounded-lg border border-success/40 bg-success/5 p-3">
      <p className="text-sm font-medium">Liberar acesso</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5 sm:col-span-3">
          <Label htmlFor="slug">Identificador</Label>
          <Input
            id="slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Plano</Label>
          <Select value={plano} onValueChange={setPlano}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PLANOS.map(([v, r]) => (
                <SelectItem key={v} value={v}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="usuarios">Usuários</Label>
          <Input
            id="usuarios"
            type="number"
            min={3}
            value={usuarios}
            onChange={(e) => setUsuarios(Math.max(3, Number(e.target.value) || 3))}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Cria a empresa com o CNPJ da solicitação, {s.nomeContato} como administrador e teste de 14
        dias. O acesso vai por e-mail para {s.email}.
        {s.cupom ? ` O cupom ${s.cupom} é aplicado se for de um afiliado.` : ""}
      </p>
      <Button
        className="w-full"
        disabled={liberar.isPending || slug.length < 3}
        onClick={() => liberar.mutate()}
      >
        {liberar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
        Liberar acesso
      </Button>
    </div>
  );
}

function Detalhe({ s, aoFechar }: { s: Solicitacao; aoFechar: () => void }) {
  const qc = useQueryClient();
  const [situacao, setSituacao] = useState<SituacaoSolicitacao>(s.situacao);
  const [observacao, setObservacao] = useState(s.observacao ?? "");
  const salvar = useMutation({
    mutationFn: () =>
      atualizarSolicitacaoFn({ data: { id: s.id, situacao, observacao: observacao || null } }),
    onSuccess: async () => {
      toast.success("Solicitação atualizada");
      await qc.invalidateQueries({ queryKey: ["solicitacoes-acesso"] });
      aoFechar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível salvar."),
  });

  const linhas: [string, string][] = [
    ["CNPJ", formatarDocumento(s.cnpj)],
    ["Usuários", NOME_FAIXA[s.faixaUsuarios as keyof typeof NOME_FAIXA] ?? s.faixaUsuarios],
    ["Interesse", s.modulo ? (NOME_MODULO[s.modulo as keyof typeof NOME_MODULO] ?? s.modulo) : "—"],
    ["Integração", s.integracao ? `Sim${s.integracaoQual ? `: ${s.integracaoQual}` : ""}` : "Não"],
    [
      "Terceiros abrindo chamados",
      s.terceiros ? `Sim${s.terceirosQual ? `: ${s.terceirosQual}` : ""}` : "Não",
    ],
    ["Cupom/indicação", s.cupom ?? "—"],
    ["Recebida em", fmt(s.criadoEm)],
  ];

  return (
    <Dialog open onOpenChange={(o) => (o ? null : aoFechar())}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{s.empresa}</DialogTitle>
          <DialogDescription>
            {s.nomeContato} ·{" "}
            <a href={`mailto:${s.email}`} className="text-primary hover:underline">
              {s.email}
            </a>
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <a
            href={`mailto:${s.email}?subject=${encodeURIComponent(`Acesso ao BeagleOne · ${s.empresa}`)}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm hover:bg-secondary"
          >
            <Mail className="size-4" /> E-mail
          </a>
          {s.telefone ? (
            <a
              href={`https://wa.me/55${s.telefone.replace(/\D/g, "").replace(/^55/, "")}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm hover:bg-secondary"
            >
              <Phone className="size-4" /> {s.telefone}
            </a>
          ) : null}
          {s.situacao === "liberada" ? (
            <Link
              to="/plataforma/empresas"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm hover:bg-secondary"
            >
              <Building2 className="size-4" /> Ver empresas
            </Link>
          ) : null}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {linhas.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {s.situacao !== "liberada" && s.situacao !== "recusada" ? (
          <Liberar s={s} aoLiberar={aoFechar} />
        ) : null}
        {s.mensagem ? (
          <p className="whitespace-pre-line rounded-md bg-secondary/50 p-3 text-sm">{s.mensagem}</p>
        ) : null}
        <div className="space-y-2">
          <Label>Situação</Label>
          <div className="flex flex-wrap gap-2">
            {SITUACOES_SOLICITACAO.map((x) => (
              <button
                key={x}
                type="button"
                onClick={() => setSituacao(x)}
                className={cn(
                  "h-9 rounded-full border px-3 text-sm",
                  situacao === x ? COR[x] : "border-border text-muted-foreground",
                )}
              >
                {ROTULO[x]}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="obs">Anotações da equipe</Label>
          <Textarea
            id="obs"
            rows={3}
            value={observacao}
            onChange={(e) => setObservacao(e.target.value.slice(0, 2000))}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={aoFechar}>
            Fechar
          </Button>
          <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
            {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
