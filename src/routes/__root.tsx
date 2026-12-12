import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  redirect,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { type ReactNode } from "react";

import appCss from "../styles.css?url";
import { ThemeProvider } from "../lib/theme";
import { Toaster } from "../components/ui/sonner";
import { sessaoFn } from "../services/sessao.functions";
import { rotaNoPlano } from "@/models/plano";

/** Rotas abertas: não exigem sessão. */
const ROTAS_PUBLICAS = [
  "/login",
  "/auth/confirm",
  "/auth/callback",
  "/contratar",
  "/esqueci-senha",
  // Avaliação do atendimento pelo link do e-mail: a assinatura do link é a credencial.
  "/avaliar",
  // Páginas públicas de confiança.
  "/status",
  "/politica-seguranca",
];
/** Prefixos públicos (com parâmetro). */
const PREFIXOS_PUBLICOS = ["/indicacao/"];

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          O endereço que você abriu não existe ou foi movido.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Ir para a visão geral
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Esta página não carregou
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Ocorreu uma falha ao montar a tela. Tente carregar novamente ou volte para a visão geral.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Carregar novamente
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ir para a visão geral
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  /**
   * Guarda de autenticação de todas as páginas.
   *
   * Roda no servidor no primeiro acesso (SSR) e no navegador a cada
   * navegação, sempre perguntando ao servidor: a sessão mora em cookie
   * httpOnly, que o JavaScript da página não consegue ler.
   *
   * Isto só decide o que MOSTRAR. Quem protege os dados é o RLS no
   * banco — uma tela aberta sem sessão não traria dado nenhum.
   */
  beforeLoad: async ({ location }) => {
    if (ROTAS_PUBLICAS.some((rota) => location.pathname.endsWith(rota))) return;
    if (PREFIXOS_PUBLICOS.some((p) => location.pathname.includes(p))) return;
    const sessao = await sessaoFn();
    // Portal do afiliado e definição de senha: basta estar logado (não
    // precisa de empresa; o afiliado não tem nenhuma).
    if (location.pathname.includes("/afiliado") || location.pathname.endsWith("/definir-senha")) {
      if (sessao.estado === "anonimo") throw redirect({ to: "/login" });
      return;
    }
    // Duas etapas: primeiro o código (ou o cadastro, se a empresa exige).
    if (sessao.estado === "verificar_2fa") {
      if (location.pathname.endsWith("/verificar-2fa")) return;
      throw redirect({ to: "/verificar-2fa" });
    }
    if (sessao.estado === "cadastrar_2fa") {
      if (location.pathname.endsWith("/minha-conta")) return;
      throw redirect({ to: "/minha-conta" });
    }
    if (location.pathname.endsWith("/verificar-2fa")) throw redirect({ to: "/" });
    if (sessao.estado !== "ok") throw redirect({ to: "/login" });
    if (location.pathname.endsWith("/minha-conta")) return;

    // Plano: sem acesso, ou rota de módulo não contratado, vai para a
    // assinatura. Administração e plataforma ficam abertas para regularizar.
    const caminho = location.pathname;
    const livre = ["/assinatura", "/administracao", "/permissoes", "/plataforma"].some((r) =>
      caminho.includes(r),
    );
    if (livre) return;
    if (sessao.plano.acesso === "bloqueado" || !rotaNoPlano(caminho, sessao.plano)) {
      throw redirect({ to: "/assinatura" });
    }
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "BeagleOne · Gestão de TI e Projetos" },
      {
        name: "description",
        content:
          "BeagleOne: plataforma de governança de TI com chamados ITIL, catálogo de serviços, base de conhecimento e gestão de projetos.",
      },
      { name: "author", content: "BeagleOne" },
      { property: "og:title", content: "BeagleOne · Gestão de TI e Projetos" },
      {
        property: "og:description",
        content:
          "Governança de TI ponta a ponta: chamados ITIL, SLA, catálogo, conhecimento e cronogramas de projeto.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      /**
       * O caminho acompanha o prefixo de publicação.
       *
       * Absoluto, o favicon apontava para a raiz do domínio e some em
       * produção: a aplicação é servida sob /beagleone/, e o navegador
       * procurava o arquivo um nível acima de onde ele está.
       *
       * BASE_URL é o mesmo valor que o router usa, vindo do `base` do
       * vite.config.ts — e já termina em barra, por isso o nome do
       * arquivo entra sem barra na frente.
       */
      {
        rel: "icon",
        href: `${import.meta.env.BASE_URL}beagleone-mark.svg`,
        type: "image/svg+xml",
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('govti.theme');if(t==='light'){document.documentElement.classList.remove('dark');document.documentElement.classList.add('light');document.documentElement.style.colorScheme='light';}}catch(e){}",
          }}
        />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        {/* Obrigatório: as rotas filhas renderizam aqui. Remover <Outlet /> quebra tudo. */}
        <Outlet />
        <Toaster />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
