import { useEffect, useMemo, useState } from "react";
import { EVENTO_APRESENTACAO } from "@/views/cabecalho-menus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Compass,
  GanttChartSquare,
  LayoutList,
  PartyPopper,
  Settings,
  ShieldCheck,
  Sparkles,
  Ticket,
  type LucideIcon,
} from "lucide-react";
import beagle from "@/assets/beagle-erro.webp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { apresentacaoFn, marcarApresentacaoFn } from "@/services/sessao.functions";

/**
 * Boas-vindas e apresentação guiada do sistema.
 *
 * - Abre sozinha no primeiro acesso de cada pessoa.
 * - "Ver mais tarde" fecha sem marcar: volta no próximo acesso.
 * - Concluir marca na conta (vale em qualquer aparelho).
 * - O botão da bússola, no topo, abre de novo quando a pessoa quiser.
 * - Só mostra os passos das telas que a pessoa tem.
 */

interface Passo {
  icone: LucideIcon;
  titulo: string;
  texto: string;
  dica?: string;
}

const ADIADA = "apresentacao-adiada";

function montarPassos(modulos: string[], admin: boolean): Passo[] {
  const tem = (r: string) => modulos.includes(r);
  const passos: Passo[] = [
    {
      icone: LayoutList,
      titulo: "O menu é organizado por assunto",
      texto:
        "À esquerda ficam os grupos ITSM, Projetos e Administração. Clique no nome do grupo para abrir ou fechar; o sistema lembra a sua escolha.",
      dica: "Itens com a etiqueta PRO fazem parte do plano Pro.",
    },
  ];
  if (tem("/chamados")) {
    passos.push({
      icone: Ticket,
      titulo: "Chamados",
      texto:
        "Abra um chamado pelo botão Novo chamado, no topo de qualquer tela. Em Chamados você acompanha a fila, o prazo (SLA) e o histórico de cada atendimento.",
      dica: "Você recebe avisos por e-mail quando o seu chamado anda.",
    });
  }
  if (tem("/catalogo") || tem("/conhecimento")) {
    passos.push({
      icone: BookOpen,
      titulo: "Catálogo e base de conhecimento",
      texto:
        "No Catálogo de serviços estão os pedidos prontos (acesso, equipamento, software). Na Base de conhecimento, artigos para resolver sozinho, sem esperar.",
    });
  }
  if (tem("/projetos") || tem("/backlog")) {
    passos.push({
      icone: GanttChartSquare,
      titulo: "Projetos",
      texto:
        "Em Projetos você vê o portfólio, o cronograma (Gantt), o quadro (Kanban), os riscos e o andamento de cada projeto.",
      dica: "Clique no nome de um projeto para abrir o detalhe.",
    });
  }
  if (tem("/assistente")) {
    passos.push({
      icone: Sparkles,
      titulo: "Assistente IA",
      texto:
        "O Assistente responde dúvidas com base na base de conhecimento e ajuda a escrever chamados e artigos.",
    });
  }
  if (admin) {
    passos.push({
      icone: Settings,
      titulo: "Administração",
      texto:
        "Cadastre usuários, perfis de acesso, departamentos e o calendário de atendimento. Em Usuários você vê quem já acessou e quem ainda não entrou.",
    });
  }
  passos.push({
    icone: ShieldCheck,
    titulo: "Sua conta",
    texto:
      "Clique no seu nome, no canto superior direito, para abrir Minha conta e segurança (senha e verificação em duas etapas), trocar o tema claro ou escuro e sair. O botão Ajuda, ao lado, tem a Central de ajuda, este tour e o Assistente.",
  });
  return passos;
}

