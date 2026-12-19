import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  CalendarDays,
  ShieldCheck,
  Plus,
  Mail,
  Server,
  UserCog,
  Search,
  Pencil,
  Eye,
  EyeOff,
  Loader2,
  KeyRound,
  Trash2,
  Check,
  Copy,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/views/app-shell";
import { PainelCalendario } from "@/views/calendario-admin";
import { PainelFornecedores } from "@/views/fornecedores-admin";
import { PainelDepartamentos } from "@/views/departamentos-admin";
import { PainelTeams } from "@/views/teams-admin";
import { PainelIntegracoes } from "@/views/integracoes-admin";
import { PainelSegurancaEmpresa } from "@/views/seguranca-admin";
import { PainelPersonalizacao } from "@/views/personalizacao-admin";
import { PainelProjetosAdmin } from "@/views/projetos-admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { CRITICALITY_LABEL, type SystemCriticality } from "@/models/itsm-types";
import { CARGOS, ehCargo, type Cargo } from "@/models/cargos";
import type { Sistema, TipoSistema } from "@/repositories/catalogo.repo";
import type { Usuario } from "@/repositories/usuarios.repo";
import { Paginacao, usePaginacao } from "@/views/paginacao";
import { listarRecursosFn } from "@/services/recursos.functions";
import { cn } from "@/lib/utils";
import {
  FILTROS_PAPEL,
  PAPEIS,
  papelDe,
  rotuloPapel,
  type DadosPapel,
  type FiltroPapel,
} from "@/models/papeis";
import { SECOES_ADMINISTRACAO, type SecaoAdministracao } from "@/models/administracao-secoes";
import { ConfirmarExclusao } from "@/views/confirmar-exclusao";
import { DialogLink } from "@/views/dialog-link";
import { descreverVinculos } from "@/lib/vinculos";
import {
  usuarioAtualFn,
  listarUsuariosFn,
  listarEquipesFn,
  listarPerfisFn,
  listarDepartamentosFn,
  listarSistemasAdminFn,
  listarCategoriasFn,
  listarNotificacoesFn,
  criarUsuarioFn,
  atualizarUsuarioFn,
  definirUsuarioAtivoFn,
  criarSistemaFn,
  atualizarSistemaFn,
  definirSistemaAtivoFn,
  executarRotinasFn,
  processarFilaEmailFn,
  testarSmtpFn,
  gerarLinkAcessoFn,
  reenviarConviteFn,
  excluirSistemaFn,
  vinculosSistemaFn,
  type UsuarioInput,
  type UsuarioUpdateInput,
  type SistemaInput,
  type SistemaUpdateInput,
  type AtivoInput,
} from "@/services/cadastros.functions";
import { acessosUsuariosFn } from "@/services/seguranca.functions";
import { CLASSE_LINHA_EDITAVEL, linhaEditavel } from "@/lib/linha-editavel";

/** Radix não aceita SelectItem com value vazio. */
const SEM = "__nenhum__";

/**
 * Texto que sempre dá para chamar `.trim()`.
 *
 * O tipo `Usuario` promete `nome`, `email` e `login` como string, mas a
 * carga do GLPI grava nulo em quem não tem e-mail ou login de rede — e
 * o diálogo explodia ao abrir essas linhas, antes mesmo de desenhar o
 * formulário. A guarda fica na fronteira entre o dado e o estado do
 * formulário, que é onde o nulo deixa de ser aceitável.
 */
const texto = (v: string | null | undefined): string => v ?? "";

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="panel p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function fmt(v: Date | string | null | undefined): string {
  if (!v) return "—";
  const d = v instanceof Date ? v : new Date(v);
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ------------------------------------------------------------ diálogo usuário

interface FormUsuario {
  nome: string;
  email: string;
  departamentoId: string;
  /** Cargo ou SEM. Com o departamento, decide o perfil. */
  cargo: string;
  equipeId: string;
  admin: boolean;
}

const usuarioVazio: FormUsuario = {
  nome: "",
  email: "",
  departamentoId: SEM,
  cargo: SEM,
  equipeId: SEM,
  admin: false,
};

/** Administrador de TI vira "Analista": administrar é a chave à parte. */
function cargoDoPerfil(cargo: string | null | undefined): string {
  if (cargo === "administrador") return "analista";
  return ehCargo(cargo) ? cargo : SEM;
}

/**
 * Diálogo de usuário.
 *
 * Aceita ser controlado de fora para a lista poder abrir a edição pelo
 * clique na linha, mantendo uma única instância montada: antes havia um
 * Dialog por linha, e com a base do GLPI isso eram centenas de
 * componentes só esperando um clique que quase nunca vinha.
 */
