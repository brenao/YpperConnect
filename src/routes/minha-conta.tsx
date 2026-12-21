import { createFileRoute, useRouter } from "@tanstack/react-router";
import { limparSessaoCache } from "@/lib/sessao-cache";
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, Loader2, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import logo from "@/assets/beagleone-logo.webp";
import { AppShell } from "@/views/app-shell";
import { Button } from "@/components/ui/button";
import { CampoCodigo2fa } from "@/views/codigo-2fa";
import {
  codigosRecuperacaoRestantesFn,
  confirmarCadastroDuasEtapasFn,
  gerarCodigosRecuperacaoFn,
  estadoDuasEtapasFn,
  iniciarCadastroDuasEtapasFn,
  removerDuasEtapasFn,
  sairFn,
  sessaoFn,
} from "@/services/sessao.functions";

export const Route = createFileRoute("/minha-conta")({
  head: () => ({ meta: [{ title: "Minha conta · BeagleOne" }] }),
  component: MinhaConta,
});

function MinhaConta() {
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  // Quem caiu aqui porque a empresa exige ainda não tem acesso ao resto:
  // tela sozinha, sem o menu.
  if (sessao.data?.estado === "cadastrar_2fa") {
    return (
      <TelaSozinha>
        <div className="mb-4 flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          Sua empresa exige verificação em duas etapas. Ative para continuar.
        </div>
        <PainelDuasEtapas aoConcluirExigido />
      </TelaSozinha>
    );
  }
  if (sessao.isPending) {
    return (
      <TelaSozinha>
        <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
      </TelaSozinha>
    );
  }
  return (
    <AppShell title="Minha conta" subtitle="Segurança do seu acesso ao BeagleOne">
      <div className="max-w-xl">
        <PainelDuasEtapas />
      </div>
    </AppShell>
  );
}

function TelaSozinha({ children }: { children: ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <img src={logo} alt="BeagleOne" width={384} height={384} className="h-20 w-auto" />
        </div>
        {children}
        <button
          type="button"
          className="mt-4 block w-full text-center text-xs text-muted-foreground hover:underline"
          onClick={async () => {
            limparSessaoCache();
            await sairFn();
            qc.clear();
            await router.invalidate();
            await router.navigate({ to: "/login" });
          }}
        >
          Sair
        </button>
      </div>
    </div>
  );
}

