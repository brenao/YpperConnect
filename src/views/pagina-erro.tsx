import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import {
  AlertTriangle,
  Copy,
  Check,
  FolderKanban,
  LayoutDashboard,
  RotateCw,
  Search,
  Ticket,
  WifiOff,
} from "lucide-react";

import beagle from "@/assets/beagle-erro.webp";
import { registrarErroTelaFn } from "@/services/erros.functions";

/**
 * Páginas de erro com o Beagle.
 *
 * Regras: o Beagle aparece em toda falha, com um selo que diz o tipo;
 * título leve, explicação séria, sem culpar a pessoa; sempre uma saída.
 * Usa as cores do tema, então vale para claro e escuro.
 */

const BASE = import.meta.env.BASE_URL; // termina em "/"
const LARANJA = "#f98a11"; // o ponto laranja da marca

type Selo = "alerta" | "lupa" | "sem-sinal";

function Beagle({ selo, apagado }: { selo: Selo; apagado?: boolean }) {
  const cor =
    selo === "alerta"
      ? { background: LARANJA, color: "#081018" }
      : selo === "lupa"
        ? undefined
        : { background: "var(--muted-foreground)", color: "var(--background)" };
  const Icone = selo === "alerta" ? AlertTriangle : selo === "lupa" ? Search : WifiOff;
  return (
    <div className="relative flex size-40 items-center justify-center rounded-full border border-border bg-card sm:size-56">
      <img
        src={beagle}
        alt="Beagle do BeagleOne"
        className={`h-auto w-[132px] sm:w-[176px] ${apagado ? "opacity-55" : ""}`}
      />
      <span
        className={`absolute bottom-2 right-1 flex size-11 items-center justify-center rounded-full border-4 border-background sm:bottom-3.5 sm:right-2.5 sm:size-[52px] ${
          selo === "lupa" ? "bg-primary text-primary-foreground" : ""
        }`}
        style={cor}
      >
        <Icone className="size-5 sm:size-6" strokeWidth={2.4} aria-hidden />
      </span>
    </div>
  );
}

function Moldura({
  selo,
  apagado,
  rotulo,
  titulo,
  texto,
  children,
}: {
  selo: Selo;
  apagado?: boolean;
  rotulo: string;
  titulo: string;
  texto: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 py-12 text-foreground">
      <div className="flex w-full max-w-[640px] flex-col items-center text-center">
        <Beagle selo={selo} apagado={apagado ?? false} />
        <p className="mt-6 font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground sm:mt-7 sm:text-[13px]">
          {rotulo}
        </p>
        <h1 className="mt-2 text-[28px] font-bold leading-tight tracking-tight sm:mt-2.5 sm:text-[40px]">
          {titulo}
        </h1>
        <p className="mt-3 max-w-[520px] text-base leading-relaxed text-muted-foreground sm:mt-3.5 sm:text-[17px]">
          {texto}
        </p>
        {children}
      </div>
    </div>
  );
}

const botaoPrincipal =
  "inline-flex h-12 items-center justify-center gap-2.5 rounded-xl bg-primary px-[22px] text-base font-semibold text-primary-foreground transition-colors hover:bg-primary/90";
const botaoSecundario =
  "inline-flex h-12 items-center justify-center rounded-xl border border-border bg-background px-[22px] text-base font-semibold text-foreground transition-colors hover:bg-accent";
const link = "font-medium text-primary underline-offset-4 hover:underline";

function gerarCodigo(): string {
  const hex = () =>
    Math.floor(Math.random() * 0x10000)
      .toString(16)
      .toUpperCase()
      .padStart(4, "0");
  return `BO-${hex()}-${hex()}`;
}

function texto(v: unknown, max: number): string {
  return String(v ?? "").slice(0, max);
}

/** Falha ao montar a tela (erro 500 do lado do navegador ou do servidor). */
export function TelaErroInesperado({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  const [codigo] = useState(gerarCodigo);
  const [copiado, setCopiado] = useState(false);
  const registrado = useRef(false);

  useEffect(() => {
    console.error(`[${codigo}]`, error);
    if (registrado.current) return;
    registrado.current = true;
    const e = error instanceof Error ? error : null;
    void registrarErroTelaFn({
      data: {
        codigo,
        mensagem: texto(e?.message ?? error, 500),
        pilha: e?.stack ? texto(e.stack, 4000) : undefined,
        endereco: texto(typeof window !== "undefined" ? window.location.href : "", 500),
      },
    }).catch(() => undefined);
  }, [codigo, error]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      /* sem permissão de área de transferência: o código segue visível */
    }
  }

  return (
    <Moldura
      selo="alerta"
      rotulo="Algo deu errado"
      titulo="Opa, o Beagle tropeçou nesta tela."
      texto="Não foi algo que você fez. O que já estava salvo continua salvo. Tente abrir de novo em alguns segundos."
    >
      <div className="mt-7 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:justify-center">
        <button
          type="button"
          className={botaoPrincipal}
          onClick={() => {
            void router.invalidate();
            reset();
          }}
        >
          <RotateCw className="size-[18px]" strokeWidth={2.2} aria-hidden />
          Tentar de novo
        </button>
        <a href={BASE} className={botaoSecundario}>
          Voltar para a visão geral
        </a>
      </div>

      <div className="mt-9 flex w-full flex-col items-center gap-3.5 border-t border-border pt-6">
        <p className="text-[15px] text-muted-foreground">
          Continua acontecendo?{" "}
          <a href={`${BASE}status`} className={link}>
            Veja o status do sistema
          </a>{" "}
          ou{" "}
          <a href={`${BASE}chamados`} className={link}>
            abra um chamado
          </a>{" "}
          com o código abaixo.
        </p>
        <div className="flex items-center gap-3 rounded-[10px] border border-border bg-card py-1.5 pl-3.5 pr-1.5">
          <span className="text-[13px] text-muted-foreground">Código do erro</span>
          <span className="font-mono text-sm">{codigo}</span>
          <button
            type="button"
            onClick={copiar}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-[13px] font-medium transition-colors hover:bg-accent"
          >
            {copiado ? (
              <Check className="size-3.5" aria-hidden />
            ) : (
              <Copy className="size-3.5" aria-hidden />
            )}
            {copiado ? "Copiado" : "Copiar"}
          </button>
        </div>
      </div>
    </Moldura>
  );
}

