import { Link, useRouter } from "@tanstack/react-router";
import { limparSessaoCache } from "@/lib/sessao-cache";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  CircleHelp,
  LogOut,
  Map as MapaIcone,
  Moon,
  Sparkles,
  Sun,
  UserRound,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "@/lib/theme";
import { definirBeagleVisivel, useBeagleVisivel } from "@/lib/beagle-assistente";
import { cn } from "@/lib/utils";
import { sairFn, sessaoFn, trocarTenantFn } from "@/services/sessao.functions";

/** Evento que a apresentação escuta para abrir pelo menu Ajuda. */
export const EVENTO_APRESENTACAO = "bo:abrir-apresentacao";

const gatilho =
  "inline-flex h-9 items-center gap-2 rounded-full border border-border bg-background px-3 text-sm text-muted-foreground shadow-xs transition-colors hover:bg-secondary/60 hover:text-foreground data-[state=open]:bg-secondary/60 data-[state=open]:text-foreground";

/**
 * Ajuda num lugar só: central de ajuda, tour e Assistente. Substitui os
 * ícones soltos de boia e bússola, que ninguém adivinhava o que eram.
 */
export function MenuAjuda({ temAssistente }: { temAssistente: boolean }) {
  const beagleVisivel = useBeagleVisivel();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={gatilho} aria-label="Ajuda">
        <CircleHelp className="size-4" />
        <span className="hidden xl:inline">Ajuda</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem asChild>
          <Link to="/ajuda" className="gap-3 py-2">
            <BookOpen className="size-4 text-primary" />
            <span>
              <span className="block text-sm">Central de ajuda</span>
              <span className="block text-xs text-muted-foreground">
                Passo a passo de cada tela
              </span>
            </span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-3 py-2"
          onSelect={() => window.dispatchEvent(new Event(EVENTO_APRESENTACAO))}
        >
          <MapaIcone className="size-4 text-primary" />
          <span>
            <span className="block text-sm">Tour pelo sistema</span>
            <span className="block text-xs text-muted-foreground">Rever a apresentação</span>
          </span>
        </DropdownMenuItem>
        {temAssistente ? (
          <DropdownMenuItem asChild>
            <Link to="/assistente" className="gap-3 py-2">
              <Sparkles className="size-4 text-primary" />
              <span>
                <span className="block text-sm">Perguntar ao Assistente</span>
                <span className="block text-xs text-muted-foreground">
                  Dúvidas e chamados com IA
                </span>
              </span>
            </Link>
          </DropdownMenuItem>
        ) : null}
        {temAssistente ? (
          <>
            <DropdownMenuSeparator />
            {/* Mantém o menu aberto: a pessoa vê o beagle sumir ou voltar. */}
            <DropdownMenuCheckboxItem
              checked={beagleVisivel}
              onCheckedChange={(v) => definirBeagleVisivel(v === true)}
              onSelect={(e) => e.preventDefault()}
              className="py-2"
            >
              <span>
                <span className="block text-sm">Mostrar o beagle assistente</span>
                <span className="block text-xs text-muted-foreground">Atalho no canto da tela</span>
              </span>
            </DropdownMenuCheckboxItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function iniciais(nome: string): string {
  const p = nome.trim().split(/\s+/);
  return (
    ((p[0]?.[0] ?? "") + (p.length > 1 ? (p[p.length - 1]?.[0] ?? "") : "")).toUpperCase() || "?"
  );
}

/**
 * Conta da pessoa: avatar com nome, papel e empresa; no menu, conta e
 * segurança, tema, troca de empresa e sair.
 */
export function MenuConta({ nome, admin }: { nome: string; admin: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { theme, toggle } = useTheme();
  const escuro = theme === "dark";
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const atual = sessao.data?.tenant;
  const empresas = sessao.data?.tenants ?? [];
  const email = sessao.data?.usuario?.email ?? "";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="group flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-secondary/60 data-[state=open]:bg-secondary/60"
        aria-label="Sua conta"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary/70 text-xs font-semibold text-primary-foreground ring-2 ring-background">
          {iniciais(nome)}
        </span>
        <span className="hidden text-left leading-tight md:block">
          <span className="block max-w-40 truncate text-sm font-medium text-foreground">
            {nome}
          </span>
          <span className="block max-w-40 truncate text-[11px] text-muted-foreground">
            {admin ? "Administrador" : "Usuário"}
            {atual ? ` · ${atual.nome}` : ""}
          </span>
        </span>
        <ChevronDown className="hidden size-3.5 text-muted-foreground transition-transform group-data-[state=open]:rotate-180 md:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="font-normal">
          <span className="block text-sm font-medium">{nome}</span>
          {email ? (
            <span className="block truncate text-xs text-muted-foreground">{email}</span>
          ) : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/minha-conta" className="gap-3">
            <UserRound className="size-4" /> Minha conta e segurança
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-3"
          onSelect={(e) => {
            e.preventDefault();
            toggle();
          }}
        >
          {escuro ? <Sun className="size-4" /> : <Moon className="size-4" />}
          {escuro ? "Tema claro" : "Tema escuro"}
        </DropdownMenuItem>

        {empresas.length > 1 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Empresa
            </DropdownMenuLabel>
            {empresas.map((t) => (
              <DropdownMenuItem
                key={t.slug}
                className="gap-3"
                onSelect={async () => {
                  if (t.slug === atual?.slug) return;
                  limparSessaoCache();
                  await trocarTenantFn({ data: { slug: t.slug } });
                  qc.clear();
                  await router.invalidate();
                }}
              >
                <Building2 className="size-4" />
                <span className="min-w-0 flex-1 truncate">{t.nome}</span>
                <Check
                  className={cn("size-4", t.slug === atual?.slug ? "opacity-100" : "opacity-0")}
                />
              </DropdownMenuItem>
            ))}
          </>
        ) : null}

        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="gap-3 text-destructive focus:text-destructive"
          onSelect={async () => {
            limparSessaoCache();
            await sairFn();
            qc.clear();
            await router.invalidate();
            await router.navigate({ to: "/login" });
          }}
        >
          <LogOut className="size-4" /> Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