/** Códigos de recuperação: mostrados uma única vez, ao gerar. */
function CodigosRecuperacao() {
  const restantes = useQuery({
    queryKey: ["codigos-recuperacao"],
    queryFn: () => codigosRecuperacaoRestantesFn(),
  });
  const [codigos, setCodigos] = useState<string[] | null>(null);
  const gerar = useMutation({
    mutationFn: () => gerarCodigosRecuperacaoFn(),
    onSuccess: (c) => {
      setCodigos(c);
      void restantes.refetch();
    },
    onError: (e: Error) => toast.error("Não foi possível gerar", { description: e.message }),
  });
  const texto = (codigos ?? []).join("\n");
  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Códigos de recuperação</p>
          <p className="text-xs text-muted-foreground">
            Para entrar se perder o celular. {restantes.data ?? 0} de 10 disponíveis.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={gerar.isPending}
          onClick={() => gerar.mutate()}
        >
          {gerar.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null}
          {restantes.data ? "Gerar novos" : "Gerar códigos"}
        </Button>
      </div>
      {codigos ? (
        <div className="space-y-2">
          <p className="text-xs text-warning">
            Guarde agora (gerenciador de senhas ou papel). Eles não aparecem de novo e os anteriores
            deixaram de valer.
          </p>
          <ul className="grid grid-cols-2 gap-1 rounded-md bg-muted/40 p-3 font-mono text-sm">
            {codigos.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="gap-1.5"
              onClick={() =>
                void navigator.clipboard
                  .writeText(texto)
                  .then(() => toast.success("Códigos copiados"))
              }
            >
              <Copy className="size-3.5" /> Copiar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                const url = URL.createObjectURL(
                  new Blob([`BeagleOne · códigos de recuperação\n\n${texto}\n`], {
                    type: "text/plain",
                  }),
                );
                const a = document.createElement("a");
                a.href = url;
                a.download = "beagleone-codigos-recuperacao.txt";
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              Baixar .txt
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PainelDuasEtapas({ aoConcluirExigido = false }: { aoConcluirExigido?: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const estado = useQuery({ queryKey: ["duas-etapas"], queryFn: () => estadoDuasEtapasFn() });
  const [cadastro, setCadastro] = useState<{
    fatorId: string;
    qrCode: string;
    segredo: string;
  } | null>(null);
  const [codigo, setCodigo] = useState("");

  const iniciar = useMutation({
    mutationFn: () => iniciarCadastroDuasEtapasFn(),
    onSuccess: (r) => {
      setCadastro(r);
      setCodigo("");
    },
    onError: (e: Error) => toast.error("Não foi possível começar", { description: e.message }),
  });

  const confirmar = useMutation({
    mutationFn: (c: string) =>
      confirmarCadastroDuasEtapasFn({ data: { fatorId: cadastro!.fatorId, codigo: c } }),
    onSuccess: async () => {
      toast.success("Verificação em duas etapas ativada");
      setCadastro(null);
      setCodigo("");
      if (aoConcluirExigido) {
        qc.clear();
        await router.invalidate();
        await router.navigate({ to: "/" });
        return;
      }
      void qc.invalidateQueries({ queryKey: ["duas-etapas"] });
    },
    onError: () => setCodigo(""),
  });

  const remover = useMutation({
    mutationFn: (fatorId: string) => removerDuasEtapasFn({ data: { fatorId } }),
    onSuccess: () => {
      toast.success("Verificação em duas etapas desativada");
      void qc.invalidateQueries({ queryKey: ["duas-etapas"] });
    },
    onError: (e: Error) => toast.error("Não foi possível desativar", { description: e.message }),
  });

  const d = estado.data;
  const ativo = (d?.fatores.length ?? 0) > 0;

  return (
    <section className="panel space-y-4 p-5">
      <div className="flex items-start gap-3">
        {ativo ? (
          <ShieldCheck className="mt-0.5 size-5 text-success" />
        ) : (
          <ShieldAlert className="mt-0.5 size-5 text-muted-foreground" />
        )}
        <div>
          <h2 className="text-sm font-semibold">Verificação em duas etapas</h2>
          <p className="text-xs text-muted-foreground">
            Além da senha, o login pede um código de 6 números do aplicativo autenticador do celular
            (Google Authenticator, Microsoft Authenticator, 1Password e outros).
          </p>
        </div>
      </div>

      {estado.isPending ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : ativo && !cadastro ? (
        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
          {d!.fatores.map((f) => (
            <li key={f.id} className="flex items-center gap-2 px-3 py-2">
              <CheckCircle2 className="size-4 text-success" />
              <span className="min-w-0 flex-1">
                Ativada
                <span className="block text-[11px] text-muted-foreground">
                  {f.nome} · desde {new Date(f.criadoEm).toLocaleDateString("pt-BR")}
                </span>
              </span>
              {d!.exigido ? (
                <span className="text-[11px] text-muted-foreground">Exigida pela empresa</span>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  className="gap-1.5 text-muted-foreground"
                  disabled={remover.isPending || !d!.confirmado}
                  title={d!.confirmado ? undefined : "Entre de novo com o código para desativar"}
                  onClick={() => remover.mutate(f.id)}
                >
                  <Trash2 className="size-3.5" /> Desativar
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {ativo && !cadastro && d!.confirmado ? <CodigosRecuperacao /> : null}
      {estado.isPending || (ativo && !cadastro) ? null : cadastro ? (
        <div className="space-y-4">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Abra o aplicativo autenticador e escolha adicionar conta.</li>
            <li>Aponte a câmera para o código abaixo (ou digite a chave).</li>
            <li>Digite os 6 números que o aplicativo mostrar.</li>
          </ol>
          <div className="flex justify-center rounded-lg bg-white p-3">
            <img
              src={cadastro.qrCode}
              alt="QR code para o aplicativo autenticador"
              className="size-44"
            />
          </div>
          <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2 py-1.5">
            <code className="min-w-0 flex-1 break-all font-mono text-xs">{cadastro.segredo}</code>
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              aria-label="Copiar chave"
              onClick={() => {
                void navigator.clipboard
                  .writeText(cadastro.segredo)
                  .then(() => toast.success("Chave copiada"));
              }}
            >
              <Copy className="size-3.5" />
            </Button>
          </div>
          <CampoCodigo2fa
            valor={codigo}
            onChange={setCodigo}
            onCompleto={(c) => confirmar.mutate(c)}
            desabilitado={confirmar.isPending}
          />
          {confirmar.isError ? (
            <p className="text-center text-xs text-destructive">{confirmar.error.message}</p>
          ) : null}
          <div className="flex justify-end gap-2">
            {!aoConcluirExigido ? (
              <Button variant="outline" onClick={() => setCadastro(null)}>
                Cancelar
              </Button>
            ) : null}
            <Button
              disabled={codigo.length !== 6 || confirmar.isPending}
              onClick={() => confirmar.mutate(codigo)}
            >
              {confirmar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Ativar
            </Button>
          </div>
        </div>
      ) : (
        <Button onClick={() => iniciar.mutate()} disabled={iniciar.isPending}>
          {iniciar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
          Ativar verificação em duas etapas
        </Button>
      )}
    </section>
  );
}
