import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import logo from "@/assets/beagleone-logo.webp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cnpjValido, somenteDigitos } from "@/lib/documento";
import { cn } from "@/lib/utils";
import {
  FAIXAS_USUARIOS,
  MODULOS_INTERESSE,
  NOME_FAIXA,
  NOME_MODULO,
  solicitarAcessoFn,
} from "@/services/solicitacoes.functions";

type Faixa = (typeof FAIXAS_USUARIOS)[number];
type Modulo = (typeof MODULOS_INTERESSE)[number];

interface BuscaSolicitar {
  modulo?: Modulo | undefined;
  usuarios?: number | undefined;
  cupom?: string | undefined;
}

/**
 * Solicitação de acesso para empresa nova.
 *
 * Substitui a contratação direta: a pessoa conta sobre a empresa e a
 * equipe BeagleOne entra em contato e libera o acesso.
 */
export const Route = createFileRoute("/solicitar-acesso")({
  head: () => ({
    meta: [
      { title: "Solicitar acesso · BeagleOne" },
      {
        name: "description",
        content: "Peça acesso ao BeagleOne para a sua empresa. Nossa equipe entra em contato.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): BuscaSolicitar => {
    const qtd = Number(s["usuarios"]);
    const m = s["modulo"];
    return {
      modulo: m === "itsm" || m === "projetos" || m === "suite" ? m : undefined,
      usuarios: Number.isFinite(qtd) && qtd > 0 ? Math.round(qtd) : undefined,
      cupom: typeof s["cupom"] === "string" ? s["cupom"].slice(0, 40) : undefined,
    };
  },
  component: SolicitarAcesso,
});

function faixaDe(qtd?: number): Faixa | null {
  if (!qtd) return null;
  if (qtd <= 10) return "3-10";
  if (qtd <= 25) return "11-25";
  if (qtd <= 50) return "26-50";
  return "51+";
}

function mascaraCnpj(valor: string): string {
  const d = somenteDigitos(valor).slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

/** (11) 99999-9999 ou (11) 9999-9999 enquanto digita. */
function mascaraTelefone(valor: string): string {
  const d = somenteDigitos(valor)
    .replace(/^55(?=\d{10,11}$)/, "")
    .slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function Opcoes<T extends string>({
  nome,
  opcoes,
  valor,
  aoEscolher,
  rotulo,
  colunas = 2,
}: {
  nome: string;
  opcoes: readonly T[];
  valor: T | null;
  aoEscolher: (v: T) => void;
  rotulo: (v: T) => string;
  colunas?: number;
}) {
  return (
    <div
      role="radiogroup"
      aria-labelledby={`${nome}-rotulo`}
      className={cn("grid gap-2", colunas === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2")}
    >
      {opcoes.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={valor === o}
          onClick={() => aoEscolher(o)}
          className={cn(
            "min-h-11 rounded-md border px-3 py-2 text-sm transition-colors",
            valor === o
              ? "border-primary bg-primary/10 font-medium text-foreground"
              : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground",
          )}
        >
          {rotulo(o)}
        </button>
      ))}
    </div>
  );
}

function Campo({ id, rotulo, children }: { id: string; rotulo: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} id={`${id}-rotulo`}>
        {rotulo}
      </Label>
      {children}
    </div>
  );
}

function SolicitarAcesso() {
  const busca = Route.useSearch();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [faixa, setFaixa] = useState<Faixa | null>(faixaDe(busca.usuarios));
  const [modulo, setModulo] = useState<Modulo | null>(busca.modulo ?? null);
  const [integracao, setIntegracao] = useState<"sim" | "nao" | null>(null);
  const [integracaoQual, setIntegracaoQual] = useState("");
  const [terceiros, setTerceiros] = useState<"sim" | "nao" | null>(null);
  const [terceirosQual, setTerceirosQual] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!cnpjValido(somenteDigitos(cnpj))) return setErro("CNPJ inválido. Confira os números.");
    if (!faixa) return setErro("Escolha quantos usuários vão usar o sistema.");
    if (!modulo) return setErro("Escolha o que a empresa quer usar.");
    if (!integracao) return setErro("Diga se haverá integração com algum sistema.");
    if (!terceiros) return setErro("Diga se empresas terceiras vão abrir chamados.");
    setEnviando(true);
    try {
      await solicitarAcessoFn({
        data: {
          nome,
          email,
          telefone,
          empresa,
          cnpj: somenteDigitos(cnpj),
          faixa,
          modulo,
          integracao: integracao === "sim",
          integracaoQual,
          terceiros: terceiros === "sim",
          terceirosQual,
          mensagem,
          ...(busca.cupom ? { cupom: busca.cupom } : {}),
        },
      });
      setEnviado(true);
      window.scrollTo({ top: 0 });
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível enviar agora.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen justify-center bg-background px-4 py-10">
      <div className="w-full max-w-xl">
        <div className="mb-8 flex justify-center">
          <img src={logo} alt="BeagleOne" width={384} height={384} className="h-20 w-auto" />
        </div>

        {enviado ? (
          <div className="rounded-lg border border-border bg-card p-8 text-center">
            <CheckCircle2 className="mx-auto size-10 text-success" />
            <h1 className="mt-4 text-xl font-semibold">Recebemos a sua solicitação</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Nossa equipe vai entrar em contato pelo e-mail{" "}
              <b className="text-foreground">{email}</b> para entender a operação da {empresa} e
              liberar o acesso. Enviamos uma confirmação para você.
            </p>
            <a
              href="https://beagleone.com.br"
              className="mt-6 inline-flex h-11 items-center justify-center rounded-md border border-border px-5 text-sm font-medium hover:bg-secondary"
            >
              Voltar para o site
            </a>
          </div>
        ) : (
          <form
            onSubmit={enviar}
            className="space-y-6 rounded-lg border border-border bg-card p-6 sm:p-8"
          >
            <div>
              <h1 className="text-xl font-semibold">Solicitar acesso</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Conte um pouco sobre a sua empresa. Nossa equipe entra em contato para liberar o
                acesso.
              </p>
            </div>

            <fieldset className="space-y-4">
              <legend className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Seus dados
              </legend>
              <Campo id="nome" rotulo="Seu nome">
                <Input
                  id="nome"
                  required
                  autoComplete="name"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                />
              </Campo>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo id="email" rotulo="E-mail corporativo">
                  <Input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </Campo>
                <Campo id="telefone" rotulo="Telefone ou WhatsApp">
                  <Input
                    id="telefone"
                    type="tel"
                    autoComplete="tel"
                    value={telefone}
                    inputMode="tel"
                    placeholder="(00) 00000-0000"
                    onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
                  />
                </Campo>
              </div>
            </fieldset>

            <fieldset className="space-y-4">
              <legend className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Empresa
              </legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo id="empresa" rotulo="Nome da empresa">
                  <Input
                    id="empresa"
                    required
                    autoComplete="organization"
                    value={empresa}
                    onChange={(e) => setEmpresa(e.target.value)}
                  />
                </Campo>
                <Campo id="cnpj" rotulo="CNPJ">
                  <Input
                    id="cnpj"
                    required
                    inputMode="numeric"
                    placeholder="00.000.000/0000-00"
                    value={cnpj}
                    onChange={(e) => setCnpj(mascaraCnpj(e.target.value))}
                  />
                </Campo>
              </div>
              <Campo id="faixa" rotulo="Quantos usuários vão usar o sistema?">
                <Opcoes
                  nome="faixa"
                  opcoes={FAIXAS_USUARIOS}
                  valor={faixa}
                  aoEscolher={setFaixa}
                  rotulo={(v) => NOME_FAIXA[v].replace(" usuários", "")}
                  colunas={4}
                />
                <p className="text-xs text-muted-foreground">
                  Conta quem atende chamados ou gerencia projetos. Quem só abre chamado não conta.
                </p>
              </Campo>
              <Campo id="modulo" rotulo="O que a empresa quer usar?">
                <Opcoes
                  nome="modulo"
                  opcoes={MODULOS_INTERESSE}
                  valor={modulo}
                  aoEscolher={setModulo}
                  rotulo={(v) => NOME_MODULO[v]}
                />
              </Campo>
            </fieldset>

            <fieldset className="space-y-4">
              <legend className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Operação
              </legend>
              <Campo id="integracao" rotulo="Vai integrar com algum sistema que vocês já usam?">
                <Opcoes
                  nome="integracao"
                  opcoes={["sim", "nao"] as const}
                  valor={integracao}
                  aoEscolher={setIntegracao}
                  rotulo={(v) => (v === "sim" ? "Sim" : "Não")}
                />
                {integracao === "sim" ? (
                  <Input
                    aria-label="Qual sistema?"
                    placeholder="Qual? Ex.: GLPI, ERP, Active Directory, sistema próprio"
                    value={integracaoQual}
                    onChange={(e) => setIntegracaoQual(e.target.value.slice(0, 500))}
                  />
                ) : null}
              </Campo>
              <Campo id="terceiros" rotulo="Empresas terceiras vão abrir chamados no sistema?">
                <Opcoes
                  nome="terceiros"
                  opcoes={["sim", "nao"] as const}
                  valor={terceiros}
                  aoEscolher={setTerceiros}
                  rotulo={(v) => (v === "sim" ? "Sim" : "Não")}
                />
                {terceiros === "sim" ? (
                  <Input
                    aria-label="Quais empresas?"
                    placeholder="Quais ou quantas? Ex.: 2 prestadoras de manutenção"
                    value={terceirosQual}
                    onChange={(e) => setTerceirosQual(e.target.value.slice(0, 500))}
                  />
                ) : null}
              </Campo>
              <Campo
                id="mensagem"
                rotulo={
                  <>
                    Algo mais que devemos saber?{" "}
                    <span className="font-normal text-muted-foreground">(opcional)</span>
                  </>
                }
              >
                <Textarea
                  id="mensagem"
                  rows={3}
                  value={mensagem}
                  onChange={(e) => setMensagem(e.target.value.slice(0, 2000))}
                />
              </Campo>
            </fieldset>

            {erro ? (
              <p role="alert" className="text-sm text-destructive">
                {erro}
              </p>
            ) : null}

            <Button type="submit" className="h-11 w-full" disabled={enviando}>
              {enviando ? <Loader2 className="size-4 animate-spin" /> : null}
              Enviar solicitação
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Usamos estes dados só para falar com você sobre o acesso. Veja a{" "}
              <a
                href="https://beagleone.com.br/privacidade"
                className="underline hover:text-primary"
              >
                política de privacidade
              </a>
              .
            </p>
            <Link
              to="/login"
              className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground hover:text-primary"
            >
              <ArrowLeft className="size-3.5" /> Já tenho acesso
            </Link>
          </form>
        )}
      </div>
    </div>
  );
}
