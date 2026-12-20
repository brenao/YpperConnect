import { createFileRoute } from "@tanstack/react-router";

/**
 * API pública v1. Um arquivo só faz o roteamento dos caminhos abaixo de
 * /api/v1 — as regras ficam em services/api-publica.server.ts.
 */

async function tratar(request: Request): Promise<Response> {
  const api = await import("@/services/api-publica.server");
  try {
    const url = new URL(request.url);
    const partes = url.pathname
      .replace(/^\/api\/v1\/?/, "")
      .split("/")
      .filter(Boolean);
    const metodo = request.method.toUpperCase();

    if (partes.length === 0 && metodo === "GET") return api.json(api.DOCUMENTACAO);

    const ctx = await api.autenticar(request);
    const corpo = async () => {
      try {
        return (await request.json()) as Record<string, unknown>;
      } catch {
        throw new api.ErroApi(400, "json_invalido", "O corpo precisa ser JSON.");
      }
    };

    const [recurso, id, sub] = partes;
    if (recurso === "chamados") {
      if (!id && metodo === "GET") return api.json(await api.listarChamadosApi(ctx, url));
      if (!id && metodo === "POST")
        return api.json(await api.criarChamadoApi(ctx, await corpo()), 201);
      if (id && !sub && metodo === "GET") return api.json(await api.buscarChamadoApi(ctx, id));
      if (id && sub === "comentarios" && metodo === "POST") {
        return api.json(await api.comentarChamadoApi(ctx, id, await corpo()), 201);
      }
    }
    if (recurso === "ativos" && !id && metodo === "GET") {
      return api.json(await api.listarAtivosApi(ctx, url));
    }
    if (recurso === "projetos" && metodo === "GET") {
      if (!id) return api.json(await api.listarProjetosApi(ctx, url));
      if (sub === "tarefas") return api.json(await api.tarefasProjetoApi(ctx, id));
    }
    if (recurso === "mudancas" && !id && metodo === "GET") {
      return api.json(await api.listarMudancasApi(ctx, url));
    }
    throw new api.ErroApi(404, "rota_inexistente", "Caminho não existe. Veja GET /api/v1.");
  } catch (e) {
    return api.erroJson(e);
  }
}

export const Route = createFileRoute("/api/v1/$")({
  server: {
    handlers: {
      GET: ({ request }) => tratar(request),
      POST: ({ request }) => tratar(request),
    },
  },
});
