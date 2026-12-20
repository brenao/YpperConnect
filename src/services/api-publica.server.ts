/**
 * API pública do BeagleOne (v1). SOMENTE SERVIDOR.
 *
 * Autenticação: `Authorization: Bearer bo_...` (chave criada em
 * Administração › Integrações). No banco fica só o hash da chave.
 *
 * A API age com a identidade de quem criou a chave (um administrador da
 * empresa): todas as consultas passam pelo RLS como se fosse ele, presas
 * à empresa da chave. Cada chave só faz o que os escopos dela permitem.
 */

import type { EscopoApi } from "@/models/integracoes";

export interface ContextoApi {
  chaveId: string;
  tenantId: string;
  usuarioId: string;
  escopos: EscopoApi[];
  fuso: string;
}

export class ErroApi extends Error {
  constructor(
    public status: number,
    public codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export function json(dados: unknown, status = 200): Response {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Chamadas por minuto, por chave. */
export const LIMITE_POR_MINUTO = 120;

export function erroJson(e: unknown): Response {
  if (e instanceof ErroApi) {
    const r = json({ erro: { codigo: e.codigo, mensagem: e.message } }, e.status);
    if (e.status === 429) {
      r.headers.set("retry-after", String(60 - new Date().getSeconds()));
      r.headers.set("x-ratelimit-limit", String(LIMITE_POR_MINUTO));
    }
    return r;
  }
  const msg = e instanceof Error ? e.message : String(e);
  console.error("Erro na API pública:", msg);
  return json({ erro: { codigo: "erro_interno", mensagem: "Erro interno. Tente de novo." } }, 500);
}

/** Lê a chave, confere no banco e devolve o contexto (ou lança 401). */
export async function autenticar(request: Request): Promise<ContextoApi> {
  const cabecalho = request.headers.get("authorization") ?? "";
  const chave = cabecalho.replace(/^Bearer\s+/i, "").trim();
  if (!/^bo_[A-Za-z0-9_-]{20,64}$/.test(chave)) {
    throw new ErroApi(
      401,
      "nao_autenticado",
      "Envie a chave no cabeçalho Authorization: Bearer bo_...",
    );
  }
  const { hashChave } = await import("@/repositories/integracoes.repo");
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const { data, error } = await getSupabaseAdmin().rpc("identificar_chave_api", {
    p_hash: hashChave(chave),
  });
  if (error) throw new Error(error.message);
  const k = (data as Record<string, unknown>[] | null)?.[0];
  if (!k)
    throw new ErroApi(
      401,
      "chave_invalida",
      "Chave inválida, revogada ou sem administrador ativo.",
    );

  // API é do plano Pro: no Essencial a chave existe, mas não responde.
  const pro = await getSupabaseAdmin().rpc("empresa_pro", { p_tenant: k["tenant_id"] as string });
  if (pro.error) throw new Error(pro.error.message);
  if (pro.data !== true) {
    throw new ErroApi(
      403,
      "plano_sem_api",
      "A API faz parte do plano Pro. O administrador pode mudar de plano em Assinatura.",
    );
  }

  // Limite por chave: protege a empresa (e a plataforma) de integração em laço.
  const uso = await getSupabaseAdmin().rpc("contar_uso_api", { p_chave: k["chave_id"] as string });
  if (!uso.error && typeof uso.data === "number" && uso.data > LIMITE_POR_MINUTO) {
    throw new ErroApi(
      429,
      "limite_excedido",
      `Limite de ${LIMITE_POR_MINUTO} chamadas por minuto por chave. Tente de novo no próximo minuto.`,
    );
  }
  return {
    chaveId: k["chave_id"] as string,
    tenantId: k["tenant_id"] as string,
    usuarioId: k["usuario_id"] as string,
    escopos: k["escopos"] as EscopoApi[],
    fuso: (k["fuso"] as string | null) ?? "America/Sao_Paulo",
  };
}

export function exigirEscopo(ctx: ContextoApi, escopo: EscopoApi): void {
  if (!ctx.escopos.includes(escopo)) {
    throw new ErroApi(403, "sem_permissao", `Esta chave não tem a permissão "${escopo}".`);
  }
}

/** Roda `fn` com a identidade da chave (RLS do usuário, empresa da chave). */
export async function comoChave<T>(ctx: ContextoApi, fn: () => Promise<T>): Promise<T> {
  const { executarComo } = await import("@/integrations/postgres/client.server");
  return executarComo({ usuarioId: ctx.usuarioId, tenantId: ctx.tenantId, fuso: ctx.fuso }, fn);
}

// ------------------------------------------------------------ chamados

const paraSnake = (r: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(r).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), v]),
  );

