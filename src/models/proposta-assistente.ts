/** Propostas do assistente (tarefa ou risco) que a pessoa confirma num cartão. */
export type PropostaAssistente =
  | {
      tipo: "tarefa";
      projetoId: string;
      projetoNome: string;
      nome: string;
      inicio: string;
      duracaoHoras: number;
      marco: boolean;
    }
  | {
      tipo: "risco";
      projetoId: string;
      projetoNome: string;
      descricao: string;
      probabilidade: "alta" | "media" | "baixa";
      impacto: "alto" | "medio" | "baixo";
      mitigacao: string | null;
    };

/** Extrai as propostas das partes de ferramenta de uma mensagem. */
export function propostasDe(parts: unknown[]): { id: string; proposta: PropostaAssistente }[] {
  const lista: { id: string; proposta: PropostaAssistente }[] = [];
  for (const p of parts as {
    type?: string;
    state?: string;
    toolCallId?: string;
    output?: { ok?: boolean; proposta?: PropostaAssistente };
  }[]) {
    if (
      (p.type === "tool-proporTarefa" || p.type === "tool-proporRisco") &&
      p.state === "output-available" &&
      p.output?.ok &&
      p.output.proposta &&
      p.toolCallId
    ) {
      lista.push({ id: p.toolCallId, proposta: p.output.proposta });
    }
  }
  return lista;
}
