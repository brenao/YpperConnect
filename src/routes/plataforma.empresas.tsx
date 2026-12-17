import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Mail,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/views/app-shell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmarExclusao } from "@/views/confirmar-exclusao";
import { DialogLink } from "@/views/dialog-link";
import { sessaoFn } from "@/services/sessao.functions";
import { cnpjValido, somenteDigitos } from "@/lib/documento";
import { cn } from "@/lib/utils";
import {
  criarEmpresaFn,
  atualizarEmpresaFn,
  usuariosEmpresaFn,
  reenviarConviteUsuarioFn,
  reenviarAcessoEmpresaFn,
  excluirEmpresaFn,
  listarEmpresasFn,
  resumoEmpresaFn,
} from "@/services/empresas.functions";
import type { Empresa } from "@/repositories/empresas.repo";

export const Route = createFileRoute("/plataforma/empresas")({
  head: () => ({
    meta: [
      { title: "Empresas · Plataforma · BeagleOne" },
      { name: "description", content: "Empresas clientes do BeagleOne." },
    ],
  }),
  component: Empresas,
});

/** "Grupo Rosset" -> "grupo-rosset". Sugestão; a pessoa pode editar. */
/** 00.000.000/0000-00 enquanto digita. */
function formatarCnpj(valor: string): string {
  return somenteDigitos(valor)
    .slice(0, 14)
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

function sugerirSlug(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

function useErro() {
  return (e: Error) => toast.error("Não foi possível concluir", { description: e.message });
}

function DialogNovaEmpresa({
  aberto,
  onFechar,
  onLink,
}: {
  aberto: boolean;
  onFechar: () => void;
  onLink: (url: string) => void;
}) {
  const qc = useQueryClient();
  const erro = useErro();
  const [nome, setNome] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEditado, setSlugEditado] = useState(false);
  const [cnpj, setCnpj] = useState("");
  const [adminNome, setAdminNome] = useState("");
  const [adminEmail, setAdminEmail] = useState("");

  function limpar() {
    setNome("");
    setSlug("");
    setSlugEditado(false);
    setCnpj("");
    setAdminNome("");
    setAdminEmail("");
  }

  const criar = useMutation({
    mutationFn: () => criarEmpresaFn({ data: { nome, slug, cnpj, adminNome, adminEmail } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["empresas"] });
      toast.success("Empresa criada", {
        description: r.emailEnviado
          ? `Acesso enviado por e-mail para ${adminEmail.trim().toLowerCase()}.`
          : "Não foi possível enviar o e-mail agora. Use “Reenviar acesso” na lista.",
      });
      limpar();
      onFechar();
      if (r.link) onLink(r.link);
    },
    onError: erro,
  });

  const cnpjOk = cnpjValido(cnpj);

  function aoEnviar(e: FormEvent) {
    e.preventDefault();
    if (!cnpjOk) {
      toast.error("CNPJ inválido", { description: "Confira os 14 dígitos." });
      return;
    }
    criar.mutate();
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => (v ? null : onFechar())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nova empresa</DialogTitle>
          <DialogDescription>
            A empresa nasce pronta para uso: perfis, equipes, catálogo, calendário e feriados
            nacionais. O primeiro administrador recebe por e-mail o link para criar a senha.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={aoEnviar}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="empresa-nome">Nome da empresa</Label>
              <Input
                id="empresa-nome"
                required
                value={nome}
                onChange={(e) => {
                  setNome(e.target.value);
                  if (!slugEditado) setSlug(sugerirSlug(e.target.value));
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="empresa-slug">Identificador</Label>
              <Input
                id="empresa-slug"
                required
                value={slug}
                className="font-mono"
                onChange={(e) => {
                  setSlugEditado(true);
                  setSlug(e.target.value.toLowerCase());
                }}
              />
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">
            Uso interno: não aparece para o cliente e não se repete. Minúsculas, números e hífen.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="empresa-cnpj">CNPJ</Label>
            <Input
              id="empresa-cnpj"
              required
              inputMode="numeric"
              placeholder="00.000.000/0000-00"
              value={cnpj}
              className="font-mono"
              aria-invalid={cnpj.length >= 18 && !cnpjOk}
              onChange={(e) => setCnpj(formatarCnpj(e.target.value))}
            />
            {cnpj.length >= 18 && !cnpjOk ? (
              <p className="text-xs text-destructive">CNPJ inválido. Confira os dígitos.</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Um CNPJ só pode ter uma empresa no BeagleOne.
              </p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="admin-nome">Nome do administrador</Label>
              <Input
                id="admin-nome"
                required
                value={adminNome}
                onChange={(e) => setAdminNome(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-email">E-mail do administrador</Label>
              <Input
                id="admin-email"
                type="email"
                required
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onFechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={criar.isPending} className="gap-2">
              {criar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Criar empresa
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DialogEditarEmpresa({
  empresa,
  onFechar,
  onReenviar,
  reenviando,
}: {
  empresa: Empresa | null;
  onFechar: () => void;
  onReenviar: (id: string) => void;
  reenviando: boolean;
}) {
  const qc = useQueryClient();
  const erro = useErro();
  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");

  useEffect(() => {
    if (!empresa) return;
    setNome(empresa.nome);
    setCnpj(empresa.cnpj ? formatarCnpj(empresa.cnpj) : "");
  }, [empresa]);

  const usuarios = useQuery({
    queryKey: ["usuarios-empresa", empresa?.id],
    queryFn: () => usuariosEmpresaFn({ data: { id: empresa!.id } }),
    enabled: empresa !== null,
  });
  const pendentes = (usuarios.data ?? []).filter((u) => u.ativo && u.convitePendente).length;
  const reenviarConvite = useMutation({
    mutationFn: (usuarioId: string) =>
      reenviarConviteUsuarioFn({ data: { tenantId: empresa!.id, usuarioId } }),
    onSuccess: (r) =>
      toast.success(`Convite reenviado para ${r.email}`, {
        description: "Peça para a pessoa conferir também o lixo eletrônico.",
      }),
    onError: erro,
  });

  const salvar = useMutation({
    mutationFn: () => atualizarEmpresaFn({ data: { id: empresa!.id, nome, cnpj } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["empresas"] });
      qc.invalidateQueries({ queryKey: ["sessao"] });
      toast.success("Empresa atualizada");
      onFechar();
    },
    onError: erro,
  });

  const cnpjOk = cnpjValido(cnpj);

  function aoEnviar(e: FormEvent) {
    e.preventDefault();
    if (!cnpjOk) {
      toast.error("CNPJ inválido", { description: "Confira os 14 dígitos." });
      return;
    }
    salvar.mutate();
  }

  return (
    <Dialog open={empresa !== null} onOpenChange={(v) => (v ? null : onFechar())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Editar empresa</DialogTitle>
          <DialogDescription>
            Criada em {empresa ? new Date(empresa.criadoEm).toLocaleDateString("pt-BR") : ""} ·{" "}
            {empresa?.usuarios ?? 0} {empresa?.usuarios === 1 ? "usuário" : "usuários"} ·{" "}
            {empresa?.chamados ?? 0} {empresa?.chamados === 1 ? "chamado" : "chamados"}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={aoEnviar}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="editar-nome">Nome da empresa</Label>
              <Input
                id="editar-nome"
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="editar-slug">Identificador</Label>
              <Input
                id="editar-slug"
                value={empresa?.slug ?? ""}
                readOnly
                disabled
                className="font-mono"
              />
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">
            O identificador não muda: é a chave da empresa no sistema.
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="editar-cnpj">CNPJ</Label>
            <Input
              id="editar-cnpj"
              required
              inputMode="numeric"
              placeholder="00.000.000/0000-00"
              value={cnpj}
              className="font-mono"
              aria-invalid={cnpj.length >= 18 && !cnpjOk}
              onChange={(e) => setCnpj(formatarCnpj(e.target.value))}
            />
            {cnpj.length >= 18 && !cnpjOk ? (
              <p className="text-xs text-destructive">CNPJ inválido. Confira os dígitos.</p>
            ) : !empresa?.cnpj ? (
              <p className="text-xs text-muted-foreground">Esta empresa ainda não tem CNPJ.</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>
                Usuários
                {pendentes > 0 ? (
                  <span className="ml-2 text-xs font-normal text-warning">
                    {pendentes} {pendentes === 1 ? "convite pendente" : "convites pendentes"}
                  </span>
                ) : null}
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                title="Reenvia o acesso aos administradores da empresa"
                disabled={!empresa || reenviando}
                onClick={() => empresa && onReenviar(empresa.id)}
              >
                {reenviando ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Mail className="size-3.5" />
                )}
                Reenviar aos administradores
              </Button>
            </div>
            {usuarios.isPending ? (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Carregando...
              </p>
            ) : usuarios.isError ? (
              <p className="text-xs text-destructive">{usuarios.error.message}</p>
            ) : (usuarios.data ?? []).length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhum usuário.</p>
            ) : (
              <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border text-sm">
                {(usuarios.data ?? []).map((u) => (
                  <li
                    key={u.id}
                    className={cn(
                      "flex items-center justify-between gap-2 px-3 py-2",
                      u.ativo ? "" : "opacity-60",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 truncate">
                        {u.nome || "—"}
                        {u.admin ? (
                          <span className="rounded border border-border px-1 text-[10px] text-muted-foreground">
                            admin
                          </span>
                        ) : null}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {u.email ?? "—"}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-[11px]">
                      {!u.ativo ? (
                        <span className="text-muted-foreground">Inativo</span>
                      ) : u.convitePendente ? (
                        <>
                          <span
                            className="text-warning"
                            title="Ainda não confirmou o e-mail nem criou a senha"
                          >
                            Convite pendente
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            title="Reenviar convite por e-mail"
                            disabled={reenviarConvite.isPending}
                            onClick={() => reenviarConvite.mutate(u.id)}
                          >
                            {reenviarConvite.isPending && reenviarConvite.variables === u.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Mail className="size-3.5 text-warning" />
                            )}
                          </Button>
                        </>
                      ) : u.ultimoAcesso ? (
                        <span
                          className="text-muted-foreground"
                          title={new Date(u.ultimoAcesso).toLocaleString("pt-BR")}
                        >
                          entrou em {new Date(u.ultimoAcesso).toLocaleDateString("pt-BR")}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">ainda não entrou</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onFechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvar.isPending} className="gap-2">
              {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const POR_PAGINA = 10;

/**
 * Bolinha verde: alguém da empresa já entrou (com a data do último
 * acesso e quantos entraram). Vermelha: ninguém entrou ainda.
 */
function SinalAcesso({ empresa: e }: { empresa: Empresa }) {
  const entrou = e.ultimoAcesso !== null;
  const quando = entrou ? new Date(e.ultimoAcesso as string) : null;
  const detalhe = `${e.usuariosAcessaram} de ${e.usuarios} ${e.usuarios === 1 ? "usuário entrou" : "usuários entraram"}`;
  return (
    <span className="flex items-center gap-2" title={detalhe}>
      <span
        className={cn("size-2.5 shrink-0 rounded-full", entrou ? "bg-success" : "bg-destructive")}
        aria-hidden
      />
      <span className={entrou ? "" : "text-muted-foreground"}>
        {quando
          ? quando.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
          : "Nunca entrou"}
      </span>
      <span className="sr-only">({detalhe})</span>
    </span>
  );
}

function Empresas() {
  const qc = useQueryClient();
  const erro = useErro();
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const operador = sessao.data?.adminPlataforma === true;

  const empresas = useQuery({
    queryKey: ["empresas"],
    queryFn: () => listarEmpresasFn(),
    enabled: operador,
  });

  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState<Empresa | null>(null);

  // Busca e paginação (no navegador: a lista inteira já vem do servidor).
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(1);
  const termo = busca.trim().toLowerCase();
  const digitos = somenteDigitos(busca);
  const filtradas = (empresas.data ?? []).filter(
    (e) =>
      !termo ||
      e.nome.toLowerCase().includes(termo) ||
      e.slug.includes(termo) ||
      (digitos.length >= 3 && (e.cnpj ?? "").includes(digitos)),
  );
  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtradas.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);
  const [link, setLink] = useState<{ url: string; titulo: string } | null>(null);

  // Exclusão: confirmação com resumo do que a empresa tem, e o endereço
  // digitado para liberar o botão.
  const [excluindo, setExcluindo] = useState<Empresa | null>(null);
  const resumo = useQuery({
    queryKey: ["resumo-empresa", excluindo?.id],
    queryFn: () => resumoEmpresaFn({ data: { id: excluindo!.id } }),
    enabled: excluindo !== null,
    staleTime: 0,
  });
  const excluir = useMutation({
    mutationFn: (v: { id: string; confirmacao: string }) => excluirEmpresaFn({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["empresas"] });
      setExcluindo(null);
      toast.success("Empresa excluída");
    },
    onError: erro,
  });

  const reenviar = useMutation({
    mutationFn: (id: string) => reenviarAcessoEmpresaFn({ data: { id } }),
    onSuccess: (r) => toast.success("Acesso reenviado", { description: r.enviados.join(", ") }),
    onError: erro,
  });

  const vinculos: string[] = [];
  if (resumo.data) {
    const r = resumo.data;
    if (r.usuarios) vinculos.push(`${r.usuarios} ${r.usuarios === 1 ? "usuário" : "usuários"}`);
    if (r.chamados) vinculos.push(`${r.chamados} ${r.chamados === 1 ? "chamado" : "chamados"}`);
    if (r.projetos) vinculos.push(`${r.projetos} ${r.projetos === 1 ? "projeto" : "projetos"}`);
  }

  return (
    <AppShell
      trilha="Plataforma"
      title="Empresas"
      subtitle="Empresas clientes do BeagleOne, cada uma com seus dados isolados"
      actions={
        operador ? (
          <Button size="sm" className="gap-2" onClick={() => setCriando(true)}>
            <Plus className="size-4" /> Nova empresa
          </Button>
        ) : undefined
      }
    >
      {sessao.isPending ? null : !operador ? (
        <div className="panel p-4 text-sm text-muted-foreground">
          Esta área é exclusiva dos operadores da plataforma.
        </div>
      ) : empresas.isPending ? (
        <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando empresas...
        </p>
      ) : empresas.isError ? (
        <p className="panel border-destructive/40 p-4 text-sm text-destructive">
          Não foi possível carregar: {empresas.error.message}
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-56 flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={busca}
                onChange={(ev) => {
                  setBusca(ev.target.value);
                  setPagina(1);
                }}
                placeholder="Buscar por nome, identificador ou CNPJ"
                aria-label="Buscar empresa"
                className="pl-8"
              />
            </div>
            <p className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-success" aria-hidden /> já entrou
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-destructive" aria-hidden /> nunca entrou
              </span>
            </p>
          </div>
          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-2 font-medium">Empresa</th>
                    <th className="px-4 py-2 font-medium">Identificador</th>
                    <th className="px-4 py-2 font-medium">CNPJ</th>
                    <th className="px-4 py-2 font-medium">Usuários</th>
                    <th className="px-4 py-2 font-medium">Chamados</th>
                    <th className="px-4 py-2 font-medium">Criada em</th>
                    <th className="px-4 py-2 font-medium">Último acesso</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {visiveis.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                        Nenhuma empresa encontrada.
                      </td>
                    </tr>
                  ) : null}
                  {visiveis.map((e) => (
                    <tr
                      key={e.id}
                      className="cursor-pointer border-b border-border/60 hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
                      tabIndex={0}
                      title="Editar empresa"
                      onClick={() => setEditando(e)}
                      onKeyDown={(ev) => {
                        if (ev.key === "Enter" || ev.key === " ") {
                          ev.preventDefault();
                          setEditando(e);
                        }
                      }}
                    >
                      <td className="px-4 py-2">
                        <span className="flex items-center gap-2">
                          <Building2 className="size-4 text-muted-foreground" />
                          {e.nome}
                          {e.id === sessao.data?.tenant?.id ? (
                            <span className="text-[11px] text-muted-foreground">(atual)</span>
                          ) : null}
                        </span>
                      </td>
                      <td className="px-4 py-2 font-mono text-xs text-muted-foreground">
                        {e.slug}
                      </td>
                      <td className="px-4 py-2 font-mono text-xs text-muted-foreground">
                        {e.cnpj ? formatarCnpj(e.cnpj) : "—"}
                      </td>
                      <td className="px-4 py-2">{e.usuarios}</td>
                      <td className="px-4 py-2">{e.chamados}</td>
                      <td className="px-4 py-2 text-muted-foreground">
                        {new Date(e.criadoEm).toLocaleDateString("pt-BR")}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2">
                        <SinalAcesso empresa={e} />
                      </td>
                      <td className="px-4 py-2">
                        {/* Ações da linha não abrem a edição. */}
                        <span
                          className="flex justify-end gap-1"
                          onClick={(ev) => ev.stopPropagation()}
                          onKeyDown={(ev) => ev.stopPropagation()}
                        >
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 text-muted-foreground"
                            title="Reenviar acesso ao administrador"
                            disabled={reenviar.isPending}
                            onClick={() => reenviar.mutate(e.id)}
                          >
                            {reenviar.isPending && reenviar.variables === e.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Mail className="size-3.5" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            title="Excluir"
                            disabled={excluir.isPending}
                            onClick={() => setExcluindo(e)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filtradas.length > POR_PAGINA ? (
              <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2 text-xs text-muted-foreground">
                <span>
                  {(paginaAtual - 1) * POR_PAGINA + 1}–
                  {Math.min(paginaAtual * POR_PAGINA, filtradas.length)} de {filtradas.length}
                </span>
                <span className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label="Página anterior"
                    disabled={paginaAtual <= 1}
                    onClick={() => setPagina(paginaAtual - 1)}
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <span className="px-1">
                    Página {paginaAtual} de {totalPaginas}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label="Próxima página"
                    disabled={paginaAtual >= totalPaginas}
                    onClick={() => setPagina(paginaAtual + 1)}
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </span>
              </div>
            ) : null}
          </div>
        </div>
      )}

      <DialogNovaEmpresa
        aberto={criando}
        onFechar={() => setCriando(false)}
        onLink={(url) => setLink({ url, titulo: "Link de acesso (também enviado por e-mail)" })}
      />
      <DialogLink link={link} onFechar={() => setLink(null)} />
      <DialogEditarEmpresa
        empresa={editando}
        onFechar={() => setEditando(null)}
        onReenviar={(id) => reenviar.mutate(id)}
        reenviando={reenviar.isPending}
      />
      {excluindo ? (
        <ConfirmarExclusao
          key={excluindo.id}
          aberto
          onAbertoChange={(v) => (v ? null : setExcluindo(null))}
          nome={excluindo.nome}
          verificando={resumo.isPending}
          vinculos={vinculos}
          explicacao={
            <>
              A empresa sai de todas as telas e ninguém mais entra nela. Os dados continuam
              guardados no banco.
            </>
          }
          exigirTexto={excluindo.slug}
          excluindo={excluir.isPending}
          onConfirmar={() => excluir.mutate({ id: excluindo.id, confirmacao: excluindo.slug })}
        />
      ) : null}
    </AppShell>
  );
}