function UserDialog({
  user,
  trigger,
  open: openProp,
  onOpenChange,
  onLink,
}: {
  user?: Usuario | undefined;
  trigger?: ReactNode | undefined;
  open?: boolean | undefined;
  onOpenChange?: ((v: boolean) => void) | undefined;
  /** Recebe o link de convite de um usuário recém-criado. */
  onLink?: ((url: string, aviso: string) => void) | undefined;
}) {
  const qc = useQueryClient();
  const [interno, setInterno] = useState(false);
  const open = openProp ?? interno;
  const setOpen = onOpenChange ?? setInterno;
  const [form, setForm] = useState<FormUsuario>(usuarioVazio);

  /**
   * Só marca os campos em vermelho depois da primeira tentativa.
   *
   * Pintar de erro um formulário recém-aberto acusa a pessoa de algo
   * que ela ainda não teve chance de fazer. Antes disso, o toast era o
   * único aviso — e ele some sem dizer qual campo estava errado.
   */
  const [tentou, setTentou] = useState(false);

  const equipes = useQuery({
    queryKey: ["equipes"],
    queryFn: () => listarEquipesFn(),
    enabled: open,
  });
  const perfis = useQuery({ queryKey: ["perfis"], queryFn: () => listarPerfisFn(), enabled: open });
  const departamentos = useQuery({
    queryKey: ["departamentos"],
    queryFn: () => listarDepartamentosFn(),
    enabled: open,
  });

  // Perfil atual da pessoa: dos do sistema sai o cargo; os criados pela
  // empresa não têm cargo e ficam como estão até alguém escolher um.
  const perfilAtual = (perfis.data ?? []).find((p) => p.id === user?.perfilId);
  const cargoAtual = cargoDoPerfil(perfilAtual?.cargo);

  useEffect(() => {
    if (!open) return;
    setTentou(false);
    setForm(
      user
        ? {
            nome: texto(user.nome),
            email: texto(user.email),
            departamentoId: user.departamentoId ?? SEM,
            cargo: cargoAtual,
            equipeId: user.equipeId ?? SEM,
            admin: user.admin ?? false,
          }
        : usuarioVazio,
    );
    // cargoAtual fica fora: os perfis chegam depois e não podem apagar o
    // que a pessoa já mudou. O efeito abaixo completa o cargo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user]);

  useEffect(() => {
    if (!open || !user || cargoAtual === SEM) return;
    setForm((f) => (f.cargo === SEM ? { ...f, cargo: cargoAtual } : f));
  }, [open, user, cargoAtual]);

  const departamentoEscolhido = (departamentos.data ?? []).find(
    (d) => d.id === form.departamentoId,
  );
  const ehTi = departamentoEscolhido?.ti === true;
  // Nome do perfil que a combinação vai dar, mostrado embaixo do campo.
  const perfilResultante =
    departamentoEscolhido && form.cargo !== SEM
      ? (perfis.data ?? []).find(
          (p) =>
            p.ativo &&
            p.cargo === form.cargo &&
            (p.area === null || p.area === (ehTi ? "ti" : "negocio")),
        )
      : undefined;
  // Quem tem perfil criado pela empresa pode salvar sem cargo (mantém).
  const mantemPerfilDaEmpresa = !!user && !!perfilAtual && perfilAtual.cargo === null;

  function sucesso() {
    qc.invalidateQueries({ queryKey: ["usuarios"] });
    qc.invalidateQueries({ queryKey: ["atendentes"] });
    toast.success(user ? "Usuário atualizado" : "Usuário cadastrado");
    setOpen(false);
  }
  const erro = (e: Error) => toast.error("Não foi possível salvar", { description: e.message });

  const criar = useMutation({
    mutationFn: (v: UsuarioInput) => criarUsuarioFn({ data: v }),
    onSuccess: (r) => {
      sucesso();
      const aviso = r.emailEnviado
        ? `Convite enviado por e-mail para ${r.email}. Se preferir, copie o link abaixo.`
        : `Não foi possível enviar o e-mail agora (vamos tentar de novo). Envie este link a ${r.email}.`;
      if (r.link) onLink?.(r.link, aviso);
      else if (r.emailEnviado) toast.info(`Aviso de acesso enviado para ${r.email}`);
    },
    onError: erro,
  });
  const atualizar = useMutation({
    mutationFn: (v: UsuarioUpdateInput) => atualizarUsuarioFn({ data: v }),
    onSuccess: sucesso,
    onError: erro,
  });

  const salvando = criar.isPending || atualizar.isPending;

  // Uma fonte só para a regra: o texto embaixo do campo, a borda
  // vermelha e a recusa ao salvar leem daqui. Duplicar a condição faria
  // o campo ficar vermelho sem impedir o envio, ou o contrário.
  //
  // `texto()` de novo aqui, e não só na carga: quem veio do GLPI sem
  // e-mail precisa cair na mensagem de campo obrigatório, não numa
  // tela branca.
  const nome = texto(form.nome).trim();
  const email = texto(form.email).trim();

  const erroNome = nome.length < 3 ? "Informe o nome completo." : null;
  const erroEmail =
    email === "" ? "Campo obrigatório." : !email.includes("@") ? "Informe um e-mail válido." : null;
  const erroDepartamento = departamentoEscolhido ? null : "Escolha o departamento.";
  const erroCargo = form.cargo === SEM && !mantemPerfilDaEmpresa ? "Escolha o perfil." : null;

  const classeErro = "border-destructive focus-visible:ring-destructive/40";

  function salvar() {
    setTentou(true);
    if (erroNome || erroEmail || erroDepartamento || erroCargo) {
      toast.error("Revise os campos destacados.");
      return;
    }

    const cargo: Cargo | undefined = ehCargo(form.cargo) ? form.cargo : undefined;
    const base = {
      nome,
      email,
      departamentoId: form.departamentoId,
      // Fora da TI não há equipe (o banco também garante).
      equipeId: ehTi && form.equipeId !== SEM ? form.equipeId : null,
      admin: form.admin,
    };

    // Capturado antes do desvio: o narrowing de `user` não sobrevive
    // ao spread do payload.
    const idExistente = user?.id;
    if (idExistente) {
      atualizar.mutate({ id: idExistente, ...base, ...(cargo ? { cargo } : {}) });
    } else if (cargo) {
      criar.mutate({ ...base, cargo });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{user ? "Editar usuário" : "Novo usuário"}</DialogTitle>
          <DialogDescription>
            O acesso é pelo e-mail: a pessoa recebe um convite para definir a senha. O perfil vem do
            departamento e do cargo; quem é de TI e tem equipe pode receber chamados.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="usr-nome">
              Nome completo <span className="text-destructive">*</span>
            </Label>
            <Input
              id="usr-nome"
              maxLength={200}
              aria-invalid={tentou && erroNome !== null}
              className={tentou && erroNome ? classeErro : undefined}
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
            />
            {tentou && erroNome ? <p className="text-xs text-destructive">{erroNome}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="usr-email">
              E-mail <span className="text-destructive">*</span>
            </Label>
            <Input
              id="usr-email"
              type="email"
              maxLength={320}
              aria-invalid={tentou && erroEmail !== null}
              className={tentou && erroEmail ? classeErro : undefined}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            {tentou && erroEmail ? <p className="text-xs text-destructive">{erroEmail}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label>
              Departamento <span className="text-destructive">*</span>
            </Label>
            <Select
              value={form.departamentoId}
              onValueChange={(v) => {
                const ti = (departamentos.data ?? []).find((d) => d.id === v)?.ti === true;
                // Saiu da TI: a equipe some do formulário e do cadastro.
                setForm({ ...form, departamentoId: v, equipeId: ti ? form.equipeId : SEM });
              }}
            >
              <SelectTrigger
                aria-invalid={tentou && erroDepartamento !== null}
                className={tentou && erroDepartamento ? classeErro : undefined}
              >
                <SelectValue placeholder="Escolha" />
              </SelectTrigger>
              <SelectContent>
                {(departamentos.data ?? [])
                  .filter((d) => d.ativo || d.id === form.departamentoId)
                  .map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.nome}
                      {d.ti ? " (TI)" : ""}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            {tentou && erroDepartamento ? (
              <p className="text-xs text-destructive">{erroDepartamento}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label>
              Perfil <span className="text-destructive">*</span>
            </Label>
            <Select value={form.cargo} onValueChange={(v) => setForm({ ...form, cargo: v })}>
              <SelectTrigger
                aria-invalid={tentou && erroCargo !== null}
                className={tentou && erroCargo ? classeErro : undefined}
              >
                <SelectValue placeholder="Escolha" />
              </SelectTrigger>
              <SelectContent>
                {CARGOS.map((c) => (
                  <SelectItem key={c.valor} value={c.valor}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {tentou && erroCargo ? (
              <p className="text-xs text-destructive">{erroCargo}</p>
            ) : perfilResultante ? (
              <p className="text-xs text-muted-foreground">
                Acesso: <span className="font-medium">{perfilResultante.nome}</span>
              </p>
            ) : mantemPerfilDaEmpresa && form.cargo === SEM ? (
              <p className="text-xs text-muted-foreground">
                Mantém o perfil atual: {perfilAtual?.nome}
              </p>
            ) : null}
          </div>
          {ehTi ? (
            <div className="space-y-1.5">
              <Label>Equipe de TI</Label>
              <Select
                value={form.equipeId}
                onValueChange={(v) => setForm({ ...form, equipeId: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEM}>Sem equipe</SelectItem>
                  {(equipes.data ?? []).map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Quem tem equipe pode receber chamados.
              </p>
            </div>
          ) : null}
          <div className="flex items-center gap-2 sm:col-span-2">
            <Switch
              id="usr-admin"
              checked={form.admin}
              onCheckedChange={(v) => setForm({ ...form, admin: v })}
            />
            <Label htmlFor="usr-admin" className="text-sm">
              Administrador do sistema
            </Label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------ diálogo sistema

/** Régua da criticidade para o negócio, mostrada no próprio campo. */
const CRITICIDADE_AJUDA: Record<SystemCriticality, string> = {
  alta: "para a operação",
  media: "degrada o trabalho",
  baixa: "conveniência",
};

const TIPO_SISTEMA_LABEL: Record<TipoSistema, string> = {
  aplicacao: "Aplicação",
  infraestrutura: "Infraestrutura",
};

interface FormSistema {
  nome: string;
  tipo: TipoSistema;
  descricao: string;
  categoriaId: string;
  responsavelId: string;
  atribuicaoId: string;
  equipeId: string;
  criticidade: SystemCriticality;
}

const sistemaVazio: FormSistema = {
  nome: "",
  tipo: "aplicacao",
  descricao: "",
  categoriaId: SEM,
  responsavelId: SEM,
  atribuicaoId: SEM,
  equipeId: SEM,
  criticidade: "media",
};

function SystemDialog({ system, trigger }: { system?: Sistema; trigger: ReactNode }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormSistema>(sistemaVazio);

  const usuarios = useQuery({
    queryKey: ["usuarios"],
    queryFn: () => listarUsuariosFn(),
    enabled: open,
  });
  const equipes = useQuery({
    queryKey: ["equipes"],
    queryFn: () => listarEquipesFn(),
    enabled: open,
  });
  const categorias = useQuery({
    queryKey: ["categorias", "sistema"],
    queryFn: () => listarCategoriasFn({ data: { escopo: "sistema" } }),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    setForm(
      system
        ? {
            nome: texto(system.nome),
            tipo: system.tipo,
            descricao: texto(system.descricao),
            categoriaId: system.categoriaId ?? SEM,
            responsavelId: system.responsavelId ?? SEM,
            atribuicaoId: system.atribuicaoId ?? SEM,
            equipeId: system.equipeId ?? SEM,
            criticidade: system.criticidade,
          }
        : sistemaVazio,
    );
  }, [open, system]);

  function sucesso() {
    qc.invalidateQueries({ queryKey: ["sistemas"] });
    qc.invalidateQueries({ queryKey: ["sistemas-admin"] });
    toast.success(system ? "Sistema atualizado" : "Sistema cadastrado");
    setOpen(false);
  }
  const erro = (e: Error) => toast.error("Não foi possível salvar", { description: e.message });

  const criar = useMutation({
    mutationFn: (v: SistemaInput) => criarSistemaFn({ data: v }),
    onSuccess: sucesso,
    onError: erro,
  });
  const atualizar = useMutation({
    mutationFn: (v: SistemaUpdateInput) => atualizarSistemaFn({ data: v }),
    onSuccess: sucesso,
    onError: erro,
  });

  const salvando = criar.isPending || atualizar.isPending;

  function salvar() {
    const nome = texto(form.nome).trim();
    if (nome.length < 2) {
      toast.error("Informe o nome do sistema.");
      return;
    }

    const payload = {
      nome,
      tipo: form.tipo,
      descricao: texto(form.descricao).trim() || null,
      categoriaId: form.categoriaId === SEM ? null : form.categoriaId,
      responsavelId: form.responsavelId === SEM ? null : form.responsavelId,
      atribuicaoId: form.atribuicaoId === SEM ? null : form.atribuicaoId,
      equipeId: form.equipeId === SEM ? null : form.equipeId,
      criticidade: form.criticidade,
    };

    const idExistente = system?.id;
    if (idExistente) {
      atualizar.mutate({ id: idExistente, ...payload });
    } else {
      criar.mutate(payload);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{system ? "Editar sistema" : "Novo sistema"}</DialogTitle>
          <DialogDescription>
            O dono decide sobre o sistema; o suporte recebe os chamados dele. A criticidade para o
            negócio sugere o impacto quando alguém abre um chamado.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Nome do sistema</Label>
            <Input
              maxLength={200}
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
              placeholder="Ex.: ERP"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Tipo</Label>
            <Select
              value={form.tipo}
              onValueChange={(v) => setForm({ ...form, tipo: v as TipoSistema })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="aplicacao">
                  Aplicação · ERP, portal, sistemas de negócio
                </SelectItem>
                <SelectItem value="infraestrutura">
                  Infraestrutura · rede, diretório, e-mail
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Criticidade para o negócio</Label>
            <Select
              value={form.criticidade}
              onValueChange={(v) => setForm({ ...form, criticidade: v as SystemCriticality })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["alta", "media", "baixa"] as const).map((c) => (
                  <SelectItem key={c} value={c}>
                    {CRITICALITY_LABEL[c]} · {CRITICIDADE_AJUDA[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Descrição</Label>
            <Textarea
              rows={2}
              maxLength={1000}
              value={form.descricao}
              onChange={(e) => setForm({ ...form, descricao: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Categoria</Label>
            <Select
              value={form.categoriaId}
              onValueChange={(v) => setForm({ ...form, categoriaId: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM}>Sem categoria</SelectItem>
                {(categorias.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Dono do sistema</Label>
            <Select
              value={form.responsavelId}
              onValueChange={(v) => setForm({ ...form, responsavelId: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM}>Não definido</SelectItem>
                {(usuarios.data ?? []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Suporte (recebe os chamados)</Label>
            <Select
              value={form.atribuicaoId}
              onValueChange={(v) => setForm({ ...form, atribuicaoId: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM}>Não definido</SelectItem>
                {(usuarios.data ?? []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Equipe responsável</Label>
            <Select value={form.equipeId} onValueChange={(v) => setForm({ ...form, equipeId: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM}>Sem equipe</SelectItem>
                {(equipes.data ?? []).map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------- tela

/** Recortes que os cartões aplicam sobre a lista de usuários. */
type FiltroCartao = "todos" | "admins" | "atendentes" | "nunca" | "pendentes";

/**
 * Cartão de indicador que também filtra.
 *
 * O número já estava lá dizendo "existem 14 administradores"; poder
 * clicar nele responde a pergunta seguinte — "quais?" — sem obrigar a
 * pessoa a adivinhar um termo de busca que separe esse grupo.
 *
 * O estado ligado é visível na borda e no `aria-pressed`: sem isso, a
 * lista filtrada parece uma lista incompleta.
 */
function CartaoFiltro({
  label,
  value,
  hint,
  ativo,
  onClick,
}: {
  label: string;
  value: string;
  hint?: string;
  ativo?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo ?? false}
      className={cn(
        "panel p-4 text-left transition-colors hover:border-primary/40",
        ativo ? "border-primary/60 bg-primary/5" : "",
      )}
    >
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </button>
  );
}

/**
 * Tabela de usuários de um grupo.
 *
 * Extraída porque a tela passou a mostrar dois blocos com o mesmo
 * formato — quem já é recurso e quem não é. Duas cópias do mesmo markup
 * divergiriam na primeira coluna que alguém acrescentasse.
 */
function TabelaUsuarios({
  usuarios,
  isAdmin,
  alternando,
  nomeDoPerfil,
  papelDoPerfil,
  onEditar,
  onAlternar,
  onGerarLink,
  gerandoLink,
  acessoDe,
  onReenviarConvite,
  reenviando,
  convitePendente,
}: {
  usuarios: Usuario[];
  isAdmin: boolean;
  alternando: boolean;
  nomeDoPerfil: (id: string | null) => string;
  papelDoPerfil: (id: string | null) => DadosPapel;
  onEditar: (u: Usuario) => void;
  onAlternar: (id: string, ativo: boolean) => void;
  onGerarLink: (id: string) => void;
  gerandoLink: boolean;
  onReenviarConvite: (id: string) => void;
  reenviando: boolean;
  /** Convite enviado e ainda não confirmado (nunca entrou nem criou senha). */
  convitePendente: (id: string) => boolean;
  /** Último acesso: data, null (nunca acessou) ou undefined (não sabemos). */
  acessoDe: (id: string) => string | null | undefined;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-4 py-2 font-medium">Usuário</th>
            <th className="px-4 py-2 font-medium">Departamento</th>
            <th className="px-4 py-2 font-medium">Equipe</th>
            <th className="px-4 py-2 font-medium">Papel</th>
            <th className="px-4 py-2 font-medium">Origem</th>
            <th className="px-4 py-2 font-medium">Situação</th>
            <th className="px-4 py-2 font-medium">Último acesso</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody>
          {usuarios.map((u) => (
            /* A linha inteira abre a edição: o lápis era um alvo de 14px
               numa linha de 900, e quem quer editar clica no nome. O
               botão de ativar/desativar para a propagação para não
               abrir o diálogo junto. */
            <tr
              key={u.id}
              onClick={isAdmin ? () => onEditar(u) : undefined}
              className={cn(
                "border-b border-border/60",
                u.ativo ? "" : "opacity-60",
                isAdmin ? "cursor-pointer transition-colors hover:bg-secondary/40" : "",
              )}
            >
              <td className="px-4 py-2">
                <span className="flex items-center gap-2">
                  {u.nome ?? "—"}
                  {u.admin ? (
                    <Badge variant="outline" className="gap-1 text-[10px]">
                      <ShieldCheck className="size-3" /> admin
                    </Badge>
                  ) : null}
                </span>
                <span className="block text-[11px] text-muted-foreground">
                  {u.email ?? "sem e-mail cadastrado"}
                </span>
              </td>
              <td className="px-4 py-2 text-muted-foreground">{u.departamento ?? "—"}</td>
              <td className="px-4 py-2 text-muted-foreground">{u.equipeNome ?? "—"}</td>
              <td className="px-4 py-2">
                <Badge
                  variant="outline"
                  className={cn("text-[10px]", PAPEIS[papelDe(papelDoPerfil(u.perfilId))].classe)}
                  title={u.perfilId ? `Perfil de acesso: ${nomeDoPerfil(u.perfilId)}` : undefined}
                >
                  {rotuloPapel(papelDoPerfil(u.perfilId))}
                </Badge>
              </td>
              <td className="px-4 py-2">
                <Badge variant="outline" className="text-[10px] uppercase">
                  {u.origem}
                </Badge>
              </td>
              <td className="px-4 py-2">
                {u.ativo && convitePendente(u.id) ? (
                  <span
                    className="text-warning"
                    title="Convite enviado. A pessoa ainda não confirmou o e-mail nem criou a senha."
                  >
                    Convite pendente
                  </span>
                ) : u.ativo ? (
                  <span className="text-success">Ativo</span>
                ) : (
                  <span className="text-muted-foreground">Inativo</span>
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-2">
                <UltimoAcesso valor={acessoDe(u.id)} />
              </td>
              <td className="px-4 py-2">
                {isAdmin ? (
                  <span className="flex justify-end gap-1">
                    {u.ativo && convitePendente(u.id) ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        title="Reenviar convite por e-mail"
                        disabled={reenviando}
                        onClick={(e) => {
                          e.stopPropagation();
                          onReenviarConvite(u.id);
                        }}
                      >
                        <Mail className="size-3.5 text-warning" />
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      title="Gerar link de acesso (primeiro acesso ou senha esquecida)"
                      disabled={gerandoLink}
                      onClick={(e) => {
                        e.stopPropagation();
                        onGerarLink(u.id);
                      }}
                    >
                      <KeyRound className="size-3.5 text-muted-foreground" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      title={u.ativo ? "Desativar" : "Reativar"}
                      disabled={alternando}
                      onClick={(e) => {
                        e.stopPropagation();
                        onAlternar(u.id, !u.ativo);
                      }}
                    >
                      {u.ativo ? (
                        <EyeOff className="size-3.5 text-muted-foreground" />
                      ) : (
                        <Eye className="size-3.5 text-success" />
                      )}
                    </Button>
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Bloco de usuários com título, paginação e tabela.
 *
 * A tela mostra dois grupos com o mesmo formato (quem já é recurso e
 * quem não é); um componente só evita duas cópias do mesmo markup.
 */
/** "Hoje, 14:05", "ontem", "12/11/2026" ou "Nunca acessou". */
function UltimoAcesso({ valor }: { valor: string | null | undefined }) {
  if (valor === undefined) return <span className="text-muted-foreground">—</span>;
  if (valor === null) return <span className="text-warning">Nunca acessou</span>;
  const d = new Date(valor);
  const hoje = new Date();
  const dias = Math.floor(
    (new Date(hoje.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000,
  );
  const texto =
    dias === 0
      ? `Hoje, ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
      : dias === 1
        ? "Ontem"
        : dias < 7
          ? `Há ${dias} dias`
          : d.toLocaleDateString("pt-BR");
  return (
    <span className="text-muted-foreground" title={d.toLocaleString("pt-BR")}>
      {texto}
    </span>
  );
}

function BlocoUsuarios({
  titulo,
  rotulo,
  vazio,
  pagina,
  total,
  ...tabela
}: {
  titulo: string;
  rotulo: string;
  vazio: string;
  pagina: ReturnType<typeof usePaginacao<Usuario>>;
  total: number;
} & Omit<Parameters<typeof TabelaUsuarios>[0], "usuarios">) {
  return (
    <section className="space-y-2">
      <h2 className="text-xs uppercase tracking-wide text-muted-foreground">
        {titulo} ({total})
      </h2>
      {total === 0 ? (
        <p className="panel px-5 py-8 text-center text-sm text-muted-foreground">{vazio}</p>
      ) : (
        <div className="panel overflow-hidden">
          <Paginacao {...pagina.controles} rotulo={rotulo} posicao="topo" />
          <TabelaUsuarios usuarios={pagina.visiveis} {...tabela} />
          <Paginacao {...pagina.controles} rotulo={rotulo} />
        </div>
      )}
    </section>
  );
}

export function Administracao({ secao }: { secao: SecaoAdministracao }) {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const [filtroPapel, setFiltroPapel] = useState<FiltroPapel>("todos");
  const [filtroCartao, setFiltroCartao] = useState<FiltroCartao>("todos");
  const aba = secao;
  // Um diálogo só para a lista inteira, aberto pela linha clicada.
  const [usuarioEditando, setUsuarioEditando] = useState<Usuario | undefined>(undefined);
  const [edicaoAberta, setEdicaoAberta] = useState(false);

  const usuario = useQuery({ queryKey: ["usuario-atual"], queryFn: () => usuarioAtualFn() });
  const usuariosQuery = useQuery({ queryKey: ["usuarios"], queryFn: () => listarUsuariosFn() });
  const sistemasQuery = useQuery({
    queryKey: ["sistemas-admin"],
    queryFn: () => listarSistemasAdminFn(),
  });
  // Só para saber quem já é recurso. A lista de recursos é pequena
  // perto da de usuários, e cruzar aqui evita uma consulta nova no
  // servidor só para responder "esta pessoa recebe tarefa?".
  const recursosQuery = useQuery({ queryKey: ["recursos"], queryFn: () => listarRecursosFn() });
  // O nome do perfil não vem na lista de usuários, só o id. A lista de
  // perfis tem meia dúzia de linhas: cruzar aqui sai mais barato do que
  // acrescentar um JOIN que toda tela de usuário passaria a pagar.
  const perfisQuery = useQuery({ queryKey: ["perfis"], queryFn: () => listarPerfisFn() });
  const notificacoes = useQuery({
    queryKey: ["notificacoes"],
    queryFn: () => listarNotificacoesFn(),
  });

  const isAdmin = usuario.data?.admin ?? false;
  const acessos = useQuery({
    queryKey: ["acessos-usuarios"],
    queryFn: () => acessosUsuariosFn(),
    enabled: isAdmin && secao === "usuarios",
  });
  const acessoDe = (id: string): string | null | undefined =>
    acessos.data && id in acessos.data.acessos ? acessos.data.acessos[id] : undefined;
  const pendentes = useMemo(() => new Set(acessos.data?.pendentes ?? []), [acessos.data]);
  const convitePendente = (id: string) => pendentes.has(id);
  const reenviarConvite = useMutation({
    mutationFn: (id: string) => reenviarConviteFn({ data: { id } }),
    onSuccess: (r) =>
      toast.success(`Convite reenviado para ${r.email}.`, {
        description: "Peça para a pessoa conferir também o lixo eletrônico.",
      }),
    onError: (e: Error) => toast.error(e.message),
  });

  /**
   * Edita feriados e localidades.
   *
   * Mais largo que `isAdmin` de propósito, e só para o calendário: o
   * resto desta tela continua restrito a administrador. Quem gerencia
   * projetos cadastra o feriado da cidade onde a equipe trabalha sem
   * precisar de acesso ao resto da Administração.
   */
  const podeCalendario =
    isAdmin || (usuario.data?.funcionalidades ?? []).includes("calendario.editar");

  const usuarios = useMemo(() => usuariosQuery.data ?? [], [usuariosQuery.data]);
  const sistemas = useMemo(() => sistemasQuery.data ?? [], [sistemasQuery.data]);

  const nomeDoPerfil = useMemo(() => {
    const mapa = new Map((perfisQuery.data ?? []).map((p) => [p.id, p.nome]));
    return (id: string | null) => (id ? (mapa.get(id) ?? "Perfil removido") : "Sem perfil");
  }, [perfisQuery.data]);

  /** Cargo, área e nome do perfil: decidem o papel exibido na lista. */
  const papelDoPerfil = useMemo(() => {
    const mapa = new Map((perfisQuery.data ?? []).map((p) => [p.id, p]));
    return (id: string | null): DadosPapel => {
      const p = id ? mapa.get(id) : undefined;
      if (!p) return { cargo: null, area: null, perfil: null };
      return { cargo: p.cargo, area: p.area, perfil: p.nome, perfilDoSistema: p.sistema };
    };
  }, [perfisQuery.data]);

  /** Ids de usuário que têm recurso ativo — são os que recebem tarefa. */
  const usuariosComRecurso = useMemo(() => {
    const ids = new Set<string>();
    for (const r of recursosQuery.data?.recursos ?? []) {
      if (r.ativo && r.usuarioId) ids.add(r.usuarioId);
    }
    return ids;
  }, [recursosQuery.data]);

  const erro = (e: Error) => toast.error("Não foi possível alterar", { description: e.message });

  const alternarUsuario = useMutation({
    mutationFn: (v: AtivoInput) => definirUsuarioAtivoFn({ data: v }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ["usuarios"] });
      qc.invalidateQueries({ queryKey: ["atendentes"] });
      toast.success(v.ativo ? "Usuário reativado" : "Usuário desativado");
    },
    onError: erro,
  });

  const [link, setLink] = useState<{ url: string; titulo: string; aviso?: string } | null>(null);
  const gerarLink = useMutation({
    mutationFn: (id: string) => gerarLinkAcessoFn({ data: { id } }),
    onSuccess: (r) => setLink({ url: r.link, titulo: "Link de acesso" }),
    onError: erro,
  });

  // Exclusão: a lixeira abre a confirmação, que primeiro consulta os
  // vínculos (chamados e projetos) e só então oferece o botão Excluir.
  const [sistemaExcluindo, setSistemaExcluindo] = useState<Sistema | null>(null);
  const vinculosSistema = useQuery({
    queryKey: ["vinculos-sistema", sistemaExcluindo?.id],
    queryFn: () => vinculosSistemaFn({ data: { id: sistemaExcluindo!.id } }),
    enabled: sistemaExcluindo !== null,
    staleTime: 0,
  });
  const excluirSistema = useMutation({
    mutationFn: (id: string) => excluirSistemaFn({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sistemas"] });
      qc.invalidateQueries({ queryKey: ["sistemas-admin"] });
      setSistemaExcluindo(null);
      toast.success("Sistema excluído");
    },
    onError: erro,
  });

  const alternarSistema = useMutation({
    mutationFn: (v: AtivoInput) => definirSistemaAtivoFn({ data: v }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ["sistemas-admin"] });
      qc.invalidateQueries({ queryKey: ["sistemas"] });
      toast.success(v.ativo ? "Sistema reativado" : "Sistema desativado");
    },
    onError: erro,
  });

  const processarFila = useMutation({
    mutationFn: () => processarFilaEmailFn(),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["notificacoes"] });
      toast.success(`${r.enviadas} enviada(s), ${r.falhas} falha(s)`, {
        description: r.erros[0] ?? undefined,
      });
    },
    onError: erro,
  });

  // Gera os lembretes de projeto e despacha a fila, na ordem. É a mesma
  // rotina que o cron chamaria — existe como botão porque o agendador
  // ainda não foi decidido.
  const executarRotinas = useMutation({
    mutationFn: () => executarRotinasFn(),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["notificacoes"] });
      qc.invalidateQueries({ queryKey: ["projetos"] });
      const detalhe = [
        `${r.lembretes.enfileirados} lembrete(s) gerado(s)`,
        r.lembretes.paralisados > 0 ? `${r.lembretes.paralisados} projeto(s) paralisado(s)` : "",
        r.lembretes.jaAvisadosHoje > 0 ? `${r.lembretes.jaAvisadosHoje} já avisado(s) hoje` : "",
        r.lembretes.semGerente > 0 ? `${r.lembretes.semGerente} projeto(s) sem gerente` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      toast.success(`${r.fila.enviadas} e-mail(s) enviado(s), ${r.fila.falhas} falha(s)`, {
        description: detalhe,
      });
    },
    onError: erro,
  });

  const testarSmtp = useMutation({
    mutationFn: () => testarSmtpFn(),
    onSuccess: () => toast.success("Conexão SMTP funcionando"),
    onError: (e: Error) => toast.error("SMTP inacessível", { description: e.message }),
  });

  /**
   * Nome e e-mail entram com guarda de nulo.
   *
   * A sincronização do GLPI traz pessoas sem e-mail cadastrado, e o
   * filtro só tocava nesses campos quando havia texto digitado — por
   * isso a tela abria bem e quebrava na primeira tecla da busca.
   */
  const usuariosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return usuarios
      .filter((u) => mostrarInativos || u.ativo)
      .filter((u) => {
        if (filtroCartao === "admins") return u.admin;
        if (filtroCartao === "atendentes") return u.equipeId !== null;
        if (filtroCartao === "nunca") return acessoDe(u.id) === null;
        if (filtroCartao === "pendentes") return u.ativo && convitePendente(u.id);
        return true;
      })
      .filter((u) =>
        FILTROS_PAPEL.find((f) => f.valor === filtroPapel)!.aceita(
          papelDe(papelDoPerfil(u.perfilId)),
        ),
      )
      .filter(
        (u) =>
          !q ||
          texto(u.nome).toLowerCase().includes(q) ||
          texto(u.email).toLowerCase().includes(q) ||
          texto(u.departamento).toLowerCase().includes(q),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuarios, busca, mostrarInativos, filtroCartao, filtroPapel, papelDoPerfil, acessos.data]);

  /**
   * Dois blocos: quem já recebe tarefa e quem ainda não.
   *
   * Com mais de mil pessoas vindas do GLPI, a lista única escondia
   * justamente as poucas que interessam no dia a dia — quem tem recurso
   * cadastrado e pode ser responsável por uma atividade. Separar em
   * blocos põe esse grupo no topo sem esconder o resto, que continua ali
   * para quando alguém novo precisar de acesso.
   */
  const comRecurso = useMemo(
    () => usuariosFiltrados.filter((u) => usuariosComRecurso.has(u.id)),
    [usuariosFiltrados, usuariosComRecurso],
  );
  const semRecurso = useMemo(
    () => usuariosFiltrados.filter((u) => !usuariosComRecurso.has(u.id)),
    [usuariosFiltrados, usuariosComRecurso],
  );

  const chave = `${busca}|${mostrarInativos}|${filtroCartao}|${filtroPapel}`;
  const paginaComRecurso = usePaginacao(comRecurso, `rec|${chave}`);
  const paginaSemRecurso = usePaginacao(semRecurso, `sem|${chave}`);

  const sistemasFiltrados = useMemo(
    () => sistemas.filter((s) => mostrarInativos || s.ativo),
    [sistemas, mostrarInativos],
  );

  const carregando = usuariosQuery.isPending || sistemasQuery.isPending;

  // Mesmas ações nos dois blocos de usuários (com e sem recurso).
  const propsTabela = {
    isAdmin,
    alternando: alternarUsuario.isPending,
    nomeDoPerfil,
    papelDoPerfil,
    onEditar: abrirEdicao,
    onAlternar: (id: string, ativo: boolean) => alternarUsuario.mutate({ id, ativo }),
    onGerarLink: (id: string) => gerarLink.mutate(id),
    gerandoLink: gerarLink.isPending,
    acessoDe,
    onReenviarConvite: (id: string) => reenviarConvite.mutate(id),
    reenviando: reenviarConvite.isPending,
    convitePendente,
  };

  function abrirEdicao(u: Usuario) {
    setUsuarioEditando(u);
    setEdicaoAberta(true);
  }

  function alternarCartao(f: FiltroCartao) {
    setFiltroCartao((atual) => (atual === f ? "todos" : f));
  }

  return (
    <AppShell
      trilha="Administração"
      title={SECOES_ADMINISTRACAO[secao].titulo}
      subtitle={SECOES_ADMINISTRACAO[secao].subtitulo}
      actions={
        secao === "usuarios" || secao === "sistemas" ? (
          <Button
            variant="ghost"
            size="sm"
            className="gap-2 text-muted-foreground"
            onClick={() => setMostrarInativos((v) => !v)}
          >
            {mostrarInativos ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
            {mostrarInativos ? "Ocultar inativos" : "Mostrar inativos"}
          </Button>
        ) : undefined
      }
    >
      {!isAdmin ? (
        <div className="panel mb-4 border-warning/40 p-4 text-sm text-muted-foreground">
          Você pode consultar os cadastros, mas somente administradores podem alterá-los.
          {podeCalendario ? " A aba Calendário é a exceção: seu perfil pode editá-la." : ""}
        </div>
      ) : null}

      {/* Os cartões filtram a lista de usuários: só fazem sentido aqui. */}
      {secao === "usuarios" ? (
        <div
          className={cn(
            "mb-4 grid gap-3",
            isAdmin ? "sm:grid-cols-3 lg:grid-cols-5" : "sm:grid-cols-3",
          )}
        >
          <CartaoFiltro
            label="Usuários"
            value={String(usuarios.filter((u) => u.ativo).length)}
            hint="ativos no sistema"
            ativo={filtroCartao === "todos"}
            onClick={() => setFiltroCartao("todos")}
          />
          <CartaoFiltro
            label="Administradores"
            value={String(usuarios.filter((u) => u.admin && u.ativo).length)}
            hint="com acesso total"
            ativo={filtroCartao === "admins"}
            onClick={() => alternarCartao("admins")}
          />
          <CartaoFiltro
            label="Atendentes"
            value={String(usuarios.filter((u) => u.equipeId && u.ativo).length)}
            hint="podem receber chamado"
            ativo={filtroCartao === "atendentes"}
            onClick={() => alternarCartao("atendentes")}
          />
          {isAdmin ? (
            <CartaoFiltro
              label="Nunca acessaram"
              value={
                acessos.data
                  ? String(usuarios.filter((u) => u.ativo && acessoDe(u.id) === null).length)
                  : "—"
              }
              hint="ainda não entraram no sistema"
              ativo={filtroCartao === "nunca"}
              onClick={() => alternarCartao("nunca")}
            />
          ) : null}
          {isAdmin ? (
            <CartaoFiltro
              label="Convite pendente"
              value={
                acessos.data
                  ? String(usuarios.filter((u) => u.ativo && convitePendente(u.id)).length)
                  : "—"
              }
              hint="não confirmaram o e-mail"
              ativo={filtroCartao === "pendentes"}
              onClick={() => alternarCartao("pendentes")}
            />
          ) : null}
        </div>
      ) : null}

      {carregando ? (
        <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando cadastros...
        </p>
      ) : (
        <Tabs value={aba}>
          {/* -------------------------------------------------- usuários */}
          <TabsContent value="usuarios" className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-56 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por nome, e-mail ou departamento"
                  className="pl-8"
                />
              </div>
              {isAdmin ? (
                <UserDialog
                  onLink={(url, aviso) => setLink({ url, titulo: "Usuário cadastrado", aviso })}
                  trigger={
                    <Button size="sm" className="gap-2">
                      <Plus className="size-4" /> Novo usuário
                    </Button>
                  }
                />
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por papel">
              {FILTROS_PAPEL.map((f) => {
                const n = usuarios.filter(
                  (u) =>
                    (mostrarInativos || u.ativo) && f.aceita(papelDe(papelDoPerfil(u.perfilId))),
                ).length;
                if (f.valor !== "todos" && n === 0) return null;
                return (
                  <button
                    key={f.valor}
                    type="button"
                    aria-pressed={filtroPapel === f.valor}
                    onClick={() => setFiltroPapel(f.valor)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition-colors",
                      filtroPapel === f.valor
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border text-muted-foreground hover:bg-secondary/60",
                    )}
                  >
                    {f.label} · {n}
                  </button>
                );
              })}
            </div>

            {isAdmin ? (
              <p className="text-xs text-muted-foreground">
                Clique em qualquer linha para editar o usuário.
              </p>
            ) : null}

            {filtroCartao !== "todos" ? (
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                Mostrando apenas{" "}
                {filtroCartao === "admins"
                  ? "administradores"
                  : filtroCartao === "nunca"
                    ? "quem nunca acessou (use a chave para gerar um link de acesso)"
                    : filtroCartao === "pendentes"
                      ? "convites pendentes (use o envelope para reenviar o convite)"
                      : "atendentes"}
                .
                <button
                  type="button"
                  onClick={() => setFiltroCartao("todos")}
                  className="text-primary hover:underline"
                >
                  Ver todos
                </button>
              </p>
            ) : null}

            <BlocoUsuarios
              titulo="Cadastrados como recurso"
              rotulo="com recurso"
              vazio="Ninguém aqui. Cadastre em Recursos e capacidade para que a pessoa possa receber tarefa de projeto."
              pagina={paginaComRecurso}
              total={comRecurso.length}
              {...propsTabela}
            />
            <BlocoUsuarios
              titulo="Demais usuários"
              rotulo="usuários"
              vazio="Nenhum usuário fora dos recursos com os filtros atuais."
              pagina={paginaSemRecurso}
              total={semRecurso.length}
              {...propsTabela}
            />
          </TabsContent>

          {/* -------------------------------------------------- sistemas */}
          <TabsContent value="sistemas" className="mt-4 space-y-4">
            {isAdmin ? (
              <SystemDialog
                trigger={
                  <Button size="sm" className="gap-2">
                    <Plus className="size-4" /> Novo sistema
                  </Button>
                }
              />
            ) : null}

            <div className="panel overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-2 font-medium">Sistema</th>
                    <th className="px-4 py-2 font-medium">Tipo</th>
                    <th className="px-4 py-2 font-medium">Categoria</th>
                    <th className="px-4 py-2 font-medium">Dono</th>
                    <th className="px-4 py-2 font-medium">Suporte</th>
                    <th className="px-4 py-2 font-medium">Criticidade</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {sistemasFiltrados.map((s) => (
                    <tr
                      key={s.id}
                      {...linhaEditavel(isAdmin)}
                      className={cn(
                        "border-b border-border/60",
                        isAdmin ? CLASSE_LINHA_EDITAVEL : "",
                        s.ativo ? "" : "opacity-60",
                      )}
                    >
                      <td className="px-4 py-2">
                        <span className="block">{s.nome}</span>
                        <span className="block text-[11px] text-muted-foreground">
                          {s.equipeNome ?? "Sem equipe"}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">
                        {TIPO_SISTEMA_LABEL[s.tipo]}
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">{s.categoriaNome ?? "—"}</td>
                      <td className="px-4 py-2 text-muted-foreground">
                        {s.responsavelNome ?? "—"}
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">{s.atribuicaoNome ?? "—"}</td>
                      <td className="px-4 py-2">
                        <Badge
                          variant="outline"
                          className={
                            s.criticidade === "alta"
                              ? "border-destructive/40 text-destructive"
                              : s.criticidade === "media"
                                ? "border-warning/40 text-warning"
                                : ""
                          }
                        >
                          {CRITICALITY_LABEL[s.criticidade]}
                        </Badge>
                      </td>
                      <td className="px-4 py-2">
                        {isAdmin ? (
                          <span className="flex justify-end gap-1">
                            <SystemDialog
                              system={s}
                              trigger={
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7"
                                  title="Editar"
                                  data-editar
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                              }
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              title={s.ativo ? "Desativar" : "Reativar"}
                              disabled={alternarSistema.isPending}
                              onClick={() => alternarSistema.mutate({ id: s.id, ativo: !s.ativo })}
                            >
                              {s.ativo ? (
                                <EyeOff className="size-3.5 text-muted-foreground" />
                              ) : (
                                <Eye className="size-3.5 text-success" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                              title="Excluir"
                              disabled={excluirSistema.isPending}
                              onClick={() => setSistemaExcluindo(s)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                  {sistemasFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                        Nenhum sistema cadastrado. Chamados de incidente exigem um sistema.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </TabsContent>

          {/* ------------------------------------------------ calendário */}
          <TabsContent value="calendario" className="mt-4">
            {/* Localidades e feriados mudam as datas de todo projeto da
                empresa — é configuração de instalação, e por isso mora
                aqui e não dentro de um projeto.

                Tem permissão própria: quem gerencia projetos cadastra o
                feriado da cidade onde a equipe trabalha sem precisar
                ser administrador do sistema. */}
            <PainelCalendario isAdmin={podeCalendario} />
          </TabsContent>

          {/* --------------------------------------------- departamentos */}
          <TabsContent value="departamentos" className="mt-4">
            <PainelDepartamentos isAdmin={isAdmin} />
          </TabsContent>

          {/* ---------------------------------------------- fornecedores */}
          <TabsContent value="fornecedores" className="mt-4">
            <PainelFornecedores isAdmin={isAdmin} />
          </TabsContent>

          {/* ------------------------------------------------- projetos */}
          <TabsContent value="projetos" className="mt-4 max-w-3xl">
            <PainelProjetosAdmin isAdmin={isAdmin} />
          </TabsContent>

          {/* -------------------------------------------- personalização */}
          <TabsContent value="personalizacao" className="mt-4 max-w-3xl">
            {isAdmin ? (
              <PainelPersonalizacao />
            ) : (
              <p className="text-sm text-muted-foreground">
                Só administradores alteram a personalização da empresa.
              </p>
            )}
          </TabsContent>

          {/* ------------------------------------------------- segurança */}
          <TabsContent value="seguranca" className="mt-4">
            {isAdmin ? (
              <PainelSegurancaEmpresa />
            ) : (
              <p className="text-sm text-muted-foreground">
                Só administradores alteram a segurança da empresa.
              </p>
            )}
          </TabsContent>

          {/* ----------------------------------------------- integrações */}
          <TabsContent value="integracoes" className="mt-4">
            {isAdmin ? (
              <PainelIntegracoes />
            ) : (
              <p className="text-sm text-muted-foreground">
                Só administradores gerenciam chaves de API e webhooks.
              </p>
            )}
          </TabsContent>

          {/* ----------------------------------------------- notificações */}
          <TabsContent value="notificacoes" className="mt-4 space-y-4">
            {isAdmin ? <PainelTeams /> : null}

            <h2 className="pt-2 text-sm font-semibold">E-mails</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <Kpi label="Enviadas" value={String(notificacoes.data?.contagem["enviado"] ?? 0)} />
              <Kpi label="Pendentes" value={String(notificacoes.data?.contagem["pendente"] ?? 0)} />
              <Kpi label="Com erro" value={String(notificacoes.data?.contagem["erro"] ?? 0)} />
            </div>

            {isAdmin ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={testarSmtp.isPending}
                  onClick={() => testarSmtp.mutate()}
                >
                  {testarSmtp.isPending ? "Testando..." : "Testar conexão SMTP"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={processarFila.isPending}
                  onClick={() => processarFila.mutate()}
                >
                  {processarFila.isPending ? "Enviando..." : "Processar fila agora"}
                </Button>
                <Button
                  size="sm"
                  disabled={executarRotinas.isPending}
                  onClick={() => executarRotinas.mutate()}
                >
                  {executarRotinas.isPending ? "Executando..." : "Executar rotinas do dia"}
                </Button>
                <span className="text-xs text-muted-foreground">
                  As rotinas geram os lembretes de projeto, paralisam o que está parado e despacham
                  a fila. O agendador ainda não existe: por ora, alguém precisa clicar.
                </span>
              </div>
            ) : null}

            {(notificacoes.data?.lista.length ?? 0) === 0 ? (
              <div className="panel p-5 text-sm text-muted-foreground">
                <p className="font-medium text-foreground">Nenhuma notificação registrada.</p>
                <p className="mt-1">
                  A fila é alimentada quando um chamado é aberto ou muda de status. Abra um chamado
                  e volte aqui.
                </p>
                <p className="mt-2">
                  O envio depende das variáveis <code className="font-mono">SMTP_*</code> no
                  ambiente do servidor.
                </p>
              </div>
            ) : (
              <div className="panel overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-2 font-medium">Destinatário</th>
                      <th className="px-4 py-2 font-medium">Assunto</th>
                      <th className="px-4 py-2 font-medium">Situação</th>
                      <th className="px-4 py-2 font-medium">Criada</th>
                      <th className="px-4 py-2 font-medium">Enviada</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(notificacoes.data?.lista ?? []).map((n) => (
                      <tr key={n.id} className="border-b border-border/60">
                        <td className="px-4 py-2">
                          <span className="block">{n.destinatarioNome ?? "—"}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {n.destinatarioEmail}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-muted-foreground">{n.assunto}</td>
                        <td className="px-4 py-2">
                          <Badge
                            variant="outline"
                            className={
                              n.status === "erro"
                                ? "border-destructive/40 text-destructive"
                                : n.status === "pendente"
                                  ? "border-warning/40 text-warning"
                                  : "border-success/40 text-success"
                            }
                          >
                            {n.status}
                          </Badge>
                          {n.tentativas > 0 ? (
                            <span className="ml-1 text-[11px] text-muted-foreground">
                              {n.tentativas}x
                            </span>
                          ) : null}
                          {n.erro ? (
                            <span className="mt-1 block text-[11px] text-destructive">
                              {n.erro}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-2 font-mono text-xs text-muted-foreground">
                          {fmt(n.criadoEm)}
                        </td>
                        <td className="px-4 py-2 font-mono text-xs text-muted-foreground">
                          {fmt(n.enviadoEm)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}

      {/* Fora das abas: é a linha da tabela que o abre, e mantê-lo aqui
          evita remontá-lo a cada troca de aba ou de página. */}
      <UserDialog
        user={usuarioEditando}
        open={edicaoAberta}
        onOpenChange={(v) => {
          setEdicaoAberta(v);
          if (!v) setUsuarioEditando(undefined);
        }}
      />
      <DialogLink link={link} onFechar={() => setLink(null)} />
      <ConfirmarExclusao
        aberto={sistemaExcluindo !== null}
        onAbertoChange={(v) => (v ? null : setSistemaExcluindo(null))}
        nome={sistemaExcluindo?.nome ?? ""}
        verificando={vinculosSistema.isPending}
        vinculos={descreverVinculos(vinculosSistema.data)}
        excluindo={excluirSistema.isPending}
        onConfirmar={() => sistemaExcluindo && excluirSistema.mutate(sistemaExcluindo.id)}
      />
    </AppShell>
  );
}
