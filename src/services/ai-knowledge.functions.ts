import { createServerFn } from "@tanstack/react-start";
import { generateText, Output, NoObjectGeneratedError } from "ai";
import { z } from "zod";
import { createAiProvider, AI_MODEL } from "@/services/ai-provider.server";

const Input = z.object({
  tema: z.string().min(5).max(300),
  contexto: z.string().max(4000).optional(),
});

const ArticleSchema = z.object({
  titulo: z.string(),
  categoria: z.string(),
  resumo: z.string(),
  conteudo: z.string(),
});

export type GeneratedArticle = z.infer<typeof ArticleSchema>;

export const generateKnowledgeArticle = createServerFn({ method: "POST" })
  .validator((data: unknown) => Input.parse(data))
  .handler(async ({ data }): Promise<GeneratedArticle> => {
    const { iaAutorizada, registrarUsoIa } = await import("@/services/ia-cota.server");
    const ctx = await iaAutorizada();
    const gateway = createAiProvider({ structuredOutputs: true });

    const prompt = `Você é um analista de TI que escreve artigos de base de conhecimento (ITIL) padronizados.

Gere um artigo sobre: ${data.tema}
${data.contexto ? `\nContexto de incidentes recorrentes registrados:\n${data.contexto}` : ""}

Regras:
- "categoria": uma entre Infraestrutura, Aplicações, Acessos, Estações de trabalho, Redes, Processos.
- "resumo": até 160 caracteres.
- "conteudo": texto padronizado com as seções, em linhas separadas: "Sintoma:", "Causa provável:", "Solução passo a passo:" (passos numerados), "Quando escalar:". Máximo 1400 caracteres.
- Português do Brasil, objetivo, sem markdown.`;

    try {
      const { output, totalUsage } = await generateText({
        model: gateway(AI_MODEL),
        output: Output.object({ schema: ArticleSchema }),
        prompt,
      });
      await registrarUsoIa(ctx, "conhecimento", totalUsage);
      return {
        titulo: output.titulo.slice(0, 120),
        categoria: output.categoria.slice(0, 40),
        resumo: output.resumo.slice(0, 160),
        conteudo: output.conteudo.slice(0, 1400),
      };
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) {
        throw new Error("A IA não conseguiu gerar o artigo. Detalhe melhor o tema.");
      }
      throw error;
    }
  });
