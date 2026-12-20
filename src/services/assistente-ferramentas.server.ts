import { tool } from "ai";
import { z } from "zod";
import type { ContextoUsuario } from "@/services/current-user.server";
import { PRIORITY_LABEL, STATUS_LABEL, type TicketStatus } from "@/models/itsm-types";

/**
 * Ferramentas do assistente. Só leitura, sempre com o cliente da
 * sessão: o banco (RLS) mostra apenas o que o próprio usuário já pode
 * ver nas telas. Nada aqui cria, altera ou apaga: as "propostas" de
 * tarefa e risco só voltam para a tela, e quem grava é o usuário ao
 * confirmar no cartão (com as permissões de sempre).
 */

const ABERTOS: TicketStatus[] = ["novo", "triagem", "em_andamento", "aguardando"];
const MAX_LISTA = 10;

const escopo = z
  .enum(["meus", "todos"])
  .describe(
    "meus = chamados que o usuário abriu ou que estão com ele; todos = todos os que o usuário pode ver",
  );

function dataBr(d: Date | null): string | null {
  return d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null;
}

export function ferramentasDoAssistente(ctx: ContextoUsuario) {
  const carregarAbertos = async (e: "meus" | "todos") => {
    const { listarChamados } = await import("@/repositories/chamados.repo");
    const lista = await listarChamados({ status: ABERTOS, limite: 2000 });
    return e === "meus"
      ? lista.filter((c) => c.solicitanteId === ctx.id || c.responsavelId === ctx.id)
      : lista;
  };

  return {
    resumoChamados: tool({
      description:
        "Conta os chamados em aberto (novo, em triagem, em andamento, aguardando) por situação e prioridade, e quantos estão com o prazo estourado. Use para perguntas como 'quantos chamados estão abertos?'.",
      inputSchema: z.object({ escopo }),
      execute: async ({ escopo: e }) => {
        const lista = await carregarAbertos(e);
        const agora = Date.now();
        const porSituacao: Record<string, number> = {};
        const porPrioridade: Record<string, number> = {};
        for (const c of lista) {
          const s = STATUS_LABEL[c.status];
          const p = PRIORITY_LABEL[c.prioridade];
          porSituacao[s] = (porSituacao[s] ?? 0) + 1;
          porPrioridade[p] = (porPrioridade[p] ?? 0) + 1;
        }
        return {
          empresa: ctx.tenantNome,
          escopo: e,
          totalAbertos: lista.length,
          comPrazoEstourado: lista.filter((c) => c.prazoSla.getTime() < agora).length,
          porSituacao,
          porPrioridade,
        };
      },
    }),

    listarChamadosAbertos: tool({
      description: `Lista até ${MAX_LISTA} chamados em aberto, os mais recentes primeiro, com código, título, situação, prioridade, prazo e responsável.`,
      inputSchema: z.object({
        escopo,
        prioridade: z
          .enum(["P1", "P2", "P3", "P4"])
          .optional()
          .describe("Filtra por prioridade, se o usuário pedir"),
        somenteAtrasados: z.boolean().optional().describe("true = só os com prazo estourado"),
      }),
      execute: async ({ escopo: e, prioridade, somenteAtrasados }) => {
        const agora = Date.now();
        const lista = (await carregarAbertos(e))
          .filter((c) => !prioridade || c.prioridade === prioridade)
          .filter((c) => !somenteAtrasados || c.prazoSla.getTime() < agora);
        return {
          empresa: ctx.tenantNome,
          total: lista.length,
          mostrando: Math.min(lista.length, MAX_LISTA),
          chamados: lista.slice(0, MAX_LISTA).map((c) => ({
            codigo: c.codigo,
            titulo: c.titulo,
            situacao: STATUS_LABEL[c.status],
            prioridade: PRIORITY_LABEL[c.prioridade],
            prazo: dataBr(c.prazoSla),
            atrasado: c.prazoSla.getTime() < agora,
            responsavel: c.responsavelNome ?? "sem responsável",
            link: `/chamados?id=${c.id}`,
          })),
        };
      },
    }),

    consultarChamado: tool({
      description:
        "Mostra a situação de um chamado pelo código (por exemplo INC-1024, REQ-1003). Use quando o usuário citar um código.",
      inputSchema: z.object({
        // Sem .regex() no esquema: a OpenAI recusa padrões que não reconhece.
        // A validação do formato fica no execute.
        codigo: z.string().min(3).max(20).describe("Código do chamado, como INC-1024"),
      }),
      execute: async ({ codigo }) => {
        if (!/^[A-Za-z]{2,6}-[0-9]{1,8}$/.test(codigo.trim())) {
          return { encontrado: false, codigo, motivo: "Código em formato inválido" };
        }
        const { buscarChamadoPorCodigo } = await import("@/repositories/chamados.repo");
        const c = await buscarChamadoPorCodigo(codigo.trim().toUpperCase());
        if (!c) return { encontrado: false, codigo };
        return {
          encontrado: true,
          codigo: c.codigo,
          titulo: c.titulo,
          situacao: STATUS_LABEL[c.status],
          prioridade: PRIORITY_LABEL[c.prioridade],
          sistema: c.sistemaNome,
          servico: c.servicoNome,
          solicitante: c.solicitanteNome,
          responsavel: c.responsavelNome ?? "sem responsável",
          equipe: c.equipeNome,
          abertoEm: dataBr(c.criadoEm),
          prazo: dataBr(c.prazoSla),
          resolvidoEm: dataBr(c.resolvidoEm),
          solucao: c.descricaoEncerramento,
          link: `/chamados?id=${c.id}`,
        };
      },
    }),

    buscarProjetos: tool({
      description:
        "Lista os projetos que o usuário pode ver (id, nome, situação), filtrando por parte do nome. Use antes de propor tarefa ou risco, para achar o id do projeto.",
      inputSchema: z.object({
        termo: z
          .string()
          .max(80)
          .optional()
          .describe("Parte do nome do projeto; vazio lista todos"),
      }),
      execute: async ({ termo }) => {
        const { listarProjetos } = await import("@/repositories/projetos.repo");
        const t = (termo ?? "").trim().toLowerCase();
        const lista = (await listarProjetos(ctx))
          .filter((p) => !t || p.nome.toLowerCase().includes(t))
          .slice(0, MAX_LISTA);
        return {
          empresa: ctx.tenantNome,
          projetos: lista.map((p) => ({
            id: p.id,
            nome: p.nome,
            situacao: p.status,
            link: `/projetos/${p.id}`,
          })),
        };
      },
    }),

    proporTarefa: tool({
      description:
        "Prepara uma tarefa para o usuário CONFIRMAR num cartão na tela. Não grava nada: quem cria é o usuário, ao clicar em Criar. Use quando pedirem para criar uma tarefa num projeto.",
      inputSchema: z.object({
        projetoId: z.string().describe("Id do projeto, obtido em buscarProjetos"),
        nome: z.string().min(3).max(200).describe("Nome curto e objetivo da tarefa"),
        inicio: z.string().max(10).optional().describe("Data de início AAAA-MM-DD; vazio = hoje"),
        duracaoHoras: z
          .number()
          .positive()
          .max(2000)
          .optional()
          .describe("Esforço em horas; padrão 8"),
        marco: z.boolean().optional().describe("true se for um marco (entrega, aprovação)"),
      }),
      execute: async ({ projetoId, nome, inicio, duracaoHoras, marco }) => {
        const { listarProjetos } = await import("@/repositories/projetos.repo");
        const projeto = (await listarProjetos(ctx)).find((p) => p.id === projetoId);
        if (!projeto)
          return { ok: false, motivo: "Projeto não encontrado entre os que você pode ver." };
        const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
        return {
          ok: true,
          proposta: {
            tipo: "tarefa" as const,
            projetoId,
            projetoNome: projeto.nome,
            nome: nome.trim(),
            inicio: inicio && /^\d{4}-\d{2}-\d{2}$/.test(inicio) ? inicio : hoje,
            duracaoHoras: marco ? 0 : (duracaoHoras ?? 8),
            marco: marco === true,
          },
          aviso:
            "Mostre o resumo e peça para o usuário confirmar no cartão. Não diga que já criou.",
        };
      },
    }),

    proporRisco: tool({
      description:
        "Prepara um risco para o usuário CONFIRMAR num cartão na tela. Não grava nada. Use quando pedirem para registrar um risco num projeto.",
      inputSchema: z.object({
        projetoId: z.string().describe("Id do projeto, obtido em buscarProjetos"),
        descricao: z.string().min(5).max(500),
        probabilidade: z.enum(["alta", "media", "baixa"]),
        impacto: z.enum(["alto", "medio", "baixo"]),
        mitigacao: z.string().max(500).optional().describe("Resposta prevista ao risco"),
      }),
      execute: async ({ projetoId, descricao, probabilidade, impacto, mitigacao }) => {
        const { listarProjetos } = await import("@/repositories/projetos.repo");
        const projeto = (await listarProjetos(ctx)).find((p) => p.id === projetoId);
        if (!projeto)
          return { ok: false, motivo: "Projeto não encontrado entre os que você pode ver." };
        return {
          ok: true,
          proposta: {
            tipo: "risco" as const,
            projetoId,
            projetoNome: projeto.nome,
            descricao: descricao.trim(),
            probabilidade,
            impacto,
            mitigacao: mitigacao?.trim() || null,
          },
          aviso:
            "Mostre o resumo e peça para o usuário confirmar no cartão. Não diga que já registrou.",
        };
      },
    }),

    consultarGuia: tool({
      description:
        "Consulta o guia de uso do BeagleOne (como fazer algo no sistema, onde fica cada tela). Use para dúvidas de uso, como 'como reenvio um convite?' ou 'onde salvo a baseline?'.",
      inputSchema: z.object({
        assunto: z.string().min(3).max(120).describe("A dúvida de uso, em poucas palavras"),
      }),
      execute: async ({ assunto }) => {
        const { buscarNoGuia } = await import("@/models/guia-beagleone");
        const secoes = buscarNoGuia(assunto, 3).filter(
          (s) =>
            s.publico === "todos" || ctx.admin || (s.publico === "ti" && ctx.equipeId !== null),
        );
        return {
          secoes: secoes.map((s) => ({ titulo: s.titulo, texto: s.texto })),
          maisAjuda: "/ajuda",
        };
      },
    }),

    buscarArtigos: tool({
      description:
        "Procura artigos publicados na base de conhecimento da empresa. Use antes de propor um chamado, quando houver uma solução conhecida.",
      inputSchema: z.object({
        termos: z.string().min(2).max(100).describe("Palavras-chave do problema"),
      }),
      execute: async ({ termos }) => {
        // Só letras, números e pontuação simples: nada de símbolos de código.
        if (!/^[\p{L}\p{N}\s.,\-/]+$/u.test(termos)) return { encontrados: 0, artigos: [] };
        const { sugerirArtigos } = await import("@/services/sugestao-artigos.server");
        const artigos = await sugerirArtigos(termos);
        return {
          encontrados: artigos.length,
          artigos: artigos.map((a) => ({
            titulo: a.titulo,
            resumo: a.resumo,
            solucao: a.conteudo.slice(0, 1200),
            link: "/conhecimento",
          })),
        };
      },
    }),
  };
}
