import {
  consultar,
  consultarUm,
  executar,
  emTransacao,
} from "@/integrations/postgres/client.server";
import { ErroDominio } from "./tipos";
import { SQL_PODE_VER_NOME_PROJETO, bindsDeAcesso } from "./acesso-projeto.repo";
import { MODELO_PADRAO, type ModeloPriorizacao } from "@/services/priorizacao";
import type { ContextoUsuario } from "@/services/current-user.server";

/**
 * Backlog de demandas.
 *
 * Mora na mesma tabela `projetos`, com `status = 'backlog'`. Uma tabela
 * separada obrigaria a copiar a demanda inteira ao promovê-la, e o id
 * mudaria — quebrando qualquer referência que já existisse a ela. Aqui
 * promover é trocar o status: o histórico continua sendo do mesmo
 * registro.
 */

export interface ProjetoBacklog {
  id: string;
  nome: string;
  objetivo: string | null;
  areaDemandante: string | null;
  justificativa: string | null;
  /** Gerente indicado. No backlog costuma ser quem registrou. */
  gerenteId: string | null;
  gerenteNome: string | null;
  sponsorId: string | null;
  sponsorNome: string | null;
  usaDiasUteis: boolean;
  /**
   * Projeto sigiloso: só aparece nesta lista para quem tem acesso.
   *
   * Vem para a tela porque o cadeado marca a linha — quem tem acesso
   * precisa saber que aquele projeto não é público antes de comentá-lo
   * num corredor.
   */
  sigiloso: boolean;
  capex: number | null;
  moeda: string | null;
  valor: number | null;
  esforco: number | null;
  alcance: number | null;
  confianca: number | null;
  ordemBacklog: number | null;
  /**
   * Situação atual. A tela lista a carteira inteira, então aqui aparece
   * qualquer status — não só 'backlog'.
   */
  status: string;
  /**
   * Média do progresso das tarefas, 0–100.
   *
   * Vem junto porque a lista passou a mostrar também o que já saiu da
   * fila, e "em execução" sem o percentual não diz se o projeto andou
   * ou se só trocaram o seletor.
   */
  progresso: number;
  inicio: Date;
  fim: Date;
  criadoEm: Date;
  atualizadoEm: Date;
}

const SELECT_BACKLOG = `
  SELECT p.id, p.nome, p.objetivo, p.area_demandante, p.justificativa,
         p.gerente_id, ug.nome AS gerente_nome,
         p.sponsor_id, us.nome AS sponsor_nome,
         (p.usa_dias_uteis = true) AS usa_dias_uteis,
         (p.sigiloso = true) AS sigiloso,
         p.capex, p.moeda,
         p.valor, p.esforco, p.alcance, p.confianca, p.ordem_backlog,
         p.status, p.inicio, p.fim,
         COALESCE(ROUND(t.media), 0) AS progresso,
         p.criado_em, p.atualizado_em
    FROM projetos p
    LEFT JOIN usuarios ug ON ug.id = p.gerente_id
    LEFT JOIN usuarios us ON us.id = p.sponsor_id
    -- Ponderado pela duração e só das folhas, igual à lista de projetos
    -- e ao detalhe. Três consultas com três contas diferentes davam
    -- três percentuais para o mesmo projeto.
    LEFT JOIN (SELECT f.projeto_id,
                      SUM(f.progresso::numeric * (f.fim::date - f.inicio::date + 1))
                        / NULLIF(SUM(f.fim::date - f.inicio::date + 1), 0) AS media
                 FROM projeto_tarefas f
                WHERE f.ativo = true
                  AND NOT EXISTS (SELECT 1 FROM projeto_tarefas c
                                   WHERE c.pai_id = f.id AND c.ativo = true)
                GROUP BY f.projeto_id) t
           ON t.projeto_id = p.id`;

// ------------------------------------------------------- configuração

/**
 * Modelo de pontuação da instalação.
 *
 * Chave em `configuracoes` em vez de constante: a escolha entre simples
 * e RICE é de cada empresa, e trocar exigiria deploy se estivesse em
 * código. Valor desconhecido cai no padrão — configuração digitada
 * errado não pode derrubar a tela.
 */
export async function modeloPriorizacao(): Promise<ModeloPriorizacao> {
  const c = await consultarUm<{ valor: string }>(
    `SELECT valor FROM configuracoes WHERE chave = 'priorizacao_modelo'`,
  );
  return c?.valor === "rice" ? "rice" : MODELO_PADRAO;
}

