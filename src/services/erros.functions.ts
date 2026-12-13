import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Registro das falhas de tela.
 *
 * A página de erro mostra um código (BO-XXXX-XXXX) para a pessoa colar no
 * chamado; aqui o código vai para o log do servidor (Vercel › Logs) junto
 * com a mensagem, a pilha e o endereço. Para achar a falha, busque o
 * código nos logs. Aberta sem login de propósito: a tela pode quebrar
 * antes de a sessão carregar. Os tamanhos são limitados.
 */
const entrada = z.object({
  codigo: z.string().regex(/^BO-[0-9A-F]{4}-[0-9A-F]{4}$/),
  mensagem: z.string().max(500),
  pilha: z.string().max(4000).optional(),
  endereco: z.string().max(500),
});

export const registrarErroTelaFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => entrada.parse(d))
  .handler(async ({ data }) => {
    console.error(
      `[erro-tela] ${data.codigo}`,
      JSON.stringify({
        codigo: data.codigo,
        mensagem: data.mensagem,
        endereco: data.endereco,
        pilha: data.pilha,
        em: new Date().toISOString(),
      }),
    );
    return { ok: true };
  });
