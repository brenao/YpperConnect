import { useChat } from "@ai-sdk/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Send, Sparkles, TicketPlus } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { AiTicketDraft } from "@/views/ai-ticket-draft";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { TextoAssistente } from "@/views/texto-assistente";
import { CartaoProposta } from "@/views/proposta-assistente";
import { propostasDe } from "@/models/proposta-assistente";
import { listarServicosFn } from "@/services/cadastros.functions";
import { draftTicketFromConversation, type TicketDraft } from "@/services/ai-triage.functions";
import { conversaAssistente } from "@/lib/beagle-assistente";

/**
 * Marcador emitido pela IA quando já tem informação suficiente.
 * Precisa ser idêntico ao definido em src/routes/api/chat.ts.
 */
const MARCADOR_PRONTO = "[[ABRIR_CHAMADO]]";

const SUGESTOES = [
  "O ERP está fora do ar para toda a equipe fiscal",
  "Preciso de acesso ao Power BI para um novo analista",
  "A VPN cai várias vezes por dia nesta semana",
  "Quero sugerir uma melhoria no relatório de chamados",
];
const SUGESTOES_COMPACTAS = [
  "Como abro um chamado?",
  "Como cancelo minha assinatura?",
  "A VPN cai várias vezes por dia",
];

/** Remove o marcador antes de exibir: ele é protocolo, não conteúdo. */
function limparMarcador(texto: string): string {
  return texto.split(MARCADOR_PRONTO).join("").trimEnd();
}

/**
 * A conversa com o Assistente: mensagens, proposta de chamado e campo de
 * texto. Usada na tela /assistente e no balão do beagle (`compacto`).
 */
