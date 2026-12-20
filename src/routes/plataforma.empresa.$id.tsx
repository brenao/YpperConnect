import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, Loader2, Mail, Search, UserCog } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { AppShell } from "@/views/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sessaoFn } from "@/services/sessao.functions";
import { somenteDigitos } from "@/lib/documento";
import { cn } from "@/lib/utils";
import {
  definirAcessoUsuarioFn,
  listarEmpresasFn,
  perfisEmpresaFn,
  reenviarConviteUsuarioFn,
  usuariosEmpresaFn,
} from "@/services/empresas.functions";
import type { UsuarioEmpresa } from "@/repositories/empresas.repo";
import { PAPEIS, papelDe as papelDoModelo, type Papel } from "@/models/papeis";

export const Route = createFileRoute("/plataforma/empresa/$id")({
  head: () => ({
    meta: [{ title: "Usuários da empresa · Plataforma · BeagleOne" }],
  }),
  component: UsuariosDaEmpresa,
});

const POR_PAGINA = 10;

function papelDe(u: UsuarioEmpresa): Papel {
  return papelDoModelo({ cargo: u.cargo, area: u.area, perfil: u.perfil });
}

type Filtro =
  "todos" | "admins" | "gp" | "analistas" | "diretoria" | "usuarios" | "pendentes" | "inativos";

const FILTROS: { valor: Filtro; label: string; teste: (u: UsuarioEmpresa) => boolean }[] = [
  { valor: "todos", label: "Todos", teste: () => true },
  { valor: "admins", label: "Administradores", teste: (u) => u.admin },
  { valor: "gp", label: "GPs", teste: (u) => papelDe(u) === "gp" },
  {
    valor: "analistas",
    label: "Analistas",
    teste: (u) => ["analista", "analista_ti"].includes(papelDe(u)),
  },
  { valor: "diretoria", label: "Diretoria", teste: (u) => papelDe(u) === "diretoria" },
  { valor: "usuarios", label: "Usuários finais", teste: (u) => papelDe(u) === "usuario" },
  { valor: "pendentes", label: "Convite pendente", teste: (u) => u.ativo && u.convitePendente },
  { valor: "inativos", label: "Inativos", teste: (u) => !u.ativo },
];

function formatarCnpj(v: string): string {
  const d = somenteDigitos(v);
  return d.length === 14
    ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
    : v;
}

function Situacao({ u }: { u: UsuarioEmpresa }) {
  if (!u.ativo) return <span className="text-muted-foreground">Inativo</span>;
  if (u.convitePendente)
    return (
      <span className="text-warning" title="Ainda não confirmou o e-mail nem criou a senha">
        Convite pendente
      </span>
    );
  return <span className="text-success">Ativo</span>;
}

