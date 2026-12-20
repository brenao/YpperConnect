import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, ListPlus, Loader2, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { criarRiscoFn, criarTarefaFn } from "@/services/projetos.functions";
import type { PropostaAssistente } from "@/models/proposta-assistente";

const NIVEL: Record<string, string> = {
  alta: "alta",
  media: "média",
  baixa: "baixa",
  alto: "alto",
  medio: "médio",
  baixo: "baixo",
};

/**
 * Cartão de confirmação das propostas do assistente (tarefa ou risco).
 *
 * A IA só prepara: quem grava é a pessoa, ao clicar em Criar, pelas
 * mesmas funções e permissões das telas do projeto.
 */
export function CartaoProposta({ proposta }: { proposta: PropostaAssistente }) {
  const [estado, setEstado] = useState<"aberto" | "criado" | "descartado">("aberto");
  const criar = useMutation({
    mutationFn: async () => {
      if (proposta.tipo === "tarefa") {
        await criarTarefaFn({
          data: {
            projetoId: proposta.projetoId,
            nome: proposta.nome,
            inicio: new Date(`${proposta.inicio}T09:00:00`),
            marco: proposta.marco,
            ...(proposta.marco ? {} : { duracao: proposta.duracaoHoras, duracaoUnidade: "horas" }),
          },
        });
      } else {
        await criarRiscoFn({
          data: {
            projetoId: proposta.projetoId,
            descricao: proposta.descricao,
            probabilidade: proposta.probabilidade,
            impacto: proposta.impacto,
            mitigacao: proposta.mitigacao,
          },
        });
      }
    },
    onSuccess: () => {
      setEstado("criado");
      toast.success(proposta.tipo === "tarefa" ? "Tarefa criada" : "Risco registrado", {
        description: proposta.projetoNome,
      });
    },
    onError: (e: Error) => toast.error("Não foi possível criar", { description: e.message }),
  });

  if (estado === "descartado") {
    return <p className="text-xs text-muted-foreground">Proposta descartada.</p>;
  }

  return (
    <div className="max-w-[85%] rounded-xl border border-primary/40 bg-primary/5 px-4 py-3 text-sm">
      <p className="flex items-center gap-2 font-medium">
        {proposta.tipo === "tarefa" ? (
          <ListPlus className="size-4 text-primary" />
        ) : (
          <ShieldAlert className="size-4 text-warning" />
        )}
        {proposta.tipo === "tarefa"
          ? proposta.marco
            ? "Novo marco"
            : "Nova tarefa"
          : "Novo risco"}{" "}
        em{" "}
        <a href={`/projetos/${proposta.projetoId}`} className="text-primary hover:underline">
          {proposta.projetoNome}
        </a>
      </p>
      {proposta.tipo === "tarefa" ? (
        <ul className="mt-2 space-y-0.5 text-muted-foreground">
          <li>
            <span className="text-foreground">{proposta.nome}</span>
          </li>
          <li>Início: {proposta.inicio.split("-").reverse().join("/")}</li>
          {!proposta.marco ? <li>Esforço: {proposta.duracaoHoras}h</li> : null}
        </ul>
      ) : (
        <ul className="mt-2 space-y-0.5 text-muted-foreground">
          <li>
            <span className="text-foreground">{proposta.descricao}</span>
          </li>
          <li>
            Probabilidade {NIVEL[proposta.probabilidade]} · impacto {NIVEL[proposta.impacto]}
          </li>
          {proposta.mitigacao ? <li>Resposta: {proposta.mitigacao}</li> : null}
        </ul>
      )}
      {estado === "criado" ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-success">
          <CheckCircle2 className="size-3.5" /> Criado no projeto.
        </p>
      ) : (
        <div className="mt-3 flex gap-2">
          <Button size="sm" disabled={criar.isPending} onClick={() => criar.mutate()}>
            {criar.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Criar
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={criar.isPending}
            onClick={() => setEstado("descartado")}
          >
            <X className="size-3.5" /> Descartar
          </Button>
        </div>
      )}
    </div>
  );
}