export function ConversaAssistente({
  chave,
  compacto = false,
}: {
  chave: string;
  compacto?: boolean;
}) {
  const [input, setInput] = useState("");
  const [draft, setDraft] = useState<TicketDraft | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [criado, setCriado] = useState<string | null>(null);
  const [descartado, setDescartado] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // O catálogo alimenta o prompt: a IA só pode sugerir serviço que existe.
  const servicos = useQuery({ queryKey: ["servicos"], queryFn: () => listarServicosFn() });
  const gerarRascunho = useServerFn(draftTicketFromConversation);

  const { messages, sendMessage, status } = useChat({ chat: conversaAssistente(chave) });

  const loading = status === "submitted" || status === "streaming";

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, status, draft]);

  useEffect(() => {
    if (!loading) inputRef.current?.focus();
  }, [loading]);

  function textoDe(m: (typeof messages)[number]): string {
    return m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
  }

  const conversa = messages
    .map((m) => `${m.role === "user" ? "Usuário" : "Assistente"}: ${limparMarcador(textoDe(m))}`)
    .join("\n\n")
    .slice(-8000);

  const estruturarChamado = useCallback(
    async (automatico = false) => {
      if (conversa.trim().length < 10 || drafting) return;
      setDrafting(true);
      setCriado(null);
      try {
        const result = await gerarRascunho({
          data: {
            conversa,
            servicos: (servicos.data ?? []).map((s) => s.nome).slice(0, 60),
          },
        });
        setDraft(result);
      } catch (error) {
        // Falha silenciosa no modo automático: o usuário ainda tem o
        // botão manual, e um toast de erro que ele não pediu incomoda.
        if (!automatico) {
          toast.error("Não foi possível estruturar o chamado", {
            description: error instanceof Error ? error.message : undefined,
          });
        }
      } finally {
        setDrafting(false);
      }
    },
    [conversa, drafting, gerarRascunho, servicos.data],
  );

  /**
   * Proatividade: quando a IA termina de responder emitindo o marcador,
   * o rascunho é montado sozinho. O usuário confirma ou descarta.
   * `descartado` impede que a proposta reapareça depois de recusada,
   * já que o marcador continua no histórico da conversa.
   */
  useEffect(() => {
    if (loading || draft || drafting || criado || descartado) return;

    const ultima = [...messages].reverse().find((m) => m.role === "assistant");
    if (!ultima) return;
    if (!textoDe(ultima).includes(MARCADOR_PRONTO)) return;

    void estruturarChamado(true);
    // textoDe é estável o suficiente para o escopo deste efeito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, loading, draft, drafting, criado, descartado, estruturarChamado]);

  function submit(text: string) {
    const value = text.trim();
    if (!value || loading) return;
    void sendMessage({ text: value.slice(0, 2000) });
    setInput("");
    setCriado(null);
    // Nova mensagem reabre a possibilidade de proposta automática.
    setDescartado(false);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={cn("flex-1 space-y-4 overflow-y-auto", compacto ? "p-4" : "p-5")}>
        {messages.length === 0 ? (
          <div className={cn("mx-auto max-w-md text-center", compacto ? "py-4" : "py-10")}>
            {compacto ? null : (
              <span className="mx-auto grid size-12 place-items-center rounded-xl bg-hero ring-1 ring-primary/40">
                <Sparkles className="size-5 text-primary" />
              </span>
            )}
            <h2 className={cn("text-base font-semibold", compacto ? "" : "mt-4")}>
              {compacto ? "Oi! Como posso ajudar?" : "Descreva o que está acontecendo"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {compacto
                ? "Tire dúvidas sobre o sistema ou descreva um problema para abrir um chamado."
                : "A IA classifica o registro, aplica a matriz de prioridade e propõe a abertura assim que entender o caso. Registros do tipo Problema seguem exclusivos da equipe de TI."}
            </p>
            <div className="mt-5 grid gap-2 text-left">
              {(compacto ? SUGESTOES_COMPACTAS : SUGESTOES).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => submit(s)}
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {messages.map((m) => {
          const texto = limparMarcador(textoDe(m)).trim();
          const propostas = m.role === "assistant" ? propostasDe(m.parts) : [];
          if (!texto && propostas.length === 0) return null;
          return (
            <div key={m.id} className="space-y-2">
              {texto ? (
                <div className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                  <div
                    className={cn(
                      "max-w-[85%] rounded-xl px-4 py-3 text-sm",
                      m.role === "user"
                        ? "bg-primary/15 text-foreground"
                        : "border border-border bg-surface text-muted-foreground",
                    )}
                  >
                    {m.role === "user" ? (
                      <span className="whitespace-pre-line">{texto}</span>
                    ) : (
                      <TextoAssistente texto={texto} />
                    )}
                  </div>
                </div>
              ) : null}
              {propostas.map((p) => (
                <div key={p.id} className="flex justify-start">
                  <CartaoProposta proposta={p.proposta} />
                </div>
              ))}
            </div>
          );
        })}

        {status === "submitted" ||
        (status === "streaming" &&
          messages.at(-1)?.role === "assistant" &&
          !limparMarcador(textoDe(messages.at(-1)!)).trim()) ? (
          <div className="flex justify-start">
            <div className="rounded-xl border border-border bg-surface px-4 py-3">
              <span className="flex gap-1">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="size-1.5 animate-pulse rounded-full bg-primary"
                    style={{ animationDelay: `${i * 150}ms` }}
                  />
                ))}
              </span>
            </div>
          </div>
        ) : null}

        {drafting && !draft ? (
          <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-surface px-4 py-3 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-primary" />
            Montando a proposta de chamado...
          </div>
        ) : null}

        {draft ? (
          <AiTicketDraft
            draft={draft}
            onDismiss={() => {
              setDraft(null);
              setDescartado(true);
            }}
            onCreated={(codigo) => {
              setDraft(null);
              setCriado(codigo);
            }}
          />
        ) : null}

        {criado ? (
          <div className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm">
            Chamado <strong className="font-mono">{criado}</strong> registrado pelo assistente e
            enviado para a fila de atendimento.
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      <div className={cn("border-t border-border", compacto ? "p-3" : "p-4")}>
        {/* Atalho manual: a proposta automática cobre o caso normal,
            mas o usuário pode forçar a qualquer momento. */}
        {messages.length > 0 && !draft && !drafting ? (
          <div className="mb-2">
            <Button
              size="sm"
              variant="ghost"
              className="gap-2 text-muted-foreground"
              disabled={loading}
              onClick={() => void estruturarChamado(false)}
            >
              <TicketPlus className="size-4" />
              Abrir chamado agora
            </Button>
          </div>
        ) : null}
        <div className="flex items-end gap-2">
          <Textarea
            ref={inputRef}
            rows={2}
            maxLength={2000}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit(input);
              }
            }}
            placeholder={
              compacto ? "Escreva sua dúvida..." : "Descreva o problema ou a solicitação..."
            }
            aria-label="Mensagem para o assistente"
            className="resize-none"
          />
          <Button size="icon" disabled={loading} onClick={() => submit(input)} aria-label="Enviar">
            <Send className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
