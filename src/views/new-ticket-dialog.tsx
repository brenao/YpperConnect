import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Sparkles, Loader2, X } from "lucide-react";
import { toast } from "sonner";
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
import { SeletorBusca } from "@/views/seletor-busca";
import { SugestoesArtigos } from "@/views/sugestoes-artigos";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  PRIORITY_LABEL,
  TYPE_LABEL,
  requiresSystem,
  resolvePriority,
  type Impact,
  type RecordType,
  type Urgency,
} from "@/models/itsm-types";
import {
  buscarIncidentesFn,
  criarChamadoFn,
  type NovoChamadoInput,
} from "@/services/chamados.functions";
import { listarServicosFn, listarSistemasFn, usuarioAtualFn } from "@/services/cadastros.functions";
import { PriorityBadge } from "./badges";

// Usuários finais não podem abrir registros do tipo "Problema".
const USER_TYPES: RecordType[] = ["incidente", "requisicao", "melhoria", "tarefa"];

/** Radix não aceita SelectItem com value vazio. */
const SEM_SELECAO = "__nenhum__";

/**
 * Portal externo que assume a abertura de chamado, quando houver.
 *
 * Vem do ambiente e não do código porque o endereço é de um host
 * interno, e o repositório tem um espelho público — URL de máquina da
 * rede não se publica. Também deixa a troca de endereço ser
 * configuração, não commit.
 *
 * Embutida no bundle em tempo de build, como toda variável `VITE_`:
 * precisa existir onde o Jenkins roda o build, não no servidor que
 * executa a aplicação. Sem ela, o formulário interno continua valendo.
 *
 * Colchetes por causa de noPropertyAccessFromIndexSignature.
 */
const URL_PORTAL_CHAMADOS = (import.meta.env["VITE_URL_ABRIR_CHAMADO"] ?? "").trim();

/**
 * Botão que leva ao portal externo, na mesma aba.
 *
 * Mesma aba de propósito: abrir chamado é a tarefa inteira da pessoa
 * naquele momento, não uma consulta paralela. Nova aba deixaria duas
 * janelas do mesmo assunto abertas e a de trás desatualizada.
 */
function BotaoPortalExterno() {
  return (
    <Button
      size="sm"
      className="gap-2"
      onClick={() => {
        window.location.href = URL_PORTAL_CHAMADOS;
      }}
    >
      <Plus className="size-4" />
      Abrir chamado
    </Button>
  );
}

/**
 * Escolhe o destino do botão uma vez, no carregamento do módulo.
 *
 * A decisão fica aqui fora e não dentro do componente para que os hooks
 * do formulário só existam quando o formulário existe: um `return`
 * antecipado antes deles mudaria a quantidade de hooks entre um
 * ambiente e outro.
 */
/** "Outros" sempre no fim da lista: é a saída quando nada mais serve. */
function outrosPorUltimo<T extends { nome: string }>(lista: T[]): T[] {
  const ehOutros = (n: string) => n.trim().toLowerCase() === "outros";
  return [...lista.filter((x) => !ehOutros(x.nome)), ...lista.filter((x) => ehOutros(x.nome))];
}

export function NewTicketDialog({
  tipoInicial,
  rotulo,
  variante = "default",
}: {
  /** Tipo já escolhido ao abrir (ex.: "problema" na tela de Problemas). */
  tipoInicial?: RecordType;
  /** Texto do botão. */
  rotulo?: string;
  /** "outline" quando a tela já tem a sua ação principal ao lado. */
  variante?: "default" | "outline";
} = {}) {
  // Problema é registro interno da TI: nunca vai para o portal externo.
  if (URL_PORTAL_CHAMADOS !== "" && tipoInicial === undefined) return <BotaoPortalExterno />;
  return <DialogoNovoChamado tipoInicial={tipoInicial} rotulo={rotulo} variante={variante} />;
}

