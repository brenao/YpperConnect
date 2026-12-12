/**
 * Avisos de vencimento de ativos (garantia, licença, contrato).
 * SOMENTE SERVIDOR — roda na rotina diária (/api/rotinas).
 *
 * Quem decide o que avisar é o banco (`ativos_a_vencer`): prazos em 30,
 * 7 e 0 dias, destinatário (responsável ou administradores) e o filtro
 * de quem já foi avisado hoje. Aqui só se monta o texto e se põe na
 * fila de e-mail, que a mesma rotina processa em seguida.
 */

const RODAPE = "\n\n—\nBeagleOne · mensagem automática, não responda este e-mail.";

interface Aviso {
  tenant_id: string;
  ativo_id: string;
  codigo: string;
  nome: string;
  campo: "garantia" | "vencimento";
  data: string;
  dias: number;
  destinatario_id: string;
  destinatario_email: string;
  destinatario_nome: string;
  empresa: string;
}

function urlApp(): string {
  return (process.env["APP_URL"] ?? "https://app.beagleone.com.br").replace(/\/$/, "");
}

function dataBr(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

function textos(a: Aviso): { assunto: string; corpo: string } {
  const oque = a.campo === "garantia" ? "A garantia" : "A licença/contrato";
  const quando =
    a.dias === 0 ? "vence hoje" : a.dias === 1 ? "vence amanhã" : `vence em ${a.dias} dias`;
  return {
    assunto: `[Ativo] ${a.codigo} — ${a.campo === "garantia" ? "garantia" : "vencimento"} ${quando}`,
    corpo:
      `Olá, ${a.destinatario_nome}.\n\n` +
      `${oque} do ativo ${a.codigo} · ${a.nome} ${quando} (${dataBr(a.data)}), na empresa ${a.empresa}.\n\n` +
      (a.campo === "garantia"
        ? "Se o equipamento tiver algum defeito, acione o fornecedor antes dessa data."
        : "Renove ou cancele a tempo para não ficar sem o serviço nem pagar o que não usa.") +
      `\n\n${urlApp()}/ativos?id=${a.ativo_id}` +
      RODAPE,
  };
}

export async function gerarAvisosAtivos(): Promise<{ enfileirados: number; erro?: string }> {
  const { getSupabaseAdmin } = await import("@/integrations/supabase/admin.server");
  const admin = getSupabaseAdmin();

  const { data, error } = await admin.rpc("ativos_a_vencer");
  if (error) return { enfileirados: 0, erro: error.message };
  const avisos = (data ?? []) as Aviso[];
  if (!avisos.length) return { enfileirados: 0 };

  const linhas = avisos.map((a) => {
    const t = textos(a);
    return {
      tenant_id: a.tenant_id,
      tipo: "ativo_vencimento",
      destinatario_id: a.destinatario_id,
      destinatario_email: a.destinatario_email,
      assunto: t.assunto.slice(0, 300),
      corpo: t.corpo,
      referencia_tipo: "ativo",
      referencia_id: a.ativo_id,
    };
  });
  const ins = await admin.from("notificacoes").insert(linhas);
  if (ins.error) return { enfileirados: 0, erro: ins.error.message };
  return { enfileirados: linhas.length };
}