export async function definirModeloPriorizacao(
  ctx: ContextoUsuario,
  modelo: ModeloPriorizacao,
): Promise<void> {
  if (!ctx.admin) throw new ErroDominio("Somente administradores podem alterar a priorização");

  await executar(
    `INSERT INTO configuracoes (chave, valor, descricao, atualizado_em)
     VALUES ('priorizacao_modelo', :valor,
             'Modelo de pontuacao do backlog: simples (valor/esforco) ou rice.',
             LOCALTIMESTAMP)
     ON CONFLICT (tenant_id, chave) DO UPDATE
        SET valor = EXCLUDED.valor, atualizado_em = LOCALTIMESTAMP`,
    { valor: modelo },
  );
}

// ------------------------------------------------------------ leitura

/**
 * Carteira inteira: o que está na fila e o que já saiu dela.
 *
 * Aqui a visibilidade é a de NOME, não a de conteúdo. É a diferença
 * que o sigilo introduziu: esta lista é o índice do portfólio da
 * empresa, e esconder dela os projetos alheios era o que fazia duas
 * áreas cadastrarem a mesma demanda sem saber uma da outra. Todo mundo
 * vê que o projeto existe; quem não tem acesso vê só nome, área e
 * gerente, e pede acesso ao resto.
 *
 * Projeto sigiloso continua fora: para quem não tem acesso, ele não
 * aparece nem como linha.
 *
 * O detalhe do projeto NÃO usa este predicado — lá vale o
 * `filtroVisibilidadeProjetos`, que é mais restrito. Confundir os dois
 * abriria o cronograma alheio junto com o nome.
 *
 * A ordem separa os dois mundos: quem está na fila vem primeiro, na
 * ordem que o gestor arrastou; depois o resto, pela atenção que cada
 * situação merece — em execução no topo, encerrados no fim. Misturar os
 * dois faria a numeração da fila saltar números.
 */
export async function listarBacklog(ctx: ContextoUsuario): Promise<ProjetoBacklog[]> {
  return consultar<ProjetoBacklog>(
    `${SELECT_BACKLOG}
      WHERE ${SQL_PODE_VER_NOME_PROJETO}
      ORDER BY CASE WHEN p.status = 'backlog' THEN 0 ELSE 1 END,
               p.ordem_backlog NULLS LAST,
               CASE p.status
                 WHEN 'execucao' THEN 1
                 WHEN 'planejamento' THEN 2
                 WHEN 'paralisado' THEN 3
                 WHEN 'concluido' THEN 4
                 WHEN 'cancelado' THEN 5
                 ELSE 6
               END,
               p.criado_em`,
    bindsDeAcesso(ctx),
  );
}

export async function buscarNoBacklog(
  ctx: ContextoUsuario,
  id: string,
): Promise<ProjetoBacklog | null> {
  return consultarUm<ProjetoBacklog>(
    `${SELECT_BACKLOG} WHERE p.id = :id AND ${SQL_PODE_VER_NOME_PROJETO}`,
    { ...bindsDeAcesso(ctx), id },
  );
}

// ------------------------------------------------------------ escrita

/** Quem mexe no item do backlog: quem registrou, ou quem responde pela carteira. */
async function exigirAcessoDemanda(ctx: ContextoUsuario, id: string): Promise<void> {
  if (ctx.admin || ctx.visaoDiretoriaProjetos || ctx.gestorPortfolio) return;

  const d = await consultarUm<{ gerenteId: string | null }>(
    `SELECT gerente_id FROM projetos WHERE id = :id`,
    { id },
  );
  if (!d) throw new ErroDominio(`Projeto ${id} não encontrado`);
  if (d.gerenteId !== ctx.id) {
    throw new ErroDominio(
      "Somente quem registrou o projeto ou a gestão do portfólio pode alterá-lo",
    );
  }
}

/**
 * Grava a ordem que o gestor arrastou.
 *
 * A ordem manual existe porque o score nunca decide sozinho: contrato
 * que vence, promessa feita à diretoria e dependência externa não cabem
 * em fórmula nenhuma. O número serve para abrir a conversa; a ordem
 * final é a decisão.
 *
 * Em transação e reescrevendo a lista inteira: gravar só o que mudou
 * exigiria saber a posição anterior de cada um, e um erro no meio
 * deixaria duas demandas na mesma posição.
 *
 * O `status = 'backlog'` no WHERE é a guarda que sobrou de a tela
 * passar a listar a carteira toda: se um id de projeto já priorizado
 * chegar aqui, ele simplesmente não recebe posição.
 */
