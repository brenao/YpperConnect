import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { toast } from "sonner";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SeletorUsuario } from "@/views/seletor-usuario";
import {
  IMPACTOS_MUDANCA,
  IMPACTO_MUDANCA_LABEL,
  RISCOS_MUDANCA,
  RISCO_MUDANCA_LABEL,
  TIPOS_MUDANCA,
  TIPO_MUDANCA_AJUDA,
  TIPO_MUDANCA_LABEL,
  type ImpactoMudanca,
  type Mudanca,
  type RiscoMudanca,
  type TipoMudanca,
} from "@/models/mudancas";
import {
  listarEquipesFn,
  listarSistemasFn,
  listarUsuariosFn,
} from "@/services/cadastros.functions";
import {
  atualizarMudancaFn,
  criarMudancaFn,
  type MudancaInput,
} from "@/services/mudancas.functions";
import { cn } from "@/lib/utils";

/** Valor sentinela dos selects: Radix não aceita SelectItem com value="". */
const NENHUM = "__nenhum__";

/** ISO → valor do <input type="datetime-local"> no fuso do navegador. */
function paraInputLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const deInputLocal = (v: string): string | null => (v ? new Date(v).toISOString() : null);

export function DialogoMudanca({
  mudanca,
  aberto,
  onAbertoChange,
  onSalva,
}: {
  mudanca?: Mudanca | undefined;
  aberto: boolean;
  onAbertoChange: (v: boolean) => void;
  onSalva?: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [tipo, setTipo] = useState<TipoMudanca>("normal");
  const [risco, setRisco] = useState<RiscoMudanca>("medio");
  const [impacto, setImpacto] = useState<ImpactoMudanca>("medio");
  const [sistemaId, setSistemaId] = useState<string>(NENHUM);
  const [equipeId, setEquipeId] = useState<string>(NENHUM);
  const [responsavelId, setResponsavelId] = useState<string | null>(null);
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [planoImplantacao, setPlanoImplantacao] = useState("");
  const [planoRetorno, setPlanoRetorno] = useState("");
  const [planoTeste, setPlanoTeste] = useState("");
  const [aprovadores, setAprovadores] = useState<string[]>([]);
  const [tentou, setTentou] = useState(false);

  const sistemas = useQuery({
    queryKey: ["sistemas"],
    queryFn: () => listarSistemasFn(),
    enabled: aberto,
  });
  const equipes = useQuery({
    queryKey: ["equipes"],
    queryFn: () => listarEquipesFn(),
    enabled: aberto,
  });
  const usuarios = useQuery({
    queryKey: ["usuarios"],
    queryFn: () => listarUsuariosFn(),
    enabled: aberto,
  });
  const nomePorId = useMemo(
    () => new Map((usuarios.data ?? []).map((u) => [u.id, u.nome])),
    [usuarios.data],
  );

  useEffect(() => {
    if (!aberto) return;
    const m = mudanca;
    setTentou(false);
    setTitulo(m?.titulo ?? "");
    setDescricao(m?.descricao ?? "");
    setTipo(m?.tipo ?? "normal");
    setRisco(m?.risco ?? "medio");
    setImpacto(m?.impacto ?? "medio");
    setSistemaId(m?.sistemaId ?? NENHUM);
    setEquipeId(m?.equipeId ?? NENHUM);
    setResponsavelId(m?.responsavelId ?? null);
    setInicio(paraInputLocal(m?.inicioPrevisto ?? null));
    setFim(paraInputLocal(m?.fimPrevisto ?? null));
    setPlanoImplantacao(m?.planoImplantacao ?? "");
    setPlanoRetorno(m?.planoRetorno ?? "");
    setPlanoTeste(m?.planoTeste ?? "");
    setAprovadores(m?.aprovadores.map((a) => a.usuarioId) ?? []);
  }, [aberto, mudanca]);

  // Padrão é só para risco baixo: escolher padrão ajusta o risco.
  function mudarTipo(t: TipoMudanca) {
    setTipo(t);
    if (t === "padrao") setRisco("baixo");
  }

  const erros = {
    titulo: titulo.trim().length < 3 ? "Informe o título." : null,
    descricao: descricao.trim().length < 3 ? "Descreva a mudança e o motivo." : null,
    risco: tipo === "padrao" && risco !== "baixo" ? "Mudança padrão é só para risco baixo." : null,
    fim:
      inicio && fim && Date.parse(fim) <= Date.parse(inicio)
        ? "O fim precisa ser depois do início."
        : null,
  };
  const temErro = Object.values(erros).some((e) => e !== null);

  const salvar = useMutation({
    mutationFn: async () => {
      const dados: MudancaInput = {
        titulo: titulo.trim(),
        descricao: descricao.trim(),
        tipo,
        risco,
        impacto,
        sistemaId: sistemaId === NENHUM ? null : sistemaId,
        servicoId: mudanca?.servicoId ?? null,
        responsavelId,
        equipeId: equipeId === NENHUM ? null : equipeId,
        planoImplantacao: planoImplantacao || null,
        planoRetorno: planoRetorno || null,
        planoTeste: planoTeste || null,
        inicioPrevisto: deInputLocal(inicio),
        fimPrevisto: deInputLocal(fim),
        aprovadores: tipo === "padrao" ? [] : aprovadores,
      };
      if (mudanca) {
        await atualizarMudancaFn({ data: { id: mudanca.id, dados } });
        return mudanca.id;
      }
      return (await criarMudancaFn({ data: dados })).id;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["mudancas"] });
      qc.invalidateQueries({ queryKey: ["mudanca", id] });
      toast.success(mudanca ? "Mudança atualizada" : "Mudança registrada como rascunho", {
        description: mudanca ? undefined : "Revise e envie para aprovação quando estiver pronta.",
      });
      onAbertoChange(false);
      onSalva?.(id);
    },
    onError: (e: Error) => toast.error("Não foi possível salvar", { description: e.message }),
  });

  function enviar() {
    setTentou(true);
    if (temErro) return;
    salvar.mutate();
  }

  const Erro = ({ msg }: { msg: string | null }) =>
    tentou && msg ? <p className="text-xs text-destructive">{msg}</p> : null;

  const campo = (rotulo: ReactNode, conteudo: ReactNode, className?: string) => (
    <div className={cn("space-y-1.5", className)}>
      <Label>{rotulo}</Label>
      {conteudo}
    </div>
  );

  const obrigatorio = <span className="text-destructive">*</span>;

  return (
    <Dialog open={aberto} onOpenChange={onAbertoChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{mudanca ? `Editar ${mudanca.codigo}` : "Nova mudança"}</DialogTitle>
          <DialogDescription>
            Fica como rascunho até ser enviada. Para enviar, preencha os planos de implantação e de
            retorno, a janela e (exceto na padrão) os aprovadores.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          {campo(
            <>Título {obrigatorio}</>,
            <>
              <Input
                maxLength={200}
                value={titulo}
                placeholder="Ex.: Atualizar o firewall da matriz"
                onChange={(e) => setTitulo(e.target.value)}
              />
              <Erro msg={erros.titulo} />
            </>,
            "sm:col-span-2",
          )}

          {campo(
            <>O que muda e por quê {obrigatorio}</>,
            <>
              <Textarea
                rows={3}
                maxLength={10000}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
              <Erro msg={erros.descricao} />
            </>,
            "sm:col-span-2",
          )}

          {campo(
            "Tipo",
            <>
              <Select value={tipo} onValueChange={(v) => mudarTipo(v as TipoMudanca)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS_MUDANCA.map((t) => (
                    <SelectItem key={t} value={t}>
                      {TIPO_MUDANCA_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{TIPO_MUDANCA_AJUDA[tipo]}</p>
            </>,
          )}

          <div className="grid grid-cols-2 gap-3">
            {campo(
              "Risco",
              <>
                <Select value={risco} onValueChange={(v) => setRisco(v as RiscoMudanca)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RISCOS_MUDANCA.map((r) => (
                      <SelectItem key={r} value={r} disabled={tipo === "padrao" && r !== "baixo"}>
                        {RISCO_MUDANCA_LABEL[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Erro msg={erros.risco} />
              </>,
            )}
            {campo(
              "Impacto",
              <Select value={impacto} onValueChange={(v) => setImpacto(v as ImpactoMudanca)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {IMPACTOS_MUDANCA.map((i) => (
                    <SelectItem key={i} value={i}>
                      {IMPACTO_MUDANCA_LABEL[i]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>,
            )}
          </div>

          {campo(
            "Sistema afetado",
            <Select value={sistemaId} onValueChange={setSistemaId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NENHUM}>Nenhum</SelectItem>
                {(sistemas.data ?? []).map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>,
          )}

          {campo(
            "Equipe",
            <Select value={equipeId} onValueChange={setEquipeId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NENHUM}>Nenhuma</SelectItem>
                {(equipes.data ?? [])
                  .filter((e) => e.ativo || e.id === mudanca?.equipeId)
                  .map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nome}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>,
          )}

          {campo(
            "Responsável pela execução",
            <SeletorUsuario
              valor={responsavelId}
              onMudar={(id) => setResponsavelId(id)}
              rotuloVazio="Sem responsável"
            />,
            "sm:col-span-2",
          )}

          {campo(
            "Início previsto",
            <Input
              type="datetime-local"
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
            />,
          )}
          {campo(
            "Fim previsto",
            <>
              <Input type="datetime-local" value={fim} onChange={(e) => setFim(e.target.value)} />
              <Erro msg={erros.fim} />
            </>,
          )}

          {campo(
            "Plano de implantação",
            <Textarea
              rows={3}
              value={planoImplantacao}
              placeholder="Passo a passo da execução"
              onChange={(e) => setPlanoImplantacao(e.target.value)}
            />,
            "sm:col-span-2",
          )}
          {campo(
            "Plano de retorno",
            <Textarea
              rows={3}
              value={planoRetorno}
              placeholder="Como desfazer se algo der errado"
              onChange={(e) => setPlanoRetorno(e.target.value)}
            />,
            "sm:col-span-2",
          )}
          {campo(
            "Plano de testes (opcional)",
            <Textarea
              rows={2}
              value={planoTeste}
              placeholder="Como confirmar que deu certo"
              onChange={(e) => setPlanoTeste(e.target.value)}
            />,
            "sm:col-span-2",
          )}

          {tipo === "padrao" ? null : (
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Aprovadores (comitê de mudanças)</Label>
              <p className="text-xs text-muted-foreground">
                {tipo === "emergencial"
                  ? "Emergencial: basta um aprovar."
                  : "Normal: todos precisam aprovar."}{" "}
                Uma rejeição devolve a mudança para ajuste.
              </p>
              {aprovadores.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {aprovadores.map((id) => (
                    <span
                      key={id}
                      className="flex items-center gap-1 rounded-full border border-border bg-muted/50 py-0.5 pl-2.5 pr-1 text-xs"
                    >
                      {nomePorId.get(id) ?? "…"}
                      <button
                        type="button"
                        className="rounded-full p-0.5 hover:bg-muted"
                        title="Tirar"
                        onClick={() => setAprovadores((l) => l.filter((x) => x !== id))}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              <SeletorUsuario
                valor={null}
                placeholder="Digite o nome para incluir um aprovador"
                onMudar={(id) => {
                  if (id && !aprovadores.includes(id)) setAprovadores((l) => [...l, id]);
                }}
              />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onAbertoChange(false)} disabled={salvar.isPending}>
            Cancelar
          </Button>
          <Button onClick={enviar} disabled={salvar.isPending}>
            {salvar.isPending ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
