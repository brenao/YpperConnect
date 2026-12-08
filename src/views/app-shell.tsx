import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Ticket,
  GitPullRequestArrow,
  BookOpen,
  Boxes,
  GanttChartSquare,
  Inbox,
  ShieldCheck,
  Sparkles,
  PieChart,
  Users,
  Settings,
  KeyRound,
  LogOut,
  Building2,
  CreditCard,
  Server,
  CalendarDays,
  Mail,
  UserCog,
  Network,
  ChevronDown,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import logo from "@/assets/beagleone-logo.webp";
import { cn } from "@/lib/utils";
import { NewTicketDialog } from "./new-ticket-dialog";
import { ThemeToggle } from "./theme-toggle";
import { minhasPermissoesFn, usuarioAtualFn } from "@/services/cadastros.functions";
import { sairFn, sessaoFn, trocarTenantFn } from "@/services/sessao.functions";

/**
 * Portal externo de chamados. Mesma variável do botão "Abrir chamado".
 *
 * Quando existe, o atendimento mora fora deste sistema: o item Chamados
 * passa a ser uma saída para lá, e a Visão geral — que é um painel de
 * chamados — deixa de fazer sentido no menu.
 */
const PORTAL_CHAMADOS = (import.meta.env["VITE_URL_ABRIR_CHAMADO"] ?? "").trim();

/**
 * A ordem do menu é a da jornada, não a do histórico do produto.
 *
 * Visão diretoria vem primeiro porque é a tela inicial de quem tem
 * acesso a ela — a raiz redireciona para lá. Um item de menu que é o
 * destino padrão e aparece no meio da lista faz a pessoa procurar onde
 * já está.
 */
const nav = [
  { to: "/diretoria", label: "Visão diretoria", icon: PieChart },
  { to: "/", label: "Visão geral", icon: LayoutDashboard },
  { to: "/chamados", label: "Chamados", icon: Ticket },
  { to: "/mudancas", label: "Mudanças", icon: GitPullRequestArrow },
  { to: "/backlog", label: "Backlog de Projetos", icon: Inbox },
  { to: "/projetos", label: "Projetos e cronograma", icon: GanttChartSquare },
  { to: "/recursos", label: "Recursos e capacidade", icon: Users },
  { to: "/catalogo", label: "Catálogo de serviços", icon: Boxes },
  { to: "/conhecimento", label: "Base de conhecimento", icon: BookOpen },
  { to: "/governanca", label: "Governança ITIL", icon: ShieldCheck },
  { to: "/assistente", label: "Assistente IA", icon: Sparkles },
] as const;

/**
 * Administração em grupo, com uma página por assunto.
 *
 * `modulo` é a chave de perfil_modulos que libera o item: as páginas de
 * cadastro seguem "/administracao" e Perfis de acesso segue "/permissoes",
 * as mesmas chaves de antes — nenhum perfil precisa ser reconfigurado.
 */
const navAdministracao = [
  { to: "/administracao/usuarios", label: "Usuários", icon: UserCog, modulo: "/administracao" },
  {
    to: "/administracao/departamentos",
    label: "Departamentos",
    icon: Network,
    modulo: "/administracao",
  },
  { to: "/permissoes", label: "Perfis de acesso", icon: KeyRound, modulo: "/permissoes" },
  { to: "/administracao/sistemas", label: "Sistemas", icon: Server, modulo: "/administracao" },
  {
    to: "/administracao/calendario",
    label: "Calendário",
    icon: CalendarDays,
    modulo: "/administracao",
  },
  {
    to: "/administracao/fornecedores",
    label: "Fornecedores",
    icon: Building2,
    modulo: "/administracao",
  },
  { to: "/assinatura", label: "Assinatura", icon: CreditCard, modulo: "/administracao" },
  {
    to: "/administracao/notificacoes",
    label: "Notificações",
    icon: Mail,
    modulo: "/administracao",
  },
] as const;

/**
 * Grupo recolhível do menu. Abre sozinho quando a página atual é dele,
 * para a pessoa ver onde está; fora dele, abre e fecha pelo título.
 */