function DialogoNovoChamado({
  tipoInicial,
  rotulo,
  variante = "default",
}: {
  tipoInicial?: RecordType | undefined;
  rotulo?: string | undefined;
  variante?: "default" | "outline";
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const usuario = useQuery({ queryKey: ["usuario-atual"], queryFn: () => usuarioAtualFn() });
  // Só carrega catálogo quando o diálogo abre.
  const servicos = useQuery({
    queryKey: ["servicos"],
    queryFn: () => listarServicosFn(),
    enabled: open,
  });
  const sistemas = useQuery({
    queryKey: ["sistemas"],
    queryFn: () => listarSistemasFn(),
    enabled: open,
  });

  const isTi = usuario.data ? usuario.data.admin || usuario.data.equipeId !== null : false;
  const tiposDisponiveis: RecordType[] = isTi ? [...USER_TYPES, "problema"] : USER_TYPES;

  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [tipo, setTipo] = useState<RecordType>(tipoInicial ?? "incidente");
  const [servicoId, setServicoId] = useState<string>(SEM_SELECAO);
  const [sistemaId, setSistemaId] = useState<string>(SEM_SELECAO);
  const [impacto, setImpacto] = useState<Impact>("medio");
  const [urgencia, setUrgencia] = useState<Urgency>("media");
  // Problema: incidentes que ele investiga (pelo menos um).
  const [incidentes, setIncidentes] = useState<{ id: string; codigo: string; titulo: string }[]>(
    [],
  );
  const [buscaInc, setBuscaInc] = useState("");
  const resultadoInc = useQuery({
    queryKey: ["busca-incidentes", buscaInc],
    queryFn: () => buscarIncidentesFn({ data: { termo: buscaInc } }),
    enabled: open && tipo === "problema",
  });

  const prioridade = resolvePriority(impacto, urgencia);
  const sistemaObrigatorio = requiresSystem(tipo);
  const servicoSelecionado = servicos.data?.find((s) => s.id === servicoId);

  const criar = useMutation({
    mutationFn: (v: NovoChamadoInput) => criarChamadoFn({ data: v }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["chamados"] });
      qc.invalidateQueries({ queryKey: ["problemas"] });
      toast.success(`${r.codigo} registrado`, {
        description: `Classificado como ${PRIORITY_LABEL[prioridade]}`,
      });
      limpar();
      setOpen(false);
    },
    onError: (e: Error) =>
      toast.error("Não foi possível registrar o chamado", { description: e.message }),
  });

  /**
   * A criticidade do sistema para o negócio sugere o impacto: incidente
   * no ERP crítico começa como impacto alto. É sugestão — quem abre pode
   * ajustar, porque nem toda falha num sistema crítico para a empresa.
   */
  function escolherSistema(id: string) {
    setSistemaId(id);
    const s = sistemas.data?.find((x) => x.id === id);
    if (s)
      setImpacto(s.criticidade === "alta" ? "alto" : s.criticidade === "media" ? "medio" : "baixo");
  }

  function limpar() {
    setTitulo("");
    setDescricao("");
    setSistemaId(SEM_SELECAO);
    setIncidentes([]);
    setBuscaInc("");
  }

  function submit() {
    if (titulo.trim().length < 5) {
      toast.error("Descreva o título com pelo menos 5 caracteres.");
      return;
    }
    if (descricao.trim().length < 5) {
      toast.error("Descreva o que aconteceu com pelo menos 5 caracteres.");
      return;
    }
    if (tipo === "problema" && incidentes.length === 0) {
      toast.error("Escolha pelo menos um incidente que este problema vai investigar.");
      return;
    }
    if (sistemaObrigatorio && sistemaId === SEM_SELECAO) {
      toast.error(`Selecione o sistema afetado para ${TYPE_LABEL[tipo].toLowerCase()}.`);
      return;
    }

    criar.mutate({
      titulo: titulo.trim().slice(0, 300),
      descricao: descricao.trim(),
      tipo,
      // Categoria e equipe vêm do serviço: o catálogo é quem roteia.
      categoriaId: servicoSelecionado?.categoriaId ?? null,
      servicoId: servicoId === SEM_SELECAO ? null : servicoId,
      sistemaId: sistemaObrigatorio && sistemaId !== SEM_SELECAO ? sistemaId : null,
      impacto,
      urgencia,
      equipeId: servicoSelecionado?.equipeId ?? null,
      origem: "portal",
      ...(tipo === "problema" ? { incidentes: incidentes.map((i) => i.id) } : {}),
    });
  }

  const carregandoCatalogo = open && (servicos.isPending || sistemas.isPending);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={variante} className="gap-2 rounded-full px-4">
          <Plus className="size-4" />
          {rotulo ?? "Abrir chamado"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:w-[85vw] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Canal único de atendimento</DialogTitle>
          <DialogDescription>
            A prioridade é calculada automaticamente pela matriz de impacto × urgência.
          </DialogDescription>
        </DialogHeader>

        {carregandoCatalogo ? (
          <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando catálogo...
          </p>
        ) : (
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>Classificação</Label>
                <Select value={tipo} onValueChange={(v) => setTipo(v as RecordType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {tiposDisponiveis.map((t) => (
                      <SelectItem key={t} value={t}>
                        {TYPE_LABEL[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {sistemaObrigatorio && (
                <div className="grid gap-2">
                  <Label>
                    Sistema afetado <span className="text-destructive">*</span>
                  </Label>
                  {/* Digitável: a lista de sistemas pode ser longa. */}
                  <SeletorBusca
                    opcoes={outrosPorUltimo(sistemas.data ?? []).map((s) => ({
                      value: s.id,
                      label: s.nome,
                      detalhe: s.equipeNome,
                    }))}
                    value={sistemaId === SEM_SELECAO ? "" : sistemaId}
                    onChange={escolherSistema}
                    placeholder="Selecione o sistema"
                    placeholderBusca="Digite o nome do sistema..."
                    vazio="Nenhum sistema com esse nome."
                  />
                  {sistemas.data?.length === 0 ? (
                    <p className="text-xs text-warning">
                      Nenhum sistema cadastrado. Cadastre em Administração antes de abrir este tipo
                      de chamado.
                    </p>
                  ) : null}
                </div>
              )}
            </div>

            {tipo === "problema" ? (
              <div className="grid gap-2">
                <Label htmlFor="busca-incidente">
                  Incidentes relacionados <span className="text-destructive">*</span>
                </Label>
                <p className="-mt-1 text-xs text-muted-foreground">
                  O problema investiga a causa raiz de incidentes. Escolha pelo menos um.
                </p>
                {incidentes.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {incidentes.map((i) => (
                      <span
                        key={i.id}
                        className="flex items-center gap-1 rounded-full border border-border bg-muted/50 py-0.5 pl-2.5 pr-1 text-xs"
                      >
                        <span className="font-mono">{i.codigo}</span>
                        <span className="max-w-40 truncate">{i.titulo}</span>
                        <button
                          type="button"
                          className="rounded-full p-0.5 hover:bg-muted"
                          aria-label={`Tirar ${i.codigo}`}
                          onClick={() => setIncidentes((l) => l.filter((x) => x.id !== i.id))}
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}
                <Input
                  id="busca-incidente"
                  value={buscaInc}
                  onChange={(e) => setBuscaInc(e.target.value)}
                  placeholder="Busque pelo código ou título do incidente"
                />
                <div className="max-h-40 overflow-y-auto rounded-md border border-border p-1">
                  {resultadoInc.isPending ? (
                    <p className="px-2 py-1.5 text-xs text-muted-foreground">Buscando...</p>
                  ) : (resultadoInc.data ?? []).filter(
                      (r) => !incidentes.some((x) => x.id === r.id),
                    ).length === 0 ? (
                    <p className="px-2 py-1.5 text-xs text-muted-foreground">
                      Nenhum incidente encontrado.
                    </p>
                  ) : (
                    (resultadoInc.data ?? [])
                      .filter((r) => !incidentes.some((x) => x.id === r.id))
                      .map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                          onClick={() =>
                            setIncidentes((l) => [
                              ...l,
                              { id: r.id, codigo: r.codigo, titulo: r.titulo },
                            ])
                          }
                        >
                          <span className="font-mono text-xs text-muted-foreground">
                            {r.codigo}
                          </span>
                          <span className="min-w-0 flex-1 truncate">{r.titulo}</span>
                          {r.jaTemProblema ? (
                            <span className="text-[10px] text-warning">já tem problema</span>
                          ) : null}
                        </button>
                      ))
                  )}
                </div>
              </div>
            ) : null}

            <div className="grid gap-2">
              <Label htmlFor="titulo">Título</Label>
              <Input
                id="titulo"
                maxLength={300}
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex.: ERP indisponível na unidade matriz"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="descricao">Descrição</Label>
              <Textarea
                id="descricao"
                maxLength={2000}
                rows={3}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="O que aconteceu, desde quando e quantas pessoas foram afetadas"
              />
            </div>

            {/* Problema é investigação da TI, não dúvida que um artigo resolve. */}
            {tipo !== "problema" ? (
              <SugestoesArtigos
                texto={`${titulo} ${descricao}`}
                onResolvido={() => {
                  setTitulo("");
                  setDescricao("");
                  setOpen(false);
                }}
              />
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="grid gap-2">
                <Label>Serviço do catálogo</Label>
                <Select value={servicoId} onValueChange={setServicoId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o serviço" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SEM_SELECAO}>Selecione o serviço</SelectItem>
                    {outrosPorUltimo(servicos.data ?? []).map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label>Impacto</Label>
                <Select value={impacto} onValueChange={(v) => setImpacto(v as Impact)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="alto">Alto · operação essencial</SelectItem>
                    <SelectItem value="medio">Médio · área ou processo</SelectItem>
                    <SelectItem value="baixo">Baixo · poucos usuários</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label>Urgência</Label>
                <Select value={urgencia} onValueChange={(v) => setUrgencia(v as Urgency)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="alta">Alta · sem alternativa</SelectItem>
                    <SelectItem value="media">Média · alternativa limitada</SelectItem>
                    <SelectItem value="baixa">Baixa · planejável</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Solicitante deixou de ser texto livre: é o usuário autenticado. */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted-foreground">
                Abrindo como{" "}
                <strong className="text-foreground">{usuario.data?.nome ?? "..."}</strong>
                {servicoSelecionado?.equipeNome ? (
                  <>
                    {" · atendimento por "}
                    <strong className="text-foreground">{servicoSelecionado.equipeNome}</strong>
                  </>
                ) : null}
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2">
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Sparkles className="size-3.5 text-primary" />
                  Prioridade sugerida
                </span>
                <PriorityBadge value={prioridade} full />
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={criar.isPending}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={criar.isPending || carregandoCatalogo}>
            {criar.isPending ? "Registrando..." : "Registrar chamado"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
