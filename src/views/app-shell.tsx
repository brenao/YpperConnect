import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Ticket,
  GitPullRequestArrow,
  SearchCode,
  HardDrive,
  BarChart3,
  Plug,
  Palette,
  Lock,
  Activity,
  Bug,
  Timer,
  BookOpen,
  Boxes,
  GanttChartSquare,
  Grid2x2,
  Inbox,
  PauseCircle,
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
  type LucideIcon,
  FolderKanban,
  Handshake,
  LifeBuoy,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import logo from "@/assets/beagleone-logo.webp";
import { cn } from "@/lib/utils";
import { planoPro, rotaExigePro } from "@/models/plano";
import { BotaoApresentacao } from "@/views/apresentacao";
import { NewTicketDialog } from "./new-ticket-dialog";
import { ThemeToggle } from "./theme-toggle";
import { minhasPermissoesFn, usuarioAtualFn } from "@/services/cadastros.functions";
import { sairFn, sessaoFn, trocarTenantFn } from "@/services/sessao.functions";
import { resumoPortfolioFn } from "@/services/projetos.functions";
import type { ResumoPortfolio } from "@/repositories/projetos.repo";

/**
 * Portal externo de chamados. Mesma variável do botão "Abrir chamado".
 *
 * Quando existe, o atendimento mora fora deste sistema: o item Chamados
 * passa a ser uma saída para lá, e a Visão geral — que é um painel de
 * chamados — deixa de fazer sentido no menu.
 */
const PORTAL_CHAMADOS = (import.meta.env["VITE_URL_ABRIR_CHAMADO"] ?? "").trim();

/**
 * De onde sai o número ao lado do rótulo.
 *
 * Só as três listas de projeto têm contador, e cada uma conta um
 * conjunto que não se sobrepõe aos outros: o que aguarda decisão, o que
 * está andando e o que parou. Somados, são a carteira viva.
 *
 * Encerrados não entram em nenhum: eles vivem atrás do "mostrar
 * encerrados" da tela de projetos, e contá-los faria o menu crescer
 * para sempre com decisão que já aconteceu.
 *
 * Nenhum outro item recebe número. Contador em tudo vira ruído de
 * fundo, e aí ninguém lê nenhum.
 */
const CONTADOR: Partial<Record<string, (r: ResumoPortfolio) => number>> = {
  "/backlog": (r) => r.backlog,
  "/projetos": (r) => r.planejamento + r.execucao,
  "/paralisados": (r) => r.paralisado,
};

interface ItemMenu {
  to: string;
  label: string;
  icon: LucideIcon;
}

/**
 * Menu por assunto: ITSM, Projetos e Administração, cada um recolhível.
 *
 * Dentro de cada grupo, a ordem é a da jornada. Em Projetos, a Visão
 * diretoria vem primeiro (é a tela inicial de quem tem acesso a ela) e
 * as listas seguem o ciclo de vida: andando, aguardando decisão, parado.
 */
const navItsm: ItemMenu[] = [
  { to: "/", label: "Visão geral", icon: LayoutDashboard },
  { to: "/chamados", label: "Chamados", icon: Ticket },
  { to: "/catalogo", label: "Catálogo de serviços", icon: Boxes },
  { to: "/conhecimento", label: "Base de conhecimento", icon: BookOpen },
  { to: "/problemas", label: "Problemas", icon: SearchCode },
  { to: "/mudancas", label: "Mudanças", icon: GitPullRequestArrow },
  { to: "/ativos", label: "Ativos", icon: HardDrive },
  { to: "/governanca", label: "Governança ITIL", icon: ShieldCheck },
  { to: "/relatorios", label: "Relatórios", icon: BarChart3 },
];

const navProjetos: ItemMenu[] = [
  { to: "/matriz", label: "Matriz de priorização de projetos", icon: Grid2x2 },
  { to: "/projetos", label: "Em andamento", icon: GanttChartSquare },
  { to: "/backlog", label: "Backlog", icon: Inbox },
  { to: "/paralisados", label: "Paralisados", icon: PauseCircle },
  { to: "/recursos", label: "Recursos e capacidade", icon: Users },
];

/** Fora dos grupos: consolida ITSM e Projetos. */
const itemDiretoria: ItemMenu = { to: "/diretoria", label: "Visão diretoria", icon: PieChart };
/** Fora dos grupos: atende ITSM e Projetos. */
const itemAssistente: ItemMenu = { to: "/assistente", label: "Assistente IA", icon: Sparkles };