function UltimoAcesso({ valor }: { valor: string | null }) {
  if (!valor) return <span className="text-muted-foreground">Nunca entrou</span>;
  const d = new Date(valor);
  return (
    <span className="text-muted-foreground" title={d.toLocaleString("pt-BR")}>
      {d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
    </span>
  );
}

/** Operador altera administrador e perfil (registrado na auditoria). */
function DialogAcesso({
  tenantId,
  usuario,
  aoFechar,
}: {
  tenantId: string;
  usuario: UsuarioEmpresa;
  aoFechar: () => void;
}) {
  const qc = useQueryClient();
  const perfis = useQuery({
    queryKey: ["perfis-empresa", tenantId],
    queryFn: () => perfisEmpresaFn({ data: { tenantId } }),
  });
  const [admin, setAdmin] = useState(usuario.admin);
  const [perfilId, setPerfilId] = useState<string>(usuario.perfilId ?? SEM_PERFIL);
  const salvar = useMutation({
    mutationFn: () =>
      definirAcessoUsuarioFn({
        data: {
          tenantId,
          usuarioId: usuario.id,
          admin,
          perfilId: perfilId === SEM_PERFIL ? null : perfilId,
        },
      }),
    onSuccess: () => {
      toast.success("Acesso atualizado", { description: "A alteração ficou na auditoria." });
      void qc.invalidateQueries({ queryKey: ["usuarios-empresa", tenantId] });
      aoFechar();
    },
    onError: (e: Error) => toast.error("Não foi possível alterar", { description: e.message }),
  });
  return (
    <Dialog open onOpenChange={(o) => (o ? null : aoFechar())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Alterar acesso</DialogTitle>
          <DialogDescription>
            {usuario.nome || usuario.email}. A mudança vale no próximo carregamento da pessoa e fica
            registrada na auditoria da empresa.
          </DialogDescription>
        </DialogHeader>
        <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
          <span>
            Administrador do sistema
            <span className="block text-xs text-muted-foreground">
              Acesso total à empresa, inclusive Administração e Assinatura.
            </span>
          </span>
          <Switch checked={admin} onCheckedChange={setAdmin} />
        </label>
        <div className="space-y-1.5">
          <Label>Perfil de acesso</Label>
          <Select value={perfilId} onValueChange={setPerfilId}>
            <SelectTrigger>
              <SelectValue placeholder="Carregando..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_PERFIL}>Sem perfil</SelectItem>
              {(perfis.data ?? []).map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={aoFechar}>
            Cancelar
          </Button>
          <Button disabled={salvar.isPending} onClick={() => salvar.mutate()}>
            {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const SEM_PERFIL = "__sem_perfil__";

function UsuariosDaEmpresa() {
  const { id } = Route.useParams();
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const operador = sessao.data?.adminPlataforma === true;

  const empresas = useQuery({
    queryKey: ["empresas"],
    queryFn: () => listarEmpresasFn(),
    enabled: operador,
  });
  const empresa = empresas.data?.find((e) => e.id === id) ?? null;

  const usuarios = useQuery({
    queryKey: ["usuarios-empresa", id],
    queryFn: () => usuariosEmpresaFn({ data: { id } }),
    enabled: operador,
  });

  const reenviar = useMutation({
    mutationFn: (usuarioId: string) =>
      reenviarConviteUsuarioFn({ data: { tenantId: id, usuarioId } }),
    onSuccess: (r) =>
      toast.success(`Convite reenviado para ${r.email}`, {
        description: "Peça para a pessoa conferir também o lixo eletrônico.",
      }),
    onError: (e: Error) => toast.error("Não foi possível reenviar", { description: e.message }),
  });

  const [editando, setEditando] = useState<UsuarioEmpresa | null>(null);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [pagina, setPagina] = useState(1);

  const lista = useMemo(() => usuarios.data ?? [], [usuarios.data]);
  const contagem = useMemo(
    () => Object.fromEntries(FILTROS.map((f) => [f.valor, lista.filter(f.teste).length])),
    [lista],
  ) as Record<Filtro, number>;

  const termo = busca.trim().toLowerCase();
  const testeFiltro = FILTROS.find((f) => f.valor === filtro)!.teste;
  const filtrados = lista.filter(
    (u) =>
      testeFiltro(u) &&
      (!termo ||
        u.nome.toLowerCase().includes(termo) ||
        (u.email ?? "").toLowerCase().includes(termo) ||
        (u.departamento ?? "").toLowerCase().includes(termo)),
  );
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtrados.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);

  return (
    <AppShell
      trilha="Plataforma › Empresas"
      title={empresa ? `Usuários · ${empresa.nome}` : "Usuários da empresa"}
      subtitle={
        empresa
          ? `${empresa.cnpj ? `CNPJ ${formatarCnpj(empresa.cnpj)} · ` : ""}${lista.length} ${lista.length === 1 ? "usuário" : "usuários"}`
          : ""
      }
      actions={
        <Button asChild variant="ghost" size="sm" className="gap-2">
          <Link to="/plataforma/empresas">
            <ArrowLeft className="size-4" /> Empresas
          </Link>
        </Button>
      }
    >
      {sessao.isPending ? null : !operador ? (
        <div className="panel p-4 text-sm text-muted-foreground">
          Esta área é exclusiva dos operadores da plataforma.
        </div>
      ) : usuarios.isPending ? (
        <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando usuários...
        </p>
      ) : usuarios.isError ? (
        <p className="panel border-destructive/40 p-4 text-sm text-destructive">
          Não foi possível carregar: {usuarios.error.message}
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {FILTROS.filter((f) => f.valor === "todos" || contagem[f.valor] > 0).map((f) => (
              <button
                key={f.valor}
                type="button"
                onClick={() => {
                  setFiltro(f.valor);
                  setPagina(1);
                }}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition-colors",
                  filtro === f.valor
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:bg-secondary/60",
                  f.valor === "pendentes" && filtro !== f.valor
                    ? "border-warning/50 text-warning"
                    : "",
                )}
              >
                {f.label} · {contagem[f.valor]}
              </button>
            ))}
          </div>

          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(ev) => {
                setBusca(ev.target.value);
                setPagina(1);
              }}
              placeholder="Buscar por nome, e-mail ou departamento"
              aria-label="Buscar usuário"
              className="pl-8"
            />
          </div>

          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-2 font-medium">Usuário</th>
                    <th className="px-4 py-2 font-medium">Papel</th>
                    <th className="px-4 py-2 font-medium">Departamento</th>
                    <th className="px-4 py-2 font-medium">Equipe</th>
                    <th className="px-4 py-2 font-medium">Situação</th>
                    <th className="px-4 py-2 font-medium">Último acesso</th>
                    <th className="px-4 py-2 font-medium">Cadastro</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {visiveis.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                        Nenhum usuário encontrado.
                      </td>
                    </tr>
                  ) : null}
                  {visiveis.map((u) => {
                    const papel = PAPEIS[papelDe(u)];
                    return (
                      <tr
                        key={u.id}
                        className={cn("border-b border-border/60", u.ativo ? "" : "opacity-60")}
                      >
                        <td className="px-4 py-2">
                          <span className="block">{u.nome || "—"}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {u.email ?? "sem e-mail"}
                          </span>
                        </td>
                        <td className="px-4 py-2">
                          <span className="flex flex-wrap items-center gap-1">
                            {u.admin ? (
                              <Badge
                                variant="outline"
                                className="border-primary/40 text-[10px] text-primary"
                              >
                                Admin do sistema
                              </Badge>
                            ) : null}
                            <Badge
                              variant="outline"
                              className={cn("text-[10px]", papel.classe)}
                              title={u.perfil ? `Perfil: ${u.perfil}` : undefined}
                            >
                              {papel.label}
                            </Badge>
                          </span>
                        </td>
                        <td className="px-4 py-2 text-muted-foreground">{u.departamento ?? "—"}</td>
                        <td className="px-4 py-2 text-muted-foreground">{u.equipe ?? "—"}</td>
                        <td className="whitespace-nowrap px-4 py-2">
                          <Situacao u={u} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-2">
                          <UltimoAcesso valor={u.ultimoAcesso} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">
                          {new Date(u.cadastradoEm).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-right">
                          {u.ativo ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              title="Alterar administrador e perfil"
                              onClick={() => setEditando(u)}
                            >
                              <UserCog className="size-3.5" />
                            </Button>
                          ) : null}
                          {u.ativo && u.convitePendente ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              title="Reenviar convite por e-mail"
                              disabled={reenviar.isPending}
                              onClick={() => reenviar.mutate(u.id)}
                            >
                              {reenviar.isPending && reenviar.variables === u.id ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <Mail className="size-3.5 text-warning" />
                              )}
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {filtrados.length > POR_PAGINA ? (
              <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2 text-xs text-muted-foreground">
                <span>
                  {(paginaAtual - 1) * POR_PAGINA + 1}–
                  {Math.min(paginaAtual * POR_PAGINA, filtrados.length)} de {filtrados.length}
                </span>
                <span className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    disabled={paginaAtual <= 1}
                    onClick={() => setPagina(paginaAtual - 1)}
                    aria-label="Página anterior"
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <span>
                    {paginaAtual} / {totalPaginas}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    disabled={paginaAtual >= totalPaginas}
                    onClick={() => setPagina(paginaAtual + 1)}
                    aria-label="Próxima página"
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </span>
              </div>
            ) : null}
          </div>
        </div>
      )}
      {editando ? (
        <DialogAcesso tenantId={id} usuario={editando} aoFechar={() => setEditando(null)} />
      ) : null}
    </AppShell>
  );
}
