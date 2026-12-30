import { useSyncExternalStore } from "react";
import { Chat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { usuarioAtualFn } from "@/services/cadastros.functions";
import { sessaoFn } from "@/services/sessao.functions";

/**
 * Preferência "mostrar o beagle": por navegador, como o tema.
 * Começa ligado; quem não quiser o atalho desliga no menu Ajuda.
 */
const CHAVE = "bo.beagle.visivel";
const EVENTO = "bo:beagle-visibilidade";

function ler(): boolean {
  try {
    return localStorage.getItem(CHAVE) !== "nao";
  } catch {
    return true;
  }
}

export function definirBeagleVisivel(visivel: boolean) {
  try {
    localStorage.setItem(CHAVE, visivel ? "sim" : "nao");
  } catch {
    // Sem armazenamento (modo privado restrito): vale só nesta página.
  }
  window.dispatchEvent(new Event(EVENTO));
}

function assinar(aviso: () => void) {
  window.addEventListener(EVENTO, aviso);
  window.addEventListener("storage", aviso);
  return () => {
    window.removeEventListener(EVENTO, aviso);
    window.removeEventListener("storage", aviso);
  };
}

/** No servidor não há preferência: o beagle só aparece no navegador. */
export function useBeagleVisivel(): boolean {
  return useSyncExternalStore(assinar, ler, () => false);
}

/**
 * Conversa com o Assistente, compartilhada entre o beagle e a tela
 * /assistente: quem começa no atalho e abre em tela cheia continua de
 * onde parou, e trocar de tela não apaga nada.
 *
 * Uma conversa por pessoa e empresa: sair ou trocar de empresa começa
 * outra, sem herdar mensagens de quem estava antes no navegador.
 */
const conversas = new Map<string, Chat<UIMessage>>();

export function conversaAssistente(chave: string): Chat<UIMessage> {
  let chat = conversas.get(chave);
  if (!chat) {
    chat = new Chat<UIMessage>({
      transport: new DefaultChatTransport({ api: "/api/chat" }),
      onError: (error) =>
        toast.error("Não foi possível falar com o assistente", { description: error.message }),
    });
    conversas.set(chave, chat);
  }
  return chat;
}

/** Chave da conversa: uma por pessoa e empresa (ver conversaAssistente). */
export function useChaveConversa(): string | null {
  const usuario = useQuery({ queryKey: ["usuario-atual"], queryFn: () => usuarioAtualFn() });
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  if (!usuario.data || !sessao.data) return null;
  return `${usuario.data.id}:${sessao.data.tenant?.slug ?? ""}`;
}
