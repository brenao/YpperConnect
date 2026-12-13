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
import {
  atualizarSolicitacaoFn,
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
      subtitle="Empresas que pediram acesso. Fale com o contato e libere em Empresas."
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
      <DialogContent className="max-w-lg">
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
          <Link
            to="/plataforma/empresas"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm hover:bg-secondary"
          >
            <Building2 className="size-4" /> Criar a empresa
          </Link>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {linhas.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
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