function GrupoAdministracao({
  itens,
  pathname,
}: {
  itens: readonly (typeof navAdministracao)[number][];
  pathname: string;
}) {
  const dentro = itens.some((i) => pathname.startsWith(i.to));
  const [aberto, setAberto] = useState(dentro);
  const expandido = aberto || dentro;

  return (
    <div>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={expandido}
        className={cn(
          "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
          dentro
            ? "text-sidebar-foreground"
            : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
        )}
      >
        <Settings className="size-4" />
        Administração
        <ChevronDown
          className={cn("ml-auto size-4 transition-transform", expandido ? "" : "-rotate-90")}
        />
      </button>
      {expandido ? (
        <div className="ml-5 mt-1 flex flex-col gap-1 border-l border-sidebar-border pl-2">
          {itens.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm transition-colors",
                pathname.startsWith(item.to)
                  ? "bg-sidebar-accent text-sidebar-primary"
                  : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
              )}
            >
              <item.icon className="size-4" />
              {item.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Encerra a sessão e volta para o login.
 *
 * O cache do React Query é descartado junto: sem isso, a próxima pessoa
 * a usar o mesmo navegador veria por um instante os dados da anterior.
 */
function BotaoSair() {
  const router = useRouter();
  const queryClient = useQueryClient();

  return (
    <button
      type="button"
      title="Sair"
      aria-label="Sair"
      onClick={async () => {
        await sairFn();
        queryClient.clear();
        await router.invalidate();
        await router.navigate({ to: "/login" });
      }}
      className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
    >
      <LogOut className="size-4" />
    </button>
  );
}

/**
 * Empresa em que a pessoa está trabalhando.
 *
 * Com uma empresa só (instalação de um cliente), é apenas o nome. Com várias, vira
 * seletor; trocar descarta todo o cache, para nenhum dado de uma empresa
 * aparecer na tela da outra.
 */
function SeletorEmpresa() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const atual = sessao.data?.tenant;
  const empresas = sessao.data?.tenants ?? [];

  if (!atual) return null;

  if (empresas.length <= 1) {
    return (
      <span className="hidden items-center gap-1.5 text-xs text-muted-foreground md:inline-flex">
        <Building2 className="size-3.5" />
        {atual.nome}
      </span>
    );
  }

  return (
    <label className="hidden items-center gap-1.5 md:inline-flex">
      <Building2 className="size-3.5 text-muted-foreground" />
      <span className="sr-only">Empresa</span>
      <select
        value={atual.slug}
        onChange={async (e) => {
          await trocarTenantFn({ data: { slug: e.target.value } });
          queryClient.clear();
          await router.invalidate();
        }}
        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
      >
        {empresas.map((t) => (
          <option key={t.slug} value={t.slug}>
            {t.nome}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Aviso do plano no topo de todas as telas: teste, pagamento pendente ou
 * somente leitura. Some quando a assinatura está em dia.
 */
function FaixaPlano() {
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const p = sessao.data?.plano;
  if (!p || p.cortesia) return null;

  let texto: string | null = null;
  let classe = "border-primary/30 bg-primary/5";
  if (p.status === "teste" && p.acesso !== "bloqueado" && p.testeAte) {
    const dias = Math.ceil(
      (new Date(`${p.testeAte}T23:59:59`).getTime() - Date.now()) / 86_400_000,
    );
    texto = `Teste grátis: ${dias} ${dias === 1 ? "dia restante" : "dias restantes"}.`;
  } else if (p.acesso === "total_com_aviso") {
    texto = "Pagamento pendente. Regularize para evitar o modo somente leitura.";
    classe = "border-warning/40 bg-warning/10";
  } else if (p.acesso === "somente_leitura") {
    texto = "Modo somente leitura: há um pagamento em atraso. Nenhuma alteração será gravada.";
    classe = "border-destructive/40 bg-destructive/10";
  }
  if (!texto) return null;

  return (
    <div className={cn("mx-4 mt-3 rounded-lg border px-4 py-2 text-sm sm:mx-6", classe)}>
      {texto}{" "}
      <Link to="/assinatura" className="font-medium text-primary hover:underline">
        Ver assinatura
      </Link>
    </div>
  );
}

export function AppShell({
  title,
  subtitle,
  trilha,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Seção acima do título (ex.: "Administração"), para a pessoa saber onde está. */
  trilha?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const usuario = useQuery({ queryKey: ["usuario-atual"], queryFn: () => usuarioAtualFn() });
  const permissoes = useQuery({
    queryKey: ["minhas-permissoes"],
    queryFn: () => minhasPermissoesFn(),
  });

  // Enquanto carrega, mostra o menu inteiro: esconder e depois revelar
  // produz um piscar desagradável a cada navegação.
  const modulos = permissoes.data?.modulos;
  const permitidos = modulos ? nav.filter((item) => modulos.includes(item.to)) : nav;
  // Operadores da plataforma (equipe Ypper Tech) veem o cadastro de empresas.
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const operador = sessao.data?.adminPlataforma === true;

  const adminPermitidos = modulos
    ? navAdministracao.filter((item) => modulos.includes(item.modulo))
    : navAdministracao;

  // Com portal externo, a Visão geral sai: ela é o painel de chamados, e
  // a raiz virou apenas desvio para a tela de projetos.
  const visibleNav =
    PORTAL_CHAMADOS === "" ? permitidos : permitidos.filter((item) => item.to !== "/");

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-4 py-6 lg:flex">
        {/* Sem divisória sob a marca: ela encontrava a borda da sidebar
            num T e o canto competia com o logotipo. A própria borda do
            <aside> já separa navegação de conteúdo, e o espaço abaixo
            faz o trabalho que a linha fazia — com menos ruído. */}
        <Link to="/" aria-label="BeagleOne" className="mb-8 flex justify-center">
          <img src={logo} alt="BeagleOne" width={384} height={384} className="h-24 w-auto" />
        </Link>

        <nav className="flex flex-1 flex-col gap-1">
          {visibleNav.map((item) => {
            const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
            const classe = cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-primary"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
            );

            // Chamados sai do sistema quando há portal: <a> e não <Link>,
            // senão o router tentaria casar a URL com uma rota daqui.
            if (item.to === "/chamados" && PORTAL_CHAMADOS !== "") {
              return (
                <a key={item.to} href={PORTAL_CHAMADOS} className={classe}>
                  <item.icon className="size-4" />
                  {item.label}
                </a>
              );
            }

            return (
              <Link key={item.to} to={item.to} className={classe}>
                <item.icon className="size-4" />
                {item.label}
              </Link>
            );
          })}
          {adminPermitidos.length > 0 ? (
            <GrupoAdministracao itens={adminPermitidos} pathname={pathname} />
          ) : null}
          {sessao.data?.afiliado ? (
            <Link
              to="/afiliado"
              className="mt-4 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
            >
              <CreditCard className="size-4" />
              Portal do afiliado
            </Link>
          ) : null}
          {operador ? (
            <div className="mt-4">
              <p className="px-3 pb-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                Plataforma
              </p>
              <Link
                to="/plataforma/empresas"
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                  pathname.startsWith("/plataforma/empresas")
                    ? "bg-sidebar-accent text-sidebar-primary"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                )}
              >
                <Building2 className="size-4" />
                Empresas
              </Link>
              <Link
                to="/plataforma/comercial"
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                  pathname.startsWith("/plataforma/comercial")
                    ? "bg-sidebar-accent text-sidebar-primary"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                )}
              >
                <CreditCard className="size-4" />
                Comercial
              </Link>
            </div>
          ) : null}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* O cabeçalho não quebra linha: telas com muitas ações — o
            projeto tem meia dúzia — faziam o grupo da direita cair para
            a segunda linha, e ali o justify-between deixava de empurrar
            para a borda. Título espremível e grupo com ml-auto colam a
            identidade na direita em qualquer largura. */}
        <header className="sticky top-0 z-20 flex items-center gap-4 border-b border-border bg-background/80 px-6 py-4 backdrop-blur">
          <div className="min-w-0 flex-1">
            {trilha ? <p className="truncate text-xs text-muted-foreground">{trilha} /</p> : null}
            <h1 className="truncate text-lg font-semibold">{title}</h1>
            {subtitle ? <p className="truncate text-sm text-muted-foreground">{subtitle}</p> : null}
          </div>
          <div className="ml-auto flex shrink-0 items-center justify-end gap-2">
            {actions}
            <ThemeToggle />
            <NewTicketDialog />

            {/* Identidade e saída ficam na ponta direita, separadas das
                ações da tela: são do usuário, não do que ele está vendo.
                A divisória marca essa troca de assunto. */}
            <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
            <SeletorEmpresa />
            {usuario.data ? (
              <span className="hidden text-right sm:block">
                <span className="block text-xs font-medium leading-tight">{usuario.data.nome}</span>
                <span className="block text-[11px] leading-tight text-muted-foreground">
                  {usuario.data.admin ? "Administrador" : "Usuário"}
                </span>
              </span>
            ) : null}
            <BotaoSair />
          </div>
        </header>

        <nav className="flex gap-1 overflow-x-auto border-b border-border px-4 py-2 lg:hidden">
          {visibleNav.map((item) => {
            const classe = "whitespace-nowrap rounded-md px-3 py-1.5 text-xs text-muted-foreground";

            if (item.to === "/chamados" && PORTAL_CHAMADOS !== "") {
              return (
                <a key={item.to} href={PORTAL_CHAMADOS} className={classe}>
                  {item.label}
                </a>
              );
            }

            return (
              <Link key={item.to} to={item.to} className={classe}>
                {item.label}
              </Link>
            );
          })}
          {adminPermitidos.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="whitespace-nowrap rounded-md px-3 py-1.5 text-xs text-muted-foreground"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <FaixaPlano />
        <main className="flex-1 px-6 py-6">{children}</main>
      </div>
    </div>
  );
}
