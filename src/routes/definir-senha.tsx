import { createFileRoute, useRouter } from "@tanstack/react-router";
import { limparSessaoCache } from "@/lib/sessao-cache";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import logo from "@/assets/beagleone-logo.webp";
import { Button } from "@/components/ui/button";
import { CampoSenha, RegrasDaSenha } from "@/components/campo-senha";
import { senhaForte } from "@/models/senha";
import { Label } from "@/components/ui/label";
import { definirSenhaFn, sairFn, sessaoFn } from "@/services/sessao.functions";

/**
 * Definição de senha depois de um convite ou link de acesso.
 * Exige sessão (o guarda do __root garante): só chega aqui quem abriu
 * um link válido ou já está logado e quer trocar a senha.
 */
export const Route = createFileRoute("/definir-senha")({
  head: () => ({ meta: [{ title: "Definir senha · BeagleOne" }] }),
  // "recovery" = Esqueci minha senha (troca); sem isso, é a primeira senha.
  validateSearch: (s: Record<string, unknown>): { tipo?: "recovery" } =>
    s["tipo"] === "recovery" ? { tipo: "recovery" } : {},
  component: DefinirSenha,
});

function DefinirSenha() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const troca = Route.useSearch().tipo === "recovery";

  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function aoEnviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!senhaForte(senha, sessao.data?.usuario?.email ?? ""))
      return setErro("A senha ainda não cumpre todas as regras.");
    if (senha !== confirmacao) return setErro("As senhas não conferem.");

    setEnviando(true);
    try {
      const r = await definirSenhaFn({ data: { senha } });
      if (r.erro) return setErro(r.erro);
      // Senha cadastrada: sai e volta ao login para entrar com ela.
      limparSessaoCache();
      await sairFn();
      queryClient.clear();
      await router.navigate({ to: "/login", search: { senha: "criada" } });
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível salvar a senha.");
    } finally {
      setEnviando(false);
    }
  }

  const nome = sessao.data?.usuario?.nome;
  const empresa = sessao.data?.tenant?.nome;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <img src={logo} alt="BeagleOne" width={384} height={384} className="h-24 w-auto" />
        </div>
        <form onSubmit={aoEnviar} className="space-y-4 rounded-lg border border-border bg-card p-6">
          <div>
            <h1 className="text-lg font-semibold">{nome ? `Olá, ${nome}` : "Definir senha"}</h1>
            <p className="text-sm text-muted-foreground">
              {troca
                ? "Crie uma senha nova. A anterior deixa de valer."
                : empresa
                  ? `Crie sua senha para acessar ${empresa}.`
                  : sessao.data?.afiliado
                    ? "Crie sua senha para acessar o portal do afiliado."
                    : "Crie sua senha de acesso."}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="senha">{troca ? "Nova senha" : "Crie sua senha"}</Label>
            <CampoSenha
              id="senha"
              autoComplete="new-password"
              autoFocus
              required
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmacao">Digite a senha de novo</Label>
            <CampoSenha
              id="confirmacao"
              autoComplete="new-password"
              required
              value={confirmacao}
              onChange={(e) => setConfirmacao(e.target.value)}
            />
          </div>

          <RegrasDaSenha
            senha={senha}
            confirmacao={confirmacao}
            email={sessao.data?.usuario?.email ?? ""}
          />

          {erro ? (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          ) : null}

          <Button type="submit" className="w-full" disabled={enviando}>
            {enviando ? <Loader2 className="size-4 animate-spin" /> : null}
            {troca ? "Salvar nova senha" : "Cadastrar senha"}
          </Button>
        </form>
      </div>
    </div>
  );
}
