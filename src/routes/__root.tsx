import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  redirect,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { type ReactNode } from "react";

import appCss from "../styles.css?url";
import { ThemeProvider } from "../lib/theme";
import { Toaster } from "../components/ui/sonner";
import { sessaoComCache } from "@/lib/sessao-cache";
import { planoPro, rotaExigePro, rotaNoPlano } from "@/models/plano";
import { AvisoSemConexao, TelaErroInesperado, TelaNaoEncontrada } from "@/views/pagina-erro";

/** Rotas abertas: não exigem sessão. */
const ROTAS_PUBLICAS = [
  "/login",
  "/auth/confirm",
  "/auth/callback",
  "/contratar",
  "/esqueci-senha",
  "/primeiro-acesso",
  "/solicitar-acesso",
  // Avaliação do atendimento pelo link do e-mail: a assinatura do link é a credencial.
  "/avaliar",
  // Páginas públicas de confiança.
  "/status",
  "/politica-seguranca",
];
/** Prefixos públicos (com parâmetro). */
const PREFIXOS_PUBLICOS = ["/indicacao/"];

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
    const sessao = await sessaoComCache();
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
    // Tela do Pro numa empresa Essencial: leva para a Assinatura, que
    // mostra o que o Pro inclui e como mudar de plano.
    if (rotaExigePro(caminho) && !planoPro(sessao.plano)) {
      throw redirect({ to: "/assinatura", search: { recurso: caminho } });
    }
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
  notFoundComponent: TelaNaoEncontrada,
  errorComponent: TelaErroInesperado,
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
        <AvisoSemConexao />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