const ATALHOS = [
  { href: "", titulo: "Visão geral", texto: "Seu painel do dia", Icone: LayoutDashboard },
  { href: "chamados", titulo: "Chamados", texto: "Fila e atendimentos", Icone: Ticket },
  { href: "projetos", titulo: "Projetos", texto: "Cronogramas e quadros", Icone: FolderKanban },
];

/** Endereço que não existe (404). */
export function TelaNaoEncontrada() {
  const assunto = encodeURIComponent("Link quebrado no BeagleOne");
  const corpo = encodeURIComponent(
    `Cheguei em uma página que não existe: ${typeof window !== "undefined" ? window.location.href : ""}`,
  );
  return (
    <Moldura
      selo="lupa"
      rotulo="Erro 404 · página não encontrada"
      titulo="O Beagle farejou tudo e não achou esta página."
      texto="O endereço pode ter mudado ou o link chegou incompleto. Escolha por onde continuar:"
    >
      <div className="mt-7 grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
        {ATALHOS.map(({ href, titulo, texto: t, Icone }) => (
          <a
            key={titulo}
            href={`${BASE}${href}`}
            className="flex flex-col items-start gap-2.5 rounded-2xl border border-border bg-card p-[18px] text-left transition-colors hover:border-primary/60"
          >
            <Icone className="size-[22px] text-primary" strokeWidth={2} aria-hidden />
            <span className="text-base font-semibold">{titulo}</span>
            <span className="text-[13px] text-muted-foreground">{t}</span>
          </a>
        ))}
      </div>
      <p className="mt-7 text-[15px] text-muted-foreground">
        Chegou aqui por um link do sistema?{" "}
        <a
          href={`mailto:contato@beagleone.com.br?subject=${assunto}&body=${corpo}`}
          className={link}
        >
          Avise a gente
        </a>{" "}
        para corrigirmos.
      </p>
    </Moldura>
  );
}

/**
 * Sem internet: cobre a tela depois de 3 s offline (quedas curtas não
 * piscam a tela), tenta reconectar a cada 5 s e, quando volta, some e
 * recarrega os dados da tela.
 */
export function AvisoSemConexao() {
  const router = useRouter();
  const [offline, setOffline] = useState(false);
  const [segundos, setSegundos] = useState(5);

  useEffect(() => {
    let atraso: ReturnType<typeof setTimeout> | undefined;
    const caiu = () => {
      clearTimeout(atraso);
      atraso = setTimeout(() => setOffline(true), 3000);
    };
    const voltou = () => {
      clearTimeout(atraso);
      setOffline((estava) => {
        if (estava) void router.invalidate();
        return false;
      });
    };
    if (!navigator.onLine) caiu();
    window.addEventListener("offline", caiu);
    window.addEventListener("online", voltou);
    return () => {
      clearTimeout(atraso);
      window.removeEventListener("offline", caiu);
      window.removeEventListener("online", voltou);
    };
  }, [router]);

  async function testar() {
    try {
      await fetch(`${BASE}beagleone-mark.svg?t=${Date.now()}`, { cache: "no-store" });
      setOffline(false);
      void router.invalidate();
    } catch {
      setSegundos(5);
    }
  }

  useEffect(() => {
    if (!offline) return;
    setSegundos(5);
    const t = setInterval(() => {
      setSegundos((s) => {
        if (s <= 1) {
          void testar();
          return 5;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline]);

  if (!offline) return null;

  return (
    <div className="fixed inset-0 z-[100]" role="alertdialog" aria-live="assertive">
      <Moldura
        selo="sem-sinal"
        apagado
        rotulo="Sem conexão com a internet"
        titulo="O Beagle perdeu o rastro da rede."
        texto="Confira o Wi-Fi ou o cabo. Assim que a conexão voltar, a tela recarrega sozinha."
      >
        <div className="mt-7 inline-flex items-center gap-2.5 rounded-full border border-border bg-card px-4 py-2.5">
          <span className="size-2.5 animate-pulse rounded-full" style={{ background: LARANJA }} />
          <span className="text-sm">Tentando reconectar… próxima tentativa em {segundos} s</span>
        </div>
        <div className="mt-5">
          <button type="button" className={botaoSecundario} onClick={() => void testar()}>
            Tentar agora
          </button>
        </div>
      </Moldura>
    </div>
  );
}