export async function reordenarBacklog(ctx: ContextoUsuario, ids: string[]): Promise<void> {
  if (!ctx.admin && !ctx.visaoDiretoriaProjetos && !ctx.gestorPortfolio) {
    throw new ErroDominio("Somente a gestão do portfólio pode reordenar o backlog");
  }

  await emTransacao(async (tx) => {
    for (const [i, id] of ids.entries()) {
      await tx.executar(
        `UPDATE projetos SET ordem_backlog = :ordem, atualizado_em = LOCALTIMESTAMP
          WHERE id = :id AND status = 'backlog'`,
        { id, ordem: i + 1 },
      );
    }
  });
}

/**
 * Promove a demanda a projeto em planejamento.
 *
 * É o único portão de saída do backlog, e é deliberadamente um ato
 * explícito: enquanto está aqui, a demanda não cobra acompanhamento nem
 * ocupa capacidade. Sair disso é decisão, não consequência de editar um
 * campo.
 *
 * A pontuação fica gravada. Serve para responder depois "por que este
 * entrou antes daquele" — que é a pergunta que aparece quando o projeto
 * atrasa.
 */
export async function promoverDemanda(ctx: ContextoUsuario, id: string): Promise<void> {
  await exigirAcessoDemanda(ctx, id);

  const n = await executar(
    `UPDATE projetos
        SET status = 'planejamento',
            ordem_backlog = NULL,
            inicio = CURRENT_DATE,
            fim = CURRENT_DATE,
            atualizado_em = LOCALTIMESTAMP
      WHERE id = :id AND status = 'backlog'`,
    { id },
  );
  if (n === 0) throw new ErroDominio("Demanda não encontrada ou já promovida");
}

/**
 * Devolve um projeto ao backlog.
 *
 * Existe para a priorização revista: o projeto foi aprovado, não se
 * sustentou, e volta para a fila em vez de ficar parado na carteira
 * fingindo que ainda acontece.
 *
 * O CRONOGRAMA FICA. Antes esta função recusava projeto com tarefas, e
 * o argumento era que devolver trabalho registrado o esconderia numa
 * lista que ninguém acompanha. O argumento caiu quando os paralisados
 * ganharam tela própria: hoje a devolução é justamente a saída que
 * aquela tela oferece, e paralisado quase sempre tem cronograma — a
 * guarda recusava exatamente o caso para o qual a ação existe.
 *
 * As tarefas continuam gravadas e voltam intactas quando o projeto for
 * priorizado de novo. Apagá-las para "limpar" destruiria a estimativa e
 * o progresso que alguém registrou, e é o tipo de perda que só se
 * descobre meses depois.
 *
 * O que some é o acompanhamento: no backlog o projeto não cobra
 * atualização semanal nem ocupa capacidade, que é o ponto de devolvê-lo.
 */
export async function devolverAoBacklog(ctx: ContextoUsuario, id: string): Promise<void> {
  await exigirAcessoDemanda(ctx, id);

  const n = await executar(
    `UPDATE projetos
        SET status = 'backlog',
            ordem_backlog = (SELECT COALESCE(MAX(ordem_backlog), 0) + 1
                               FROM projetos WHERE status = 'backlog'),
            atualizado_em = LOCALTIMESTAMP
      WHERE id = :id AND status IN ('planejamento','execucao','paralisado')`,
    { id },
  );
  if (n === 0) {
    // Encerrado não volta: concluído e cancelado são decisões tomadas, e
    // devolvê-las à fila apagaria o registro de que aconteceram.
    throw new ErroDominio(
      "Projetos encerrados não voltam ao backlog. Para rever a decisão, cadastre um projeto novo.",
    );
  }
}

/** Descarta a demanda sem apagá-la: o que foi recusado também é resposta. */
export async function descartarDemanda(ctx: ContextoUsuario, id: string): Promise<void> {
  await exigirAcessoDemanda(ctx, id);

  const n = await executar(
    `UPDATE projetos
        SET status = 'cancelado', ordem_backlog = NULL, atualizado_em = LOCALTIMESTAMP
      WHERE id = :id AND status = 'backlog'`,
    { id },
  );
  if (n === 0) throw new ErroDominio("Demanda não encontrada");
}
