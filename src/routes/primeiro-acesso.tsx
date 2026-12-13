import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, MailCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import logo from "@/assets/beagleone-logo.webp";
import { CampoSenha, RegrasDaSenha } from "@/components/campo-senha";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cnpjValido, somenteDigitos } from "@/lib/documento";
import { senhaForte } from "@/models/senha";
import {
  primeiroAcessoCodigoFn,
  primeiroAcessoConcluirFn,
  sairFn,
} from "@/services/sessao.functions";

/**
 * Primeiro acesso: quem foi cadastrado pela empresa cria a própria senha.
 *
 * 1. E-mail + CNPJ da empresa → código de 6 dígitos no e-mail.
 * 2. Código + senha forte (com o olho para conferir o que digitou).
 */
export const Route = createFileRoute("/primeiro-acesso")({
  head: () => ({
    meta: [{ title: "Primeiro acesso · BeagleOne" }, { name: "robots", content: "noindex" }],
  }),
  component: PrimeiroAcesso,
});

/** 00.000.000/0000-00 enquanto digita. */
function mascaraCnpj(valor: string): string {
  const d = somenteDigitos(valor).slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

function PrimeiroAcesso() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [etapa, setEtapa] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [codigo, setCodigo] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [reenviado, setReenviado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function pedirCodigo(e?: FormEvent) {
    e?.preventDefault();
    setErro(null);
    if (!cnpjValido(somenteDigitos(cnpj))) return setErro("CNPJ inválido. Confira os números.");
    setEnviando(true);
    try {
      await primeiroAcessoCodigoFn({ data: { email, cnpj: somenteDigitos(cnpj) } });
      setEtapa(2);
      setReenviado(e === undefined);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível enviar o código.");
    } finally {
      setEnviando(false);
    }
  }

  async function concluir(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!/^\d{6}$/.test(codigo)) return setErro("Digite os 6 números do código.");
    if (!senhaForte(senha, email)) return setErro("A senha ainda não cumpre todas as regras.");
    if (senha !== confirmacao) return setErro("As senhas não conferem.");
    setEnviando(true);
    try {
      const r = await primeiroAcessoConcluirFn({ data: { email, codigo, senha } });
      if (r.erro) return setErro(r.erro);
      // Senha criada: volta ao login para a pessoa entrar com ela.
      await sairFn();
      queryClient.clear();
      await router.navigate({ to: "/login", search: { senha: "criada" } });
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível criar a senha.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <img src={logo} alt="BeagleOne" width={384} height={384} className="h-24 w-auto" />
        </div>

        {etapa === 1 ? (
          <form
            onSubmit={pedirCodigo}
            className="space-y-4 rounded-lg border border-border bg-card p-6"
          >
            <div>
              <h1 className="text-lg font-semibold">Primeiro acesso</h1>
              <p className="text-sm text-muted-foreground">
                Informe o seu e-mail e o CNPJ da sua empresa. Vamos enviar um código para você criar
                a sua senha.
              </p>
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
              <Label htmlFor="cnpj">CNPJ da empresa</Label>
              <Input
                id="cnpj"
                inputMode="numeric"
                placeholder="00.000.000/0000-00"
                required
                value={cnpj}
                onChange={(e) => setCnpj(mascaraCnpj(e.target.value))}
              />
            </div>
            {erro ? (
              <p role="alert" className="text-sm text-destructive">
                {erro}
              </p>
            ) : null}
            <Button type="submit" className="w-full" disabled={enviando}>
              {enviando ? <Loader2 className="size-4 animate-spin" /> : null}
              Enviar código
            </Button>
            <Link
              to="/login"
              className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground hover:text-primary"
            >
              <ArrowLeft className="size-3.5" /> Voltar para o login
            </Link>
          </form>
        ) : (
          <form
            onSubmit={concluir}
            className="space-y-4 rounded-lg border border-border bg-card p-6"
          >
            <div>
              <h1 className="flex items-center gap-2 text-lg font-semibold">
                <MailCheck className="size-5 text-primary" /> Confira o seu e-mail
              </h1>
              <p className="text-sm text-muted-foreground">
                Se o e-mail e o CNPJ conferirem, você vai receber um código de 6 números em{" "}
                <b className="text-foreground">{email}</b>. Ele pode levar alguns minutos; veja
                também a caixa de spam.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="codigo">Código</Label>
              <Input
                id="codigo"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                placeholder="000000"
                className="font-mono tracking-[0.4em]"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="senha">Crie sua senha</Label>
              <CampoSenha
                id="senha"
                autoComplete="new-password"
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
            <RegrasDaSenha senha={senha} confirmacao={confirmacao} email={email} />
            {reenviado ? (
              <p role="status" className="text-sm text-success">
                Enviamos um código novo. Use o mais recente.
              </p>
            ) : null}
            {erro ? (
              <p role="alert" className="text-sm text-destructive">
                {erro}
              </p>
            ) : null}
            <Button type="submit" className="w-full" disabled={enviando}>
              {enviando ? <Loader2 className="size-4 animate-spin" /> : null}
              Cadastrar senha
            </Button>
            <div className="flex justify-between text-sm">
              <button
                type="button"
                className="text-muted-foreground hover:text-primary"
                onClick={() => {
                  setErro(null);
                  setEtapa(1);
                }}
              >
                Corrigir e-mail ou CNPJ
              </button>
              <button
                type="button"
                className="text-primary hover:underline disabled:opacity-50"
                disabled={enviando}
                onClick={() => void pedirCodigo()}
              >
                Reenviar código
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