const STATUS = ["novo", "triagem", "em_andamento", "aguardando", "resolvido", "fechado"];
const TIPOS = ["incidente", "requisicao", "problema", "melhoria"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listarChamadosApi(ctx: ContextoApi, url: URL) {
  exigirEscopo(ctx, "chamados:ler");
  const status = (url.searchParams.get("status") ?? "")
    .split(",")
    .filter((s) => STATUS.includes(s));
  const tipo = url.searchParams.get("tipo");
  if (tipo && !TIPOS.includes(tipo)) throw new ErroApi(400, "parametro_invalido", "tipo inválido.");
  const desde = url.searchParams.get("atualizadoDesde");
  if (desde && Number.isNaN(Date.parse(desde))) {
    throw new ErroApi(400, "parametro_invalido", "atualizadoDesde precisa ser data ISO 8601.");
  }
  const limite = Math.min(Math.max(Number(url.searchParams.get("limite") ?? 50) || 50, 1), 200);
  const pagina = Math.max(Number(url.searchParams.get("pagina") ?? 1) || 1, 1);

  const { consultar } = await import("@/integrations/postgres/client.server");
  const { chamadoParaApi } = await import("@/services/webhooks.server");
  const linhas = await comoChave(ctx, () =>
    consultar(
      `SELECT * FROM chamados_v
        WHERE tenant_id = CAST(:tenant AS uuid)
          AND (CAST(:status AS text[]) IS NULL OR status = ANY(CAST(:status AS text[])))
          AND (CAST(:tipo AS text) IS NULL OR tipo = CAST(:tipo AS text))
          AND (CAST(:desde AS timestamptz) IS NULL OR coalesce(atualizado_em, criado_em) >= CAST(:desde AS timestamptz))
        ORDER BY coalesce(atualizado_em, criado_em) DESC
        LIMIT :limite OFFSET :offset`,
      {
        tenant: ctx.tenantId,
        status: status.length ? status : null,
        tipo: tipo ?? null,
        desde: desde ?? null,
        limite: limite + 1,
        offset: (pagina - 1) * limite,
      },
    ),
  );
  return {
    dados: linhas.slice(0, limite).map((r) => chamadoParaApi(paraSnake(r))),
    pagina,
    limite,
    temMais: linhas.length > limite,
  };
}

export async function buscarChamadoApi(ctx: ContextoApi, idOuCodigo: string) {
  exigirEscopo(ctx, "chamados:ler");
  const { consultarUm, consultar } = await import("@/integrations/postgres/client.server");
  const { chamadoParaApi } = await import("@/services/webhooks.server");
  return comoChave(ctx, async () => {
    const r = await consultarUm(
      UUID.test(idOuCodigo)
        ? `SELECT * FROM chamados_v WHERE tenant_id = CAST(:tenant AS uuid) AND id = CAST(:v AS uuid)`
        : `SELECT * FROM chamados_v WHERE tenant_id = CAST(:tenant AS uuid) AND upper(codigo) = upper(:v)`,
      { tenant: ctx.tenantId, v: idOuCodigo },
    );
    if (!r) throw new ErroApi(404, "nao_encontrado", "Chamado não encontrado.");
    // Só o que o solicitante vê: notas internas ficam de fora.
    const comentarios = await consultar(
      `SELECT i.id, i.tipo, i.corpo, i.criado_em, u.nome AS autor
         FROM chamado_interacoes i LEFT JOIN usuarios u ON u.id = i.autor_id
        WHERE i.tenant_id = CAST(:tenant AS uuid) AND i.chamado_id = CAST(:id AS uuid)
          AND i.tipo <> 'nota_interna'
        ORDER BY i.criado_em`,
      { tenant: ctx.tenantId, id: r["id"] },
    );
    return {
      ...chamadoParaApi(paraSnake(r)),
      comentarios: comentarios.map((c) => ({
        id: c["id"],
        autor: c["autor"] ?? null,
        texto: c["corpo"],
        criadoEm: c["criadoEm"],
      })),
    };
  });
}

interface NovoChamadoApi {
  titulo?: unknown;
  descricao?: unknown;
  tipo?: unknown;
  impacto?: unknown;
  urgencia?: unknown;
  sistemaId?: unknown;
  solicitanteEmail?: unknown;
}

const NIVEIS = ["alto", "medio", "baixo"];
const URGENCIAS = ["alta", "media", "baixa"];

export async function criarChamadoApi(ctx: ContextoApi, corpo: NovoChamadoApi) {
  exigirEscopo(ctx, "chamados:escrever");
  const titulo = typeof corpo.titulo === "string" ? corpo.titulo.trim() : "";
  const descricao = typeof corpo.descricao === "string" ? corpo.descricao.trim() : "";
  if (titulo.length < 3 || titulo.length > 200) {
    throw new ErroApi(422, "dados_invalidos", "titulo é obrigatório (3 a 200 caracteres).");
  }
  if (descricao.length < 3 || descricao.length > 10000) {
    throw new ErroApi(422, "dados_invalidos", "descricao é obrigatória (3 a 10.000 caracteres).");
  }
  const tipo = corpo.tipo ?? "incidente";
  if (tipo !== "incidente" && tipo !== "requisicao") {
    throw new ErroApi(422, "dados_invalidos", 'tipo aceita "incidente" ou "requisicao".');
  }
  const impacto = corpo.impacto ?? "medio";
  const urgencia = corpo.urgencia ?? "media";
  if (typeof impacto !== "string" || !NIVEIS.includes(impacto)) {
    throw new ErroApi(422, "dados_invalidos", 'impacto aceita "alto", "medio" ou "baixo".');
  }
  if (typeof urgencia !== "string" || !URGENCIAS.includes(urgencia)) {
    throw new ErroApi(422, "dados_invalidos", 'urgencia aceita "alta", "media" ou "baixa".');
  }
  const sistemaId = corpo.sistemaId ?? null;
  if (sistemaId !== null && (typeof sistemaId !== "string" || !UUID.test(sistemaId))) {
    throw new ErroApi(422, "dados_invalidos", "sistemaId precisa ser o id (uuid) de um sistema.");
  }

  const { consultarUm } = await import("@/integrations/postgres/client.server");
  const { calcularPrazo } = await import("@/integrations/postgres/sla.server");
  const { resolvePriority, slaFor } = await import("@/models/itsm-types");
  const { PREFIXO_TIPO } = await import("@/models/chamado-codigo");

  const criado = await comoChave(ctx, async () => {
    // Solicitante: membro ativo com o e-mail informado; senão, quem criou a chave.
    let solicitanteId = ctx.usuarioId;
    if (typeof corpo.solicitanteEmail === "string" && corpo.solicitanteEmail.trim()) {
      const s = await consultarUm<{ usuarioId: string }>(
        `SELECT m.usuario_id FROM tenant_membros m JOIN usuarios u ON u.id = m.usuario_id
          WHERE m.tenant_id = CAST(:tenant AS uuid) AND m.ativo AND lower(u.email) = lower(:email)`,
        { tenant: ctx.tenantId, email: corpo.solicitanteEmail.trim() },
      );
      if (!s) {
        throw new ErroApi(
          422,
          "solicitante_desconhecido",
          "Nenhum usuário ativo da empresa com esse e-mail.",
        );
      }
      solicitanteId = s.usuarioId;
    }

    // Roteamento: o cadastro do sistema diz quem atende.
    let responsavelId: string | null = null;
    let equipeId: string | null = null;
    if (sistemaId) {
      const s = await consultarUm<{ atribuicaoId: string | null; equipeId: string | null }>(
        `SELECT atribuicao_id, equipe_id FROM sistemas
          WHERE tenant_id = CAST(:tenant AS uuid) AND id = CAST(:id AS uuid) AND ativo`,
        { tenant: ctx.tenantId, id: sistemaId },
      );
      if (!s) throw new ErroApi(422, "dados_invalidos", "Sistema não encontrado ou inativo.");
      responsavelId = s.atribuicaoId;
      equipeId = s.equipeId;
    }

    const t = tipo as "incidente" | "requisicao";
    const prioridade = resolvePriority(impacto as never, urgencia as never);
    const meta = slaFor(t, prioridade);
    const agora = new Date();
    const regime = { vinteQuatroSete: prioridade === "P1" };
    const [prazoResposta, prazoSla] = await Promise.all([
      calcularPrazo(agora, meta.resposta, regime),
      calcularPrazo(agora, meta.solucao, regime),
    ]);

    const r = await consultarUm<{ resultado: { id: string; numero: number; codigo: string } }>(
      `SELECT public.abrir_chamado(CAST(:p AS jsonb)) AS resultado`,
      {
        p: JSON.stringify({
          tenant_id: ctx.tenantId,
          prefixo: PREFIXO_TIPO[t],
          titulo,
          descricao,
          tipo: t,
          sistema_id: sistemaId,
          impacto,
          urgencia,
          prioridade,
          solicitante_id: solicitanteId,
          responsavel_id: responsavelId,
          equipe_id: equipeId,
          origem: "api",
          criado_em: agora.toISOString(),
          prazo_resposta: prazoResposta.toISOString(),
          prazo_sla: prazoSla.toISOString(),
          resumo_criacao: `${t} · ${prioridade} · via API`,
        }),
      },
    );
    if (!r) throw new Error("Falha ao abrir o chamado.");

    // Avisos (e-mail, Teams, webhooks) como em qualquer abertura.
    const { avisarChamado } = await import("@/services/chamados-avisos.server");
    await avisarChamado("aberto", r.resultado.id, ctx.usuarioId, {}, ctx.tenantId);
    return r.resultado;
  });
  return buscarChamadoApi(ctx, criado.id);
}

export async function comentarChamadoApi(
  ctx: ContextoApi,
  idOuCodigo: string,
  corpo: { texto?: unknown },
) {
  exigirEscopo(ctx, "chamados:escrever");
  const texto = typeof corpo.texto === "string" ? corpo.texto.trim() : "";
  if (texto.length < 1 || texto.length > 10000) {
    throw new ErroApi(422, "dados_invalidos", "texto é obrigatório (até 10.000 caracteres).");
  }
  const chamado = (await buscarChamadoApi(ctx, idOuCodigo)) as { id?: unknown };
  const chamadoId = String(chamado.id);
  const { consultarUm } = await import("@/integrations/postgres/client.server");
  await comoChave(ctx, async () => {
    await consultarUm(
      `SELECT public.registrar_interacao(CAST(:id AS uuid), 'comentario', :corpo) AS ok`,
      { id: chamadoId, corpo: `(via API) ${texto}` },
    );
    const { avisarChamado } = await import("@/services/chamados-avisos.server");
    await avisarChamado("atividade", chamadoId, ctx.usuarioId, { texto }, ctx.tenantId);
  });
  return buscarChamadoApi(ctx, chamadoId);
}

// ------------------------------------------------------------ ativos

export async function listarAtivosApi(ctx: ContextoApi, url: URL) {
  exigirEscopo(ctx, "ativos:ler");
  const tipo = url.searchParams.get("tipo");
  const status = url.searchParams.get("status");
  const { consultar } = await import("@/integrations/postgres/client.server");
  const linhas = await comoChave(ctx, () =>
    consultar(
      `SELECT a.id, a.codigo, a.nome, a.tipo, a.categoria, a.status, a.fabricante, a.modelo,
              a.numero_serie, a.patrimonio, a.garantia_ate, a.vencimento, a.quantidade_licencas,
              u.nome AS responsavel, s.nome AS sistema, l.nome AS localidade, d.nome AS departamento,
              a.criado_em, a.atualizado_em
         FROM ativos a
         LEFT JOIN usuarios u ON u.id = a.responsavel_id
         LEFT JOIN sistemas s ON s.id = a.sistema_id
         LEFT JOIN localidades l ON l.id = a.localidade_id
         LEFT JOIN departamentos d ON d.id = a.departamento_id
        WHERE a.tenant_id = CAST(:tenant AS uuid)
          AND (CAST(:tipo AS text) IS NULL OR a.tipo = CAST(:tipo AS text))
          AND (CAST(:status AS text) IS NULL OR a.status = CAST(:status AS text))
        ORDER BY a.numero
        LIMIT 2000`,
      { tenant: ctx.tenantId, tipo: tipo ?? null, status: status ?? null },
    ),
  );
  return { dados: linhas };
}

// ------------------------------------------------------------ projetos

export async function listarProjetosApi(ctx: ContextoApi, url: URL) {
  exigirEscopo(ctx, "projetos:ler");
  const status = url.searchParams.get("status");
  const { consultar } = await import("@/integrations/postgres/client.server");
  const linhas = await comoChave(ctx, () =>
    consultar(
      `SELECT p.id, p.nome, p.objetivo, p.status, p.inicio, p.fim, p.area_demandante,
              g.nome AS gerente, sp.nome AS sponsor,
              (SELECT count(*) FROM projeto_tarefas t
                WHERE t.projeto_id = p.id AND t.ativo AND NOT EXISTS
                  (SELECT 1 FROM projeto_tarefas f WHERE f.pai_id = t.id AND f.ativo))::int AS tarefas,
              (SELECT count(*) FROM projeto_tarefas t
                WHERE t.projeto_id = p.id AND t.ativo AND t.progresso >= 100 AND NOT EXISTS
                  (SELECT 1 FROM projeto_tarefas f WHERE f.pai_id = t.id AND f.ativo))::int AS tarefas_concluidas,
              p.criado_em, p.atualizado_em
         FROM projetos p
         LEFT JOIN usuarios g ON g.id = p.gerente_id
         LEFT JOIN usuarios sp ON sp.id = p.sponsor_id
        WHERE p.tenant_id = CAST(:tenant AS uuid) AND p.excluido_em IS NULL
          AND (CAST(:status AS text) IS NULL OR p.status = CAST(:status AS text))
        ORDER BY p.inicio DESC
        LIMIT 1000`,
      { tenant: ctx.tenantId, status: status ?? null },
    ),
  );
  return { dados: linhas };
}

export async function tarefasProjetoApi(ctx: ContextoApi, projetoId: string) {
  exigirEscopo(ctx, "projetos:ler");
  if (!UUID.test(projetoId)) throw new ErroApi(400, "id_invalido", "Informe o id do projeto.");
  const { consultar, consultarUm } = await import("@/integrations/postgres/client.server");
  return comoChave(ctx, async () => {
    const p = await consultarUm(
      `SELECT id FROM projetos WHERE tenant_id = CAST(:tenant AS uuid) AND id = CAST(:id AS uuid)
          AND excluido_em IS NULL`,
      { tenant: ctx.tenantId, id: projetoId },
    );
    if (!p) throw new ErroApi(404, "nao_encontrado", "Projeto não encontrado.");
    const tarefas = await consultar(
      `SELECT t.id, t.pai_id, t.nome, t.inicio, t.fim, t.progresso, t.marco, t.duracao,
              t.duracao_unidade, t.quadro, t.ordem, t.concluido_em,
              coalesce((SELECT array_agg(r.nome ORDER BY r.nome) FROM tarefa_responsaveis tr
                         JOIN recursos r ON r.id = tr.recurso_id
                        WHERE tr.tarefa_id = t.id), '{}') AS responsaveis
         FROM projeto_tarefas t
        WHERE t.tenant_id = CAST(:tenant AS uuid) AND t.projeto_id = CAST(:id AS uuid) AND t.ativo
        ORDER BY t.ordem`,
      { tenant: ctx.tenantId, id: projetoId },
    );
    return { dados: tarefas };
  });
}

// ------------------------------------------------------------ mudanças

export async function listarMudancasApi(ctx: ContextoApi, url: URL) {
  exigirEscopo(ctx, "mudancas:ler");
  const status = url.searchParams.get("status");
  const { consultar } = await import("@/integrations/postgres/client.server");
  const linhas = await comoChave(ctx, () =>
    consultar(
      `SELECT m.id, m.codigo, m.titulo, m.tipo, m.risco, m.impacto, m.status, m.resultado,
              m.inicio_previsto, m.fim_previsto, m.inicio_real, m.fim_real,
              s.nome AS solicitante, r.nome AS responsavel, m.criado_em, m.atualizado_em
         FROM mudancas m
         LEFT JOIN usuarios s ON s.id = m.solicitante_id
         LEFT JOIN usuarios r ON r.id = m.responsavel_id
        WHERE m.tenant_id = CAST(:tenant AS uuid) AND m.excluido_em IS NULL
          AND (CAST(:status AS text) IS NULL OR m.status = CAST(:status AS text))
        ORDER BY m.criado_em DESC
        LIMIT 1000`,
      { tenant: ctx.tenantId, status: status ?? null },
    ),
  );
  return { dados: linhas };
}

export const DOCUMENTACAO = {
  versao: "v1",
  autenticacao: "Authorization: Bearer bo_... (Administração › Integrações)",
  limite: `${LIMITE_POR_MINUTO} chamadas por minuto por chave (acima disso, HTTP 429 com Retry-After)`,
  endpoints: [
    {
      metodo: "GET",
      caminho: "/api/v1/chamados",
      escopo: "chamados:ler",
      parametros:
        "status (lista separada por vírgula), tipo, atualizadoDesde (ISO 8601), limite (até 200), pagina",
    },
    { metodo: "GET", caminho: "/api/v1/chamados/{id ou código}", escopo: "chamados:ler" },
    {
      metodo: "POST",
      caminho: "/api/v1/chamados",
      escopo: "chamados:escrever",
      corpo:
        "titulo, descricao, tipo (incidente|requisicao), impacto, urgencia, sistemaId, solicitanteEmail",
    },
    {
      metodo: "POST",
      caminho: "/api/v1/chamados/{id ou código}/comentarios",
      escopo: "chamados:escrever",
      corpo: "texto",
    },
    { metodo: "GET", caminho: "/api/v1/ativos", escopo: "ativos:ler", parametros: "tipo, status" },
    { metodo: "GET", caminho: "/api/v1/projetos", escopo: "projetos:ler", parametros: "status" },
    { metodo: "GET", caminho: "/api/v1/projetos/{id}/tarefas", escopo: "projetos:ler" },
    { metodo: "GET", caminho: "/api/v1/mudancas", escopo: "mudancas:ler", parametros: "status" },
  ],
  webhooks:
    "chamado.criado, chamado.atualizado, chamado.resolvido, chamado.fechado, mudanca.aprovada, mudanca.rejeitada",
};
