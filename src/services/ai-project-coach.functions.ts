import { createServerFn } from "@tanstack/react-start";
import { generateText, Output, NoObjectGeneratedError } from "ai";
import { z } from "zod";
import { createAiProvider, AI_MODEL } from "@/services/ai-provider.server";

const Input = z.object({
  resumo: z.string().min(20).max(12000),
});

/** Ação que a tela oferece para corrigir o problema (botão no Instrutor). */
export const ACOES_COACH = [
  "criar_tarefa",
  "definir_responsaveis",
  "definir_predecessoras",
  "criar_marco",
  "salvar_baseline",
  "criar_risco",
  "registrar_atencao",
  "registrar_acompanhamento",
  "nenhuma",
] as const;
export type AcaoCoach = (typeof ACOES_COACH)[number];

const CoachSchema = z.object({
  nota: z.number(),
  veredito: z.enum(["bom", "regular", "ruim"]),
  resumo: z.string(),
  pontosFortes: z.array(z.string()),
  problemas: z.array(
    z.object({
      titulo: z.string(),
      severidade: z.enum(["alta", "media", "baixa"]),
      recomendacao: z.string(),
      acao: z.enum(ACOES_COACH),
    }),
  ),
});

export type CoachResult = z.infer<typeof CoachSchema>;

export const evaluateProjectPlan = createServerFn({ method: "POST" })
  .validator((data: unknown) => Input.parse(data))
  .handler(async ({ data }): Promise<CoachResult> => {
    const { iaAutorizada, registrarUsoIa } = await import("@/services/ia-cota.server");
    const ctx = await iaAutorizada();
    const gateway = createAiProvider({ structuredOutputs: true });

    const prompt = `Você é um instrutor de gerenciamento de projetos baseado nas boas práticas do PMI (PMBOK) e em técnicas de cronograma (WBS, CPM, marcos, estimativas).

Avalie a qualidade do detalhamento do projeto abaixo e aponte problemas objetivos, por exemplo:
- detalhamento insuficiente de tarefas (poucas tarefas para a duração do projeto);
- tarefas com duração muito longa (pacotes de trabalho acima de ~2 semanas devem ser decompostos);
- ausência de marcos, de predecessoras ou de responsáveis atribuídos;
- ausência de riscos cadastrados ou de atualizações de status recentes;
- caminho crítico frágil (quase todas as tarefas críticas) ou cronograma sem sequenciamento;
- progresso incoerente com o tempo decorrido.

Regras de resposta:
- "nota" de 0 a 100 sobre a qualidade do planejamento.
- "veredito": bom (>=75), regular (50-74), ruim (<50).
- "resumo" com até 300 caracteres.
- até 4 pontos fortes e até 6 problemas, cada um com recomendação prática e acionável.
- "acao" de cada problema, a que melhor resolve: criar_tarefa (detalhar ou decompor o cronograma), definir_responsaveis, definir_predecessoras, criar_marco, salvar_baseline, criar_risco, registrar_atencao (decisão pendente), registrar_acompanhamento (atualização de status) ou nenhuma.
- Se os dados disserem que a empresa não usa atualizações de status, não aponte problema sobre isso.
- Escreva em português do Brasil, direto e sem rodeios.

Dados do projeto:
${data.resumo}`;

    try {
      const { output, totalUsage } = await generateText({
        model: gateway(AI_MODEL),
        output: Output.object({ schema: CoachSchema }),
        prompt,
      });
      await registrarUsoIa(ctx, "instrutor", totalUsage);
      return {
        ...output,
        nota: Math.max(0, Math.min(100, Math.round(output.nota))),
        resumo: output.resumo.slice(0, 300),
        pontosFortes: output.pontosFortes.slice(0, 4),
        problemas: output.problemas.slice(0, 6),
      };
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) {
        throw new Error("A IA não conseguiu avaliar o projeto. Tente novamente em instantes.");
      }
      throw error;
    }
  });
