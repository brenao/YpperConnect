import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { limparSessaoCache } from "@/lib/sessao-cache";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import logo from "@/assets/beagleone-logo.webp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CampoSenha } from "@/components/campo-senha";
import { Label } from "@/components/ui/label";
import { entrarFn, entrarMicrosoftFn, sairFn, sessaoFn } from "@/services/sessao.functions";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Entrar · BeagleOne" }] }),
  validateSearch: (s: Record<string, unknown>): { senha?: "criada" } =>
    s["senha"] === "criada" ? { senha: "criada" } : {},
  /**
   * Quem já está logado e tem empresa não precisa ver o login.
   * "sem_tenant" fica aqui: a tela mostra o aviso e o botão de sair.
   */
  beforeLoad: async () => {
    const sessao = await sessaoFn();
    if (sessao.estado === "ok") throw redirect({ to: "/" });
    // Afiliado sem empresa: o portal dele é a "casa".
    if (sessao.estado === "sem_tenant" && sessao.afiliado) throw redirect({ to: "/afiliado" });
    return { sessao };
  },
  component: LoginPage,
});

function LoginPage() {
  const { sessao } = Route.useRouteContext();
  const { senha: avisoSenha } = Route.useSearch();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function aoEnviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const r = await entrarFn({ data: { email, senha } });
      if (r.erro) {
        setErro(r.erro);
        return;
      }
      // Descarta o que ficou em cache de outra sessão antes de entrar.
      queryClient.clear();
      await router.invalidate();
      // Afiliado sem empresa vai para o portal.
      const s = await sessaoFn();
      await router.navigate({ to: s.estado === "sem_tenant" && s.afiliado ? "/afiliado" : "/" });
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível entrar.");
    } finally {
      setEnviando(false);
    }
  }

  const [microsoft, setMicrosoft] = useState(false);

  async function entrarComMicrosoft() {
    setErro(null);
    setMicrosoft(true);
    try {
      const { url } = await entrarMicrosoftFn();
      window.location.assign(url);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível entrar com a Microsoft.");
      setMicrosoft(false);
    }
  }

  async function aoSair() {
    limparSessaoCache();
    await sairFn();
    queryClient.clear();
    await router.invalidate();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <img src={logo} alt="BeagleOne" width={384} height={384} className="h-24 w-auto" />
        </div>

        {sessao.estado === "sem_tenant" ? (
          <div className="rounded-lg border border-border bg-card p-6 text-center">
            <h1 className="text-lg font-semibold">Olá, {sessao.usuario?.nome}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Seu usuário ainda não está vinculado a nenhuma empresa. Peça acesso ao administrador
              da sua empresa.
            </p>
            <Button variant="outline" className="mt-6 w-full" onClick={aoSair}>
              Sair
            </Button>
          </div>
        ) : (
          <form
            onSubmit={aoEnviar}
            className="space-y-4 rounded-lg border border-border bg-card p-6"
          >
            {avisoSenha === "criada" ? (
              <div
                role="status"
                className="flex items-start gap-2 rounded-md border border-success/40 bg-success/10 p-3 text-sm"
              >
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                <span>
                  <b>Senha cadastrada com sucesso.</b> Entre com o seu e-mail e a nova senha.
                </span>
              </div>
            ) : null}
            <div>
              <h1 className="text-lg font-semibold">Entrar</h1>
              <p className="text-sm text-muted-foreground">Acesse com seu e-mail e senha.</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="senha">Senha</Label>
                <Link
                  to="/esqueci-senha"
                  className="text-xs text-muted-foreground hover:text-primary hover:underline"
                >
                  Esqueci minha senha
                </Link>
              </div>
              <CampoSenha
                id="senha"
                autoComplete="current-password"
                required
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
              />
            </div>

            {erro ? (
              <p role="alert" className="text-sm text-destructive">
                {erro}
              </p>
            ) : null}

            <Button type="submit" className="w-full" disabled={enviando || microsoft}>
              {enviando ? <Loader2 className="size-4 animate-spin" /> : null}
              Entrar
            </Button>

            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              ou
              <span className="h-px flex-1 bg-border" />
            </div>

            <Button
              type="button"
              variant="outline"
              className="w-full gap-2"
              disabled={enviando || microsoft}
              onClick={entrarComMicrosoft}
            >
              {microsoft ? <Loader2 className="size-4 animate-spin" /> : <LogoMicrosoft />}
              Entrar com Microsoft
            </Button>

            <p className="border-t border-border pt-4 text-center text-sm text-muted-foreground">
              Primeiro acesso?{" "}
              <Link to="/primeiro-acesso" className="font-medium text-primary hover:underline">
                Crie sua senha
              </Link>
            </p>
            <p className="text-center text-sm text-muted-foreground">
              Sua empresa ainda não usa o BeagleOne?{" "}
              <Link to="/solicitar-acesso" className="font-medium text-primary hover:underline">
                Solicite acesso
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

/** Os quatro quadrados da Microsoft, nas cores oficiais. */
function LogoMicrosoft() {
  return (
    <svg viewBox="0 0 21 21" className="size-4" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}
