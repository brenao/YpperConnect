import { sessaoFn } from "@/services/sessao.functions";

/**
 * Sessão guardada no navegador por alguns segundos, para a troca de tela
 * não esperar uma ida ao servidor a cada clique. Só guarda sessão válida
 * ("ok"); login, duas etapas e saída sempre perguntam ao servidor.
 *
 * Isto só decide o que MOSTRAR: os dados continuam protegidos pelo banco
 * (RLS) em cada consulta. Quem sai, troca de empresa ou de plano chama
 * limparSessaoCache().
 */
const VALIDADE_MS = 30_000;
let guardada: { valor: Awaited<ReturnType<typeof sessaoFn>>; em: number } | null = null;

export async function sessaoComCache(): Promise<Awaited<ReturnType<typeof sessaoFn>>> {
  if (typeof window === "undefined") return sessaoFn();
  if (guardada && Date.now() - guardada.em < VALIDADE_MS) return guardada.valor;
  const valor = await sessaoFn();
  guardada = valor.estado === "ok" ? { valor, em: Date.now() } : null;
  return valor;
}

export function limparSessaoCache(): void {
  guardada = null;
}