const nav: ItemMenu[] = [itemDiretoria, itemAssistente, ...navItsm, ...navProjetos];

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
    to: "/administracao/projetos",
    label: "Projetos",
    icon: FolderKanban,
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
  {
    to: "/administracao/personalizacao",
    label: "Personalização",
    icon: Palette,
    modulo: "/administracao",
  },
  {
    to: "/administracao/seguranca",
    label: "Segurança",
    icon: Lock,
    modulo: "/administracao",
  },
  {
    to: "/administracao/integracoes",
    label: "Integrações",
    icon: Plug,
    modulo: "/administracao",
  },
] as const;

/** Item já resolvido para o menu: contador, etiqueta Pro e link externo. */
interface ItemGrupo {
  to: string;
  label: string;
  icon: LucideIcon;
  contador?: number | null;
  pro?: boolean;
  /** Link para fora do sistema (portal de chamados). */
  href?: string;
}

function lerAberto(chave: string, padrao: boolean): boolean {
  try {
    const v = window.localStorage.getItem(`menu-${chave}`);
    return v === null ? padrao : v === "1";
  } catch {
    return padrao;
  }
}

function itemAtivo(to: string, pathname: string): boolean {
  return to === "/" ? pathname === "/" : pathname.startsWith(to);
}

/**
 * Grupo recolhível do menu. Abre sozinho quando a página atual é dele,
 * para a pessoa ver onde está; fora dele, abre e fecha pelo título e o
 * navegador lembra a escolha.
 */