export function BotaoApresentacao({
  nome,
  modulos,
  admin,
  semBotao = false,
}: {
  nome: string;
  modulos: string[];
  admin: boolean;
  /** Sem o ícone próprio: abre pelo menu Ajuda (evento). */
  semBotao?: boolean;
}) {
  const qc = useQueryClient();
  const estado = useQuery({
    queryKey: ["apresentacao"],
    queryFn: () => apresentacaoFn(),
    staleTime: Infinity,
  });
  const marcar = useMutation({
    mutationFn: () => marcarApresentacaoFn(),
    onSuccess: () => qc.setQueryData(["apresentacao"], { vista: true }),
  });
  const passos = useMemo(() => montarPassos(modulos, admin), [modulos, admin]);
  const [aberta, setAberta] = useState(false);
  const [indice, setIndice] = useState(-1); // -1 = boas-vindas

  // Primeiro acesso: abre sozinha (a não ser que tenha sido adiada nesta sessão).
  useEffect(() => {
    if (estado.data?.vista !== false || modulos.length === 0) return;
    let adiada = false;
    try {
      adiada = window.sessionStorage.getItem(ADIADA) === "1";
    } catch {
      /* sem armazenamento: abre */
    }
    if (!adiada) {
      setIndice(-1);
      setAberta(true);
    }
  }, [estado.data?.vista, modulos.length]);

  function abrir() {
    setIndice(0);
    setAberta(true);
  }

  // Menu Ajuda › Tour pelo sistema.
  useEffect(() => {
    const ouvir = () => {
      setIndice(0);
      setAberta(true);
    };
    window.addEventListener(EVENTO_APRESENTACAO, ouvir);
    return () => window.removeEventListener(EVENTO_APRESENTACAO, ouvir);
  }, []);

  function verMaisTarde() {
    try {
      window.sessionStorage.setItem(ADIADA, "1");
    } catch {
      /* só não lembra */
    }
    setAberta(false);
  }

  function concluir() {
    if (estado.data?.vista === false) marcar.mutate();
    setAberta(false);
  }

  const fim = indice === passos.length;
  const passo = indice >= 0 && indice < passos.length ? passos[indice] : null;
  const primeiroNome = nome.split(/\s+/)[0] ?? "";

  return (
    <>
      {semBotao ? null : (
        <button
          type="button"
          onClick={abrir}
          title="Apresentação do sistema"
          aria-label="Apresentação do sistema"
          className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <Compass className="size-4" />
        </button>
      )}

      <Dialog open={aberta} onOpenChange={(o) => (o ? setAberta(true) : verMaisTarde())}>
        <DialogContent className="max-w-md">
          {indice === -1 ? (
            <div className="text-center">
              <img src={beagle} alt="" className="mx-auto h-28 w-auto" />
              <DialogTitle className="mt-4 text-xl">
                {primeiroNome ? `Bem-vindo, ${primeiroNome}!` : "Bem-vindo!"}
              </DialogTitle>
              <DialogDescription className="mt-2">
                Que bom ter você no BeagleOne. Em um minuto mostramos onde fica cada coisa.
              </DialogDescription>
              <div className="mt-6 flex flex-col gap-2">
                <Button onClick={() => setIndice(0)}>Começar a apresentação</Button>
                <Button variant="ghost" onClick={verMaisTarde}>
                  Ver mais tarde
                </Button>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Você pode rever a apresentação a qualquer momento pelo botão{" "}
                <Compass className="inline size-3.5 align-[-2px]" /> no topo.
              </p>
            </div>
          ) : fim ? (
            <div className="text-center">
              <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary">
                <PartyPopper className="size-7" />
              </span>
              <DialogTitle className="mt-4 text-xl">Tudo pronto!</DialogTitle>
              <DialogDescription className="mt-2">
                Para rever esta apresentação, use o botão{" "}
                <Compass className="inline size-3.5 align-[-2px]" /> no topo da tela.
              </DialogDescription>
              <Button className="mt-6 w-full" onClick={concluir}>
                Começar a usar
              </Button>
            </div>
          ) : passo ? (
            <div>
              <p className="text-xs text-muted-foreground">
                Passo {indice + 1} de {passos.length}
              </p>
              <div className="mt-3 flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <passo.icone className="size-5" />
                </span>
                <div>
                  <DialogTitle className="text-lg">{passo.titulo}</DialogTitle>
                  <DialogDescription className="mt-1.5 text-sm leading-relaxed">
                    {passo.texto}
                  </DialogDescription>
                  {passo.dica ? (
                    <p className="mt-2 rounded-md bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
                      {passo.dica}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="mt-5 flex justify-center gap-1.5" aria-hidden>
                {passos.map((p, i) => (
                  <span
                    key={p.titulo}
                    className={cn(
                      "h-1.5 rounded-full transition-all",
                      i === indice ? "w-5 bg-primary" : "w-1.5 bg-border",
                    )}
                  />
                ))}
              </div>
              <div className="mt-5 flex items-center justify-between gap-2">
                <Button variant="ghost" onClick={verMaisTarde}>
                  Ver mais tarde
                </Button>
                <div className="flex gap-2">
                  {indice > 0 ? (
                    <Button variant="outline" onClick={() => setIndice(indice - 1)}>
                      Voltar
                    </Button>
                  ) : null}
                  <Button onClick={() => setIndice(indice + 1)}>
                    {indice === passos.length - 1 ? "Concluir" : "Próximo"}
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
