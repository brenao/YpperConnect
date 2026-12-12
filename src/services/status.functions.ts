import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  COMPONENTES_STATUS,
  SEVERIDADES,
  pior,
  type ComponenteStatus,
  type IncidenteStatus,
  type SituacaoComponente,
  type StatusPublico,
} from "@/models/status";

/**
 * Status da plataforma.
 *
 * A página pública não tem login: as verificações rodam aqui no servidor,
 * com a chave de serviço, e só devolvem a situação de cada componente —
 * nenhum dado de empresa. Incidente publicado pelo operador prevalece
 * sobre a verificação automática.
 */

function paraIncidente(r: Record<string, unknown>): IncidenteStatus {
  return {
    id: r["id"] as string,
    titulo: r["titulo"] as string,
    descricao: (r["descricao"] as string | null) ?? null,
    severidade: r["severidade"] as IncidenteStatus["severidade"],
    componentes: (r["componentes"] as ComponenteStatus[]) ?? [],
    inicio: r["inicio"] as string,
    fim: (r["fim"] as string | null) ?? null,
  };
}

async function comPrazo<T>(p: PromiseLike<T>, ms: number): Promise<T | "lento"> {
  return Promise.race([
    Promise.resolve(p),
    new Promise<"lento">((r) => setTimeout(() => r("lento"), ms)),
  ]);
}

export const statusPublicoFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<StatusPublico> => {
    const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
    const admin = getSupabaseAdmin();
    const situacao: Record<ComponenteStatus, SituacaoComponente> = {
      aplicacao: "operacional",
      banco: "operacional",
      login: "operacional",
      email: "operacional",
      api: "operacional",
    };

    // Banco: uma leitura simples, com prazo.
    const inicio = Date.now();
    try {
      const r = await comPrazo(
        admin.from("tenants").select("id", { head: true, count: "exact" }),
        5000,
      );
      if (r === "lento") situacao.banco = "degradado";
      else if (r.error) situacao.banco = "indisponivel";
      else if (Date.now() - inicio > 2000) situacao.banco = "degradado";
    } catch {
      situacao.banco = "indisponivel";
    }

    // Login: o serviço de autenticação responde?
    try {
      const url = process.env["SUPABASE_URL"];
      const chave = process.env["SUPABASE_ANON_KEY"];
      if (url && chave) {
        const r = await fetch(`${url}/auth/v1/health`, {
          headers: { apikey: chave },
          signal: AbortSignal.timeout(5000),
        });
        if (!r.ok) situacao.login = "indisponivel";
      }
    } catch {
      situacao.login = "indisponivel";
    }

    // E-mail: mais da metade dos envios das últimas 6 horas com erro.
    try {
      const desde = new Date(Date.now() - 6 * 3600_000).toISOString();
      const [total, erros] = await Promise.all([
        admin
          .from("notificacoes")
          .select("id", { head: true, count: "exact" })
          .gte("criado_em", desde),
        admin
          .from("notificacoes")
          .select("id", { head: true, count: "exact" })
          .gte("criado_em", desde)
          .eq("status", "erro"),
      ]);
      const t = total.count ?? 0;
      const e = erros.count ?? 0;
      if (t >= 4 && e / t > 0.5) situacao.email = "degradado";
    } catch {
      /* sem dado não é falha do e-mail */
    }

    // A API depende da aplicação e do banco.
    situacao.api = pior(situacao.aplicacao, situacao.banco);

    // Incidentes dos últimos 90 dias; os abertos pesam na situação.
    let incidentes: IncidenteStatus[] = [];
    try {
      const { data } = await admin
        .from("status_incidentes")
        .select("id, titulo, descricao, severidade, componentes, inicio, fim")
        .gte("inicio", new Date(Date.now() - 90 * 86400_000).toISOString())
        .order("inicio", { ascending: false })
        .limit(50);
      incidentes = (data ?? []).map(paraIncidente);
    } catch {
      /* segue sem histórico */
    }
    const agora = Date.now();
    for (const i of incidentes) {
      const aberto = Date.parse(i.inicio) <= agora && (!i.fim || Date.parse(i.fim) > agora);
      if (!aberto) continue;
      for (const c of i.componentes.length ? i.componentes : COMPONENTES_STATUS) {
        situacao[c] = pior(situacao[c], i.severidade);
      }
    }

    const componentes = COMPONENTES_STATUS.map((id) => ({ id, situacao: situacao[id] }));
    return {
      geral: componentes.reduce<SituacaoComponente>((g, c) => pior(g, c.situacao), "operacional"),
      componentes,
      incidentes,
      verificadoEm: new Date().toISOString(),
    };
  },
);

// ------------------------------------------------------------ operador

async function sb() {
  const { getSupabaseServerClient } = await import("@/integrations/supabase/server");
  return getSupabaseServerClient();
}

export const listarIncidentesFn = createServerFn({ method: "GET" }).handler(async () => {
  const { data, error } = await (
    await sb()
  )
    .from("status_incidentes")
    .select("id, titulo, descricao, severidade, componentes, inicio, fim")
    .order("inicio", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map(paraIncidente);
});

export const salvarIncidenteFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable(),
        titulo: z.string().trim().min(3).max(200),
        descricao: z.string().max(5000).nullable(),
        severidade: z.enum(SEVERIDADES),
        componentes: z.array(z.enum(COMPONENTES_STATUS)),
        resolver: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const cliente = await sb();
    const linha = {
      titulo: data.titulo,
      descricao: data.descricao?.trim() || null,
      severidade: data.severidade,
      componentes: data.componentes,
      ...(data.resolver ? { fim: new Date().toISOString() } : {}),
    };
    const { error } = data.id
      ? await cliente.from("status_incidentes").update(linha).eq("id", data.id)
      : await cliente.from("status_incidentes").insert(linha);
    if (error) {
      throw new Error(
        error.code === "42501" ? "Só o operador da plataforma publica incidentes." : error.message,
      );
    }
    return { ok: true };
  });