function GrupoMenu({
  chave,
  titulo,
  icone: Icone,
  itens,
  pathname,
  abertoPadrao,
}: {
  chave: string;
  titulo: string;
  icone: LucideIcon;
  itens: ItemGrupo[];
  pathname: string;
  abertoPadrao: boolean;
}) {
  const dentro = itens.some((i) => itemAtivo(i.to, pathname));
  const [aberto, setAberto] = useState(abertoPadrao);
  useEffect(() => setAberto(lerAberto(chave, abertoPadrao)), [chave, abertoPadrao]);
  // Ao ENTRAR numa página do grupo ele abre, para a pessoa ver onde está.
  // Depois disso quem manda é o clique: dá para recolher mesmo estando
  // dentro dele (antes o grupo ficava preso aberto).
  useEffect(() => {
    if (dentro) setAberto(true);
  }, [dentro]);
  const expandido = aberto;

  function alternar() {
    const novo = !expandido;
    setAberto(novo);
    try {
      window.localStorage.setItem(`menu-${chave}`, novo ? "1" : "0");
    } catch {
      /* navegador sem armazenamento: só não lembra */
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={alternar}
        aria-expanded={expandido}
        className={cn(
          "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          dentro
            ? "text-sidebar-foreground"
            : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
        )}
      >
        <Icone className="size-4" />
        {titulo}
        <ChevronDown
          className={cn("ml-auto size-4 transition-transform", expandido ? "" : "-rotate-90")}
        />
      </button>
      {expandido ? (
        <div className="ml-5 mt-1 flex flex-col gap-1 border-l border-sidebar-border pl-2">
          {itens.map((item) => {
            const ativo = itemAtivo(item.to, pathname);
            const classe = cn(
              "flex items-start gap-2.5 rounded-lg px-3 py-1.5 text-sm transition-colors",
              ativo
                ? "bg-sidebar-accent text-sidebar-primary"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
            );
            const conteudo = (
              <>
                <item.icon className="mt-0.5 size-4 shrink-0" />
                {/* Nome comprido quebra a linha em vez de sumir em reticências. */}
                <span className="min-w-0 flex-1 break-words leading-snug">{item.label}</span>
                {item.pro ? (
                  <span
                    title="Disponível no plano Pro"
                    className="shrink-0 rounded border border-primary/40 px-1 text-[10px] font-semibold uppercase leading-4 text-primary"
                  >
                    Pro
                  </span>
                ) : item.contador ? (
                  <span
                    aria-label={`${item.contador} projeto(s)`}
                    className={cn(
                      "shrink-0 font-mono text-xs tabular-nums",
                      ativo ? "text-sidebar-primary/70" : "text-muted-foreground/60",
                    )}
                  >
                    {item.contador}
                  </span>
                ) : null}
              </>
            );
            return item.href ? (
              <a key={item.to} href={item.href} className={classe}>
                {conteudo}
              </a>
            ) : (
              <Link key={item.to} to={item.to} className={classe}>
                {conteudo}
              </Link>
            );
          })}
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
  const abaComercial = useRouterState({
    select: (s) => (s.location.search as { aba?: string }).aba,
  });

  // Com o menu rolável, a página atual fica à vista ao abrir a tela.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    navRef.current
      ?.querySelector<HTMLElement>('[data-status="active"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

  const usuario = useQuery({
    queryKey: ["usuario-atual"],
    queryFn: () => usuarioAtualFn(),
  });
  const permissoes = useQuery({
    queryKey: ["minhas-permissoes"],
    queryFn: () => minhasPermissoesFn(),
    // Perfil muda raramente: sem refazer a consulta a cada troca de tela.
    staleTime: 5 * 60_000,
  });

  /**
   * Números do menu: a mesma consulta que alimenta os cards das telas.
   *
   * Reaproveitada de propósito. Uma contagem própria aqui divergiria da
   * que a tela mostra assim que alguém mudasse uma regra — e aí o menu
   * diria 12, a tela diria 14, e nenhum dos dois seria confiável.
   *
   * Ela já respeita a visibilidade de cada pessoa: quem enxerga menos
   * projetos vê números menores, como deve ser.
   */
  const resumo = useQuery({
    queryKey: ["resumo-portfolio"],
    queryFn: () => resumoPortfolioFn(),
  });

  // Enquanto as permissões carregam (só na primeira tela: depois ficam em
  // cache), nenhum item com permissão aparece. Antes o menu inteiro
  // aparecia e itens sem permissão, como a Visão diretoria, sumiam um
  // segundo depois.
  const modulos = permissoes.data?.modulos ?? [];
  const permitidos = nav.filter((item) => modulos.includes(item.to));
  // Operadores da plataforma (equipe Ypper Tech) veem o cadastro de empresas.
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const operador = sessao.data?.adminPlataforma === true;

  const adminPermitidos = navAdministracao.filter((item) => modulos.includes(item.modulo));

  // Com portal externo, a Visão geral sai: ela é o painel de chamados, e
  // a raiz virou apenas desvio para a tela de projetos.
  const visibleNav =
    PORTAL_CHAMADOS === "" ? permitidos : permitidos.filter((item) => item.to !== "/");

  // Etiqueta "Pro" nas telas do Pro quando a empresa está no Essencial.
  const semPro = sessao.data?.plano ? !planoPro(sessao.data.plano) : false;
  const resolver = (itens: ItemMenu[]): ItemGrupo[] =>
    itens
      .filter((i) => visibleNav.some((v) => v.to === i.to))
      .map((i) => ({
        to: i.to,
        label: i.label,
        icon: i.icon,
        contador: contadorDe(i.to),
        pro: semPro && rotaExigePro(i.to),
        ...(i.to === "/chamados" && PORTAL_CHAMADOS !== "" ? { href: PORTAL_CHAMADOS } : {}),
      }));

  /**
   * O número ao lado do rótulo, quando há um.
   *
   * Zero não aparece: "Paralisados 0" ocupa espaço para dizer que não
   * há nada — e a ausência diz isso melhor. Enquanto a consulta carrega
   * também não aparece nada, porque um número que muda sozinho um
   * segundo depois chama atenção para a coisa errada.
   */
  function contadorDe(to: string): number | null {
    const fn = CONTADOR[to];
    if (!fn || !resumo.data) return null;
    const n = fn(resumo.data);
    return n > 0 ? n : null;
  }
  const grupoItsm = resolver(navItsm);
  const grupoProjetos = resolver(navProjetos);
  // Apontamento de horas: para quem acessa projetos (cada um vê as suas).
  if (grupoProjetos.some((i) => i.to === "/projetos")) {
    grupoProjetos.push({
      to: "/minhas-horas",
      label: "Minhas horas",
      icon: Timer,
      contador: null,
      pro: semPro,
    });
  }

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

        {/* O menu rola quando não cabe na tela (notebook, muitos módulos):
            sem isso, os últimos itens da Administração e da Plataforma
            ficavam cortados, sem como chegar até eles. */}
        {/* Itens que servem aos dois módulos ficam fixos acima da lista:
            fora da área que rola, nunca saem de vista quando o menu desce
            até a página atual. */}
        <div className="mb-1 flex flex-col gap-1">
          {[itemDiretoria, itemAssistente]
            .filter((item) => visibleNav.some((v) => v.to === item.to))
            .map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  pathname.startsWith(item.to)
                    ? "bg-sidebar-accent text-sidebar-primary"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                )}
              >
                <item.icon className="size-4 shrink-0" />
                <span className="flex-1 break-words leading-snug">{item.label}</span>
                {semPro && rotaExigePro(item.to) ? (
                  <span
                    title="Disponível no plano Pro"
                    className="rounded border border-primary/40 px-1 text-[10px] font-semibold uppercase leading-4 text-primary"
                  >
                    Pro
                  </span>
                ) : null}
              </Link>
            ))}
        </div>

        <nav
          ref={navRef}
          className="-mr-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-2 [scrollbar-width:thin]"
        >
          {grupoItsm.length > 0 ? (
            <GrupoMenu
              chave="itsm"
              titulo="ITSM"
              icone={Ticket}
              itens={grupoItsm}
              pathname={pathname}
              abertoPadrao
            />
          ) : null}
          {grupoProjetos.length > 0 ? (
            <GrupoMenu
              chave="projetos"
              titulo="Projetos"
              icone={GanttChartSquare}
              itens={grupoProjetos}
              pathname={pathname}
              abertoPadrao
            />
          ) : null}
          {adminPermitidos.length > 0 ? (
            <GrupoMenu
              chave="administracao"
              titulo="Administração"
              icone={Settings}
              itens={adminPermitidos.map((i) => ({
                to: i.to,
                label: i.label,
                icon: i.icon,
                pro: semPro && rotaExigePro(i.to),
              }))}
              pathname={pathname}
              abertoPadrao={false}
            />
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
                to="/plataforma/solicitacoes"
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                  pathname.startsWith("/plataforma/solicitacoes")
                    ? "bg-sidebar-accent text-sidebar-primary"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                )}
              >
                <Inbox className="size-4" />
                Solicitações de acesso
              </Link>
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
                  pathname.startsWith("/plataforma/comercial") && abaComercial !== "afiliados"
                    ? "bg-sidebar-accent text-sidebar-primary"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                )}
              >
                <CreditCard className="size-4" />
                Comercial
              </Link>
              <Link
                to="/plataforma/comercial"
                search={{ aba: "afiliados" }}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                  pathname.startsWith("/plataforma/comercial") && abaComercial === "afiliados"
                    ? "bg-sidebar-accent text-sidebar-primary"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                )}
              >
                <Handshake className="size-4" />
                Afiliados
              </Link>
              <Link
                to="/plataforma/incidentes"
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                  pathname.startsWith("/plataforma/incidentes")
                    ? "bg-sidebar-accent text-sidebar-primary"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                )}
              >
                <Activity className="size-4" />
                Status e incidentes
              </Link>
              <Link
                to="/plataforma/erros"
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                  pathname.startsWith("/plataforma/erros")
                    ? "bg-sidebar-accent text-sidebar-primary"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                )}
              >
                <Bug className="size-4" />
                Erros de tela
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
            <Link
              to="/ajuda"
              title="Central de ajuda"
              aria-label="Central de ajuda"
              className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
            >
              <LifeBuoy className="size-4" />
            </Link>
            {usuario.data ? (
              <BotaoApresentacao
                nome={usuario.data.nome}
                admin={usuario.data.admin}
                modulos={visibleNav.map((i) => i.to)}
              />
            ) : null}
            <ThemeToggle />
            <NewTicketDialog />

            {/* Identidade e saída ficam na ponta direita, separadas das
                ações da tela: são do usuário, não do que ele está vendo.
                A divisória marca essa troca de assunto. */}
            <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
            <SeletorEmpresa />
            {usuario.data ? (
              <Link
                to="/minha-conta"
                title="Minha conta e segurança"
                className="hidden rounded-md px-1 text-right hover:bg-secondary/60 sm:block"
              >
                <span className="block text-xs font-medium leading-tight">{usuario.data.nome}</span>
                <span className="block text-[11px] leading-tight text-muted-foreground">
                  {usuario.data.admin ? "Administrador" : "Usuário"}
                </span>
              </Link>
            ) : null}
            <BotaoSair />
          </div>
        </header>

        <nav className="flex gap-1 overflow-x-auto border-b border-border px-4 py-2 lg:hidden">
          {visibleNav.map((item) => {
            const contador = contadorDe(item.to);
            const classe =
              "flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs text-muted-foreground";

            // No celular o número vem entre parênteses: não há espaço
            // para alinhá-lo à direita, e colado ao rótulo ele parece
            // parte do nome.
            const conteudo = (
              <>
                {item.label}
                {contador !== null ? (
                  <span className="font-mono tabular-nums text-muted-foreground/60">
                    ({contador})
                  </span>
                ) : null}
              </>
            );

            if (item.to === "/chamados" && PORTAL_CHAMADOS !== "") {
              return (
                <a key={item.to} href={PORTAL_CHAMADOS} className={classe}>
                  {conteudo}
                </a>
              );
            }

            return (
              <Link key={item.to} to={item.to} className={classe}>
                {conteudo}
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
