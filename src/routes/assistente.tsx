import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { AppShell } from "@/views/app-shell";
import { ConversaAssistente } from "@/views/conversa-assistente";
import { useChaveConversa } from "@/lib/beagle-assistente";

export const Route = createFileRoute("/assistente")({
  head: () => ({
    meta: [
      { title: "Assistente IA de atendimento · BeagleOne" },
      {
        name: "description",
        content:
          "IA conversacional que coleta informações, sugere classificação e prioridade e direciona o chamado para a equipe responsável.",
      },
      { property: "og:title", content: "Assistente IA de atendimento · BeagleOne" },
      {
        property: "og:description",
        content: "Abertura de chamados guiada por IA com sugestão de categoria e prioridade.",
      },
    ],
  }),
  component: Assistente,
});

function Assistente() {
  // A mesma conversa do beagle: quem abre em tela cheia continua de onde parou.
  const chave = useChaveConversa();
  return (
    <AppShell
      title="Assistente IA de atendimento"
      subtitle="Coleta as informações, sugere categoria e prioridade e direciona o chamado à equipe responsável"
    >
      <div className="mx-auto flex h-[calc(100vh-11rem)] max-w-3xl flex-col">
        <div className="panel flex min-h-0 flex-1 flex-col overflow-hidden">
          {chave ? (
            <ConversaAssistente chave={chave} />
          ) : (
            <div className="grid flex-1 place-items-center">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
