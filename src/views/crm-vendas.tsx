import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  ChevronRight,
  CircleUserRound,
  ClipboardList,
  HeartHandshake,
  Loader2,
  Plus,
  Search,
  Sprout,
  Target,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatarDocumento } from "@/lib/documento";
import {
  ABAS_CRM,
  BUSCA,
  CAMPOS,
  COLUNAS,
  COR_TOM,
  ETAPAS,
  NOME_ABA,
  NOVO,
  ROTULOS,
  dataCurta,
  reais,
  type AbaCrm,
  type Campo,
  type Coluna,
} from "@/models/crm";
import {
  afiliadosCrmFn,
  converterLeadFn,
  desativarCrmFn,
  desempenhoCrmFn,
  listarCrmFn,
  planosCrmFn,
  resumoCrmFn,
  salvarCrmFn,
  type DesempenhoAfiliado,
  type EntidadeCrm,
  type Registro,
  type ResumoCrm,
} from "@/services/crm.functions";

type Modo = "plataforma" | "afiliado";
/** Filtro do operador: undefined = todos; "direta" = sem afiliado. */
type Filtro = string | undefined;

const SEM = "__nenhum__";
const TODOS = "__todos__";

/**
 * CRM de vendas: visão do funil, as seis listas e o desempenho por
 * afiliado. O mesmo componente serve a Plataforma (todos os afiliados,
 * com filtro) e o portal do afiliado (só o dele, pelo RLS).
 */
export function CrmVendas({
  modo,
  aba,
  onAba,
}: {
  modo: Modo;
  aba: AbaCrm;
  onAba: (a: AbaCrm) => void;
}) {
  const [filtro, setFiltro] = useState<Filtro>(undefined);
  const afiliados = useQuery({
    queryKey: ["crm-afiliados"],
    queryFn: () => afiliadosCrmFn(),
    enabled: modo === "plataforma",
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <nav className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1">
          {ABAS_CRM.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => onAba(a)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm transition-colors",
                aba === a
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
              )}
            >
              {modo === "afiliado" && a === "desempenho" ? "Meu desempenho" : NOME_ABA[a]}
            </button>
          ))}
        </nav>
        {modo === "plataforma" && aba !== "desempenho" ? (
          <div className="ml-auto w-60">
            <Select
              value={filtro ?? TODOS}
              onValueChange={(v) => setFiltro(v === TODOS ? undefined : v)}
            >
              <SelectTrigger aria-label="Filtrar por afiliado">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS}>Todos os afiliados</SelectItem>
                <SelectItem value="direta">Venda direta (sem afiliado)</SelectItem>
                {(afiliados.data ?? []).map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      {aba === "visao" ? (
        <VisaoGeral filtro={filtro} modo={modo} onAba={onAba} />
      ) : aba === "desempenho" ? (
        <Desempenho modo={modo} />
      ) : (
        <ListaCrm
          key={aba}
          entidade={aba}
          filtro={filtro}
          modo={modo}
          afiliados={afiliados.data ?? []}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------- visão geral

const ICONE: Record<EntidadeCrm, typeof Sprout> = {
  leads: Sprout,
  contatos: CircleUserRound,
  clientes: Building2,
  oportunidades: Target,
  pedidos: ClipboardList,
  posvenda: HeartHandshake,
};

const PASSOS: {
  entidade: EntidadeCrm;
  titulo: string;
  texto: string;
  exemplo: string;
  fazer: string;
}[] = [
  {
    entidade: "leads",
    titulo: "1. Lead: alguém mostrou interesse",
    texto:
      "Uma empresa que ainda não usa o BeagleOne. Nasce da solicitação de acesso no site (com o cupom do afiliado, já cai no funil dele), de uma indicação ou da prospecção.",
    exemplo: "a TI de uma construtora pediu acesso pelo site com o cupom do afiliado.",
    fazer: "Falar em até 1 dia útil, entender o tamanho da equipe e o módulo, e qualificar.",
  },
  {
    entidade: "contatos",
    titulo: "2. Contato: a pessoa",
    texto:
      "Quem decide, usa ou paga dentro da empresa. Quando o lead é convertido, o contato nasce junto.",
    exemplo: "o gerente de TI que pediu a demonstração.",
    fazer: "Ter e-mail e telefone e saber quem decide a compra.",
  },
  {
    entidade: "clientes",
    titulo: "3. Cliente: a empresa na carteira",
    texto:
      "A empresa com CNPJ (ou CPF, no caso de consultor) e um responsável. Guarda a história toda: oportunidades, pedidos e atendimentos.",
    exemplo: "a construtora, atendida pelo afiliado que trouxe o lead.",
    fazer: "Abrir a primeira oportunidade.",
  },
  {
    entidade: "oportunidades",
    titulo: "4. Oportunidade: uma venda que pode acontecer",
    texto:
      "Tem plano, número de usuários, valor mensal esperado e data prevista. Avança de descoberta a demonstração, teste, proposta e negociação, até ganha ou perdida.",
    exemplo: "Suíte Pro para 15 usuários, com fechamento previsto para o fim do mês.",
    fazer: "Avançar uma etapa por vez, até ganhar ou perder (registrando o motivo).",
  },
  {
    entidade: "pedidos",
    titulo: "5. Pedido: o cliente assinou",
    texto:
      "A assinatura fechada: plano, usuários, ciclo e valor mensal. Pedido ativo soma no MRR, e a comissão sai quando a fatura é paga.",
    exemplo: "Suíte Pro, 15 usuários, ciclo anual.",
    fazer: "Acompanhar até ficar ativo.",
  },
  {
    entidade: "posvenda",
    titulo: "6. Pós-venda: cuidar para renovar",
    texto:
      "Dúvida, treinamento, pedido de melhoria, reclamação ou risco de cancelamento, cada um com prioridade e prazo.",
    exemplo: "a equipe pediu um treinamento do módulo de projetos.",
    fazer: "Resolver no prazo. Risco de cancelamento vem primeiro.",
  },
];

function Cartao({
  entidade,
  numero,
  legenda,
  extra,
  alerta,
  onClick,
}: {
  entidade: EntidadeCrm;
  numero: string | number;
  legenda: string;
  extra?: string | undefined;
  alerta?: string | undefined;
  onClick: () => void;
}) {
  const Icone = ICONE[entidade];
  return (
    <button
      type="button"
      onClick={onClick}
      className="panel flex h-full flex-col gap-1 p-4 text-left transition-colors hover:border-primary/40"
    >
      <span className="flex items-center gap-2 text-sm font-medium">
        <span className="grid size-7 place-items-center rounded-md bg-primary/10 text-primary">
          <Icone className="size-4" />
        </span>
        {NOME_ABA[entidade]}
      </span>
      <span className="mt-1 text-2xl font-semibold tabular-nums">{numero}</span>
      <span className="text-xs text-muted-foreground">{legenda}</span>
      {extra ? <span className="text-xs text-muted-foreground">{extra}</span> : null}
      {alerta ? <span className="text-xs font-medium text-destructive">{alerta}</span> : null}
    </button>
  );
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function VisaoGeral({
  filtro,
  modo,
  onAba,
}: {
  filtro: Filtro;
  modo: Modo;
  onAba: (a: AbaCrm) => void;
}) {
  const resumo = useQuery({
    queryKey: ["crm-resumo", filtro ?? ""],
    queryFn: () => resumoCrmFn({ data: { afiliado: filtro } }),
  });
  const r: ResumoCrm | undefined = resumo.data;

  return (
    <div className="space-y-5">
      {modo === "afiliado" ? <MeuDesempenho /> : null}
      <div>
        <h2 className="text-base font-semibold">Como funciona</h2>
        <p className="text-sm text-muted-foreground">
          O caminho de uma venda, do primeiro interesse ao pós-venda.
        </p>
      </div>
      {!r ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Carregando...
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Cartao
            entidade="leads"
            numero={r.leads_abertos}
            legenda="interessados em aberto"
            alerta={
              r.leads_sem_contato
                ? plural(r.leads_sem_contato, "sem contato há 2 dias", "sem contato há 2 dias")
                : undefined
            }
            onClick={() => onAba("leads")}
          />
          <Cartao
            entidade="contatos"
            numero={r.contatos}
            legenda="pessoas que decidem e usam"
            alerta={
              r.contatos_sem_email
                ? plural(r.contatos_sem_email, "sem e-mail", "sem e-mail")
                : undefined
            }
            onClick={() => onAba("contatos")}
          />
          <Cartao
            entidade="clientes"
            numero={r.clientes}
            legenda="empresas na carteira"
            alerta={
              r.clientes_sem_pedido
                ? plural(r.clientes_sem_pedido, "sem pedido ativo", "sem pedido ativo")
                : undefined
            }
            onClick={() => onAba("clientes")}
          />
          <Cartao
            entidade="oportunidades"
            numero={r.oportunidades_abertas}
            legenda={`${reais(r.pipeline_centavos)}/mês em aberto`}
            alerta={
              r.oportunidades_atrasadas
                ? plural(r.oportunidades_atrasadas, "com previsão vencida", "com previsão vencida")
                : undefined
            }
            onClick={() => onAba("oportunidades")}
          />
          <Cartao
            entidade="pedidos"
            numero={r.pedidos_ativos}
            legenda={`ativos · MRR ${reais(r.mrr_centavos)}`}
            alerta={
              r.pedidos_aguardando
                ? plural(r.pedidos_aguardando, "aguardando ativação", "aguardando ativação")
                : undefined
            }
            onClick={() => onAba("pedidos")}
          />
          <Cartao
            entidade="posvenda"
            numero={r.posvenda_abertos}
            legenda="atendimentos abertos"
            alerta={
              r.posvenda_atrasados
                ? plural(r.posvenda_atrasados, "fora do prazo", "fora do prazo")
                : undefined
            }
            onClick={() => onAba("posvenda")}
          />
        </div>
      )}

      <div className="space-y-3">
        {PASSOS.map((p) => {
          const Icone = ICONE[p.entidade];
          return (
            <section key={p.entidade} className="panel flex gap-4 p-5">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <Icone className="size-5" />
              </span>
              <div className="min-w-0 max-w-3xl space-y-1 text-sm">
                <h3 className="font-semibold">{p.titulo}</h3>
                <p>{p.texto}</p>
                <p className="text-muted-foreground">Exemplo: {p.exemplo}</p>
                <p>
                  <strong>O que fazer:</strong> {p.fazer}{" "}
                  <button
                    type="button"
                    className="text-primary underline underline-offset-2"
                    onClick={() => onAba(p.entidade)}
                  >
                    Abrir
                  </button>
                </p>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------- desempenho

const pct = (parte: number, total: number) =>
  total > 0 ? `${Math.round((parte / total) * 100)}%` : "—";

function useDesempenho() {
  return useQuery({ queryKey: ["crm-desempenho"], queryFn: () => desempenhoCrmFn() });
}

function Indicador({
  rotulo,
  valor,
  dica,
}: {
  rotulo: string;
  valor: string;
  dica?: string | undefined;
}) {
  return (
    <div className="panel p-4">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{valor}</p>
      {dica ? <p className="text-xs text-muted-foreground">{dica}</p> : null}
    </div>
  );
}

function MeuDesempenho() {
  const d = useDesempenho();
  const m = d.data?.[0];
  if (!m) return null;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Indicador
        rotulo="Lead → cliente"
        valor={pct(m.leadsConvertidos, m.leads)}
        dica={`${m.leadsConvertidos} de ${m.leads} leads`}
      />
      <Indicador
        rotulo="Oportunidades ganhas"
        valor={pct(m.oportunidadesGanhas, m.oportunidadesGanhas + m.oportunidadesPerdidas)}
        dica={`${m.oportunidadesGanhas} ganhas · ${m.oportunidadesPerdidas} perdidas`}
      />
      <Indicador
        rotulo="MRR gerado"
        valor={reais(m.mrrCentavos)}
        dica={`${m.pedidosAtivos} pedidos ativos`}
      />
      <Indicador
        rotulo="Comissão a receber"
        valor={reais(m.comissaoAPagarCentavos)}
        dica={m.diasAteFechar != null ? `${m.diasAteFechar} dias em média até fechar` : undefined}
      />
    </div>
  );
}

function Desempenho({ modo }: { modo: Modo }) {
  const d = useDesempenho();
  if (d.isPending) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Carregando...
      </p>
    );
  }
  if (d.isError)
    return <p className="panel p-4 text-sm text-muted-foreground">{d.error.message}</p>;
  const linhas: DesempenhoAfiliado[] = d.data ?? [];
  return (
    <div className="space-y-4">
      {modo === "afiliado" ? <MeuDesempenho /> : null}
      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[1000px] text-sm">
          <thead className="border-b border-border text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Afiliado</th>
              <th className="px-3 py-3 text-right font-medium">Leads</th>
              <th className="px-3 py-3 text-right font-medium">Lead → cliente</th>
              <th className="px-3 py-3 text-right font-medium">Oport. abertas</th>
              <th className="px-3 py-3 text-right font-medium">Taxa de ganho</th>
              <th className="px-3 py-3 text-right font-medium">Pipeline/mês</th>
              <th className="px-3 py-3 text-right font-medium">Pedidos ativos</th>
              <th className="px-3 py-3 text-right font-medium">MRR</th>
              <th className="px-3 py-3 text-right font-medium">Comissão a pagar</th>
              <th className="px-3 py-3 text-right font-medium">Dias até fechar</th>
              <th className="px-4 py-3 text-right font-medium">Pós-venda abertos</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr
                key={l.afiliadoId ?? "direta"}
                className="border-b border-border/60 last:border-0"
              >
                <td className="px-4 py-3 font-medium">{l.afiliado}</td>
                <td className="px-3 py-3 text-right tabular-nums">{l.leads}</td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {pct(l.leadsConvertidos, l.leads)}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{l.oportunidadesAbertas}</td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {pct(l.oportunidadesGanhas, l.oportunidadesGanhas + l.oportunidadesPerdidas)}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{reais(l.pipelineCentavos)}</td>
                <td className="px-3 py-3 text-right tabular-nums">{l.pedidosAtivos}</td>
                <td className="px-3 py-3 text-right font-medium tabular-nums">
                  {reais(l.mrrCentavos)}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {l.afiliadoId ? reais(l.comissaoAPagarCentavos) : "—"}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{l.diasAteFechar ?? "—"}</td>
                <td className="px-4 py-3 text-right tabular-nums">{l.posvendaAbertos}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Lead → cliente: leads convertidos sobre o total. Taxa de ganho: ganhas sobre (ganhas +
        perdidas). Comissão a pagar: prevista e liberada das faturas já pagas. Dias até fechar: da
        entrada do lead à ativação do primeiro pedido.
      </p>
    </div>
  );
}

// ------------------------------------------------------------- listas

function Selo({ entidade, valor }: { entidade: EntidadeCrm; valor: string }) {
  const e = ETAPAS[entidade]?.etapas.find((x) => x.valor === valor);
  return (
    <span
      className={cn(
        "inline-flex rounded-full border px-2 py-0.5 text-xs whitespace-nowrap",
        COR_TOM[e?.tom ?? "neutro"],
      )}
    >
      {e?.rotulo ?? valor}
    </span>
  );
}

function celula(entidade: EntidadeCrm, c: Coluna, r: Registro): ReactNode {
  const v = r[c.campo];
  if (v === null || v === undefined || v === "")
    return <span className="text-muted-foreground">—</span>;
  switch (c.formato) {
    case "moeda":
      return reais(Number(v));
    case "data":
      return dataCurta(String(v));
    case "etapa":
      return <Selo entidade={entidade} valor={String(v)} />;
    case "rotulo":
      return ROTULOS[c.campo]?.[String(v)] ?? String(v);
    case "sim":
      return v ? "Sim" : "Não";
    default:
      return String(v);
  }
}

function ListaCrm({
  entidade,
  filtro,
  modo,
  afiliados,
}: {
  entidade: EntidadeCrm;
  filtro: Filtro;
  modo: Modo;
  afiliados: { id: string; nome: string }[];
}) {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [etapa, setEtapa] = useState<string | null>(null);
  const [editando, setEditando] = useState<Registro | "novo" | null>(null);

  const lista = useQuery({
    queryKey: ["crm", entidade, filtro ?? ""],
    queryFn: () => listarCrmFn({ data: { entidade, afiliado: filtro } }),
  });
  const config = ETAPAS[entidade];

  const converter = useMutation({
    mutationFn: (id: string) => converterLeadFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Lead convertido: cliente e contato criados");
      void qc.invalidateQueries({ queryKey: ["crm"] });
      void qc.invalidateQueries({ queryKey: ["crm-resumo"] });
      void qc.invalidateQueries({ queryKey: ["crm-desempenho"] });
    },
    onError: (e) => toast.error(e.message),
  });

  const linhas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (lista.data ?? []).filter((r) => {
      if (config && etapa && r[config.campo] !== etapa) return false;
      if (!termo) return true;
      return BUSCA[entidade].some((c) =>
        String(r[c] ?? "")
          .toLowerCase()
          .includes(termo),
      );
    });
  }, [lista.data, busca, etapa, config, entidade]);

  const contagem = (v: string) =>
    (lista.data ?? []).filter((r) => config && r[config.campo] === v).length;
  const colunas = COLUNAS[entidade];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar..."
            className="pl-9"
            aria-label={`Buscar em ${NOME_ABA[entidade]}`}
          />
        </div>
        {config ? (
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setEtapa(null)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs",
                etapa === null
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground",
              )}
            >
              Todas ({lista.data?.length ?? 0})
            </button>
            {config.etapas.map((e) => (
              <button
                key={e.valor}
                type="button"
                onClick={() => setEtapa(etapa === e.valor ? null : e.valor)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs",
                  etapa === e.valor
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {e.rotulo} ({contagem(e.valor)})
              </button>
            ))}
          </div>
        ) : null}
        <Button className="ml-auto gap-2" onClick={() => setEditando("novo")}>
          <Plus className="size-4" /> {NOVO[entidade]}
        </Button>
      </div>

      <div className="panel overflow-x-auto">
        {lista.isPending ? (
          <p className="flex items-center gap-2 p-5 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando...
          </p>
        ) : lista.isError ? (
          <p className="p-5 text-sm text-muted-foreground">{lista.error.message}</p>
        ) : linhas.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            Nada por aqui ainda.{" "}
            <button
              type="button"
              className="text-primary underline"
              onClick={() => setEditando("novo")}
            >
              {NOVO[entidade]}
            </button>
          </p>
        ) : (
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                {colunas.map((c) => (
                  <th key={c.campo} className="px-4 py-3 font-medium">
                    {c.rotulo}
                  </th>
                ))}
                {modo === "plataforma" ? <th className="px-4 py-3 font-medium">Afiliado</th> : null}
                {entidade === "leads" ? <th className="px-4 py-3" /> : null}
              </tr>
            </thead>
            <tbody>
              {linhas.map((r) => (
                <tr
                  key={String(r["id"])}
                  onClick={() => setEditando(r)}
                  className="cursor-pointer border-b border-border/60 last:border-0 hover:bg-secondary/40"
                >
                  {colunas.map((c, i) => (
                    <td key={c.campo} className={cn("px-4 py-3", i === 0 && "font-medium")}>
                      {celula(entidade, c, r)}
                    </td>
                  ))}
                  {modo === "plataforma" ? (
                    <td className="px-4 py-3 text-muted-foreground">
                      {(r["afiliado_nome"] as string | null) ?? "Venda direta"}
                    </td>
                  ) : null}
                  {entidade === "leads" ? (
                    <td className="px-4 py-2 text-right">
                      {r["etapa"] !== "convertido" && r["etapa"] !== "perdido" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5"
                          disabled={converter.isPending}
                          onClick={(e) => {
                            e.stopPropagation();
                            converter.mutate(String(r["id"]));
                          }}
                        >
                          <UserCheck className="size-3.5" /> Converter
                        </Button>
                      ) : r["cliente_nome"] ? (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <ChevronRight className="size-3" /> {String(r["cliente_nome"])}
                        </span>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editando ? (
        <FormularioCrm
          entidade={entidade}
          registro={editando === "novo" ? null : editando}
          modo={modo}
          filtro={filtro}
          afiliados={afiliados}
          onFechar={() => setEditando(null)}
        />
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------- formulário

type Valores = Record<string, string | boolean>;

const paraTexto = (c: Campo, v: Registro[string] | undefined): string | boolean => {
  if (c.tipo === "sim") return Boolean(v ?? c.padrao ?? false);
  if (v === null || v === undefined) {
    if (c.padrao === undefined) return "";
    return c.tipo === "moeda"
      ? (Number(c.padrao) / 100).toFixed(2).replace(".", ",")
      : String(c.padrao);
  }
  if (c.tipo === "moeda") return (Number(v) / 100).toFixed(2).replace(".", ",");
  if (c.nome === "documento") return formatarDocumento(String(v));
  return String(v);
};

function paraBanco(c: Campo, v: string | boolean): string | number | boolean | null {
  if (c.tipo === "sim") return Boolean(v);
  const t = String(v).trim();
  if (t === "" || t === SEM) return null;
  if (c.tipo === "moeda")
    return Math.round(Number(t.replace(/\./g, "").replace(",", ".")) * 100) || 0;
  if (c.tipo === "numero") return Number(t);
  return t;
}

function FormularioCrm({
  entidade,
  registro,
  modo,
  filtro,
  afiliados,
  onFechar,
}: {
  entidade: EntidadeCrm;
  registro: Registro | null;
  modo: Modo;
  filtro: Filtro;
  afiliados: { id: string; nome: string }[];
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const campos = CAMPOS[entidade];
  const [valores, setValores] = useState<Valores>(() =>
    Object.fromEntries(campos.map((c) => [c.nome, paraTexto(c, registro?.[c.nome])])),
  );
  const escolheAfiliado =
    modo === "plataforma" && (entidade === "leads" || entidade === "clientes");
  const [afiliado, setAfiliado] = useState<string>(
    () =>
      (registro?.["afiliado_id"] as string | null) ?? (registro ? "direta" : (filtro ?? "direta")),
  );
  const [confirmarSaida, setConfirmarSaida] = useState(false);

  const precisaCliente = campos.some((c) => ["cliente", "oportunidade", "pedido"].includes(c.tipo));
  const clientes = useQuery({
    queryKey: ["crm", "clientes", ""],
    queryFn: () => listarCrmFn({ data: { entidade: "clientes" } }),
    enabled: precisaCliente,
  });
  const oportunidades = useQuery({
    queryKey: ["crm", "oportunidades", ""],
    queryFn: () => listarCrmFn({ data: { entidade: "oportunidades" } }),
    enabled: campos.some((c) => c.tipo === "oportunidade"),
  });
  const pedidos = useQuery({
    queryKey: ["crm", "pedidos", ""],
    queryFn: () => listarCrmFn({ data: { entidade: "pedidos" } }),
    enabled: campos.some((c) => c.tipo === "pedido"),
  });
  const planos = useQuery({
    queryKey: ["crm-planos"],
    queryFn: () => planosCrmFn(),
    enabled: campos.some((c) => c.tipo === "plano"),
    staleTime: 10 * 60_000,
  });

  const invalidar = () => {
    void qc.invalidateQueries({ queryKey: ["crm"] });
    void qc.invalidateQueries({ queryKey: ["crm-resumo"] });
    void qc.invalidateQueries({ queryKey: ["crm-desempenho"] });
  };

  const salvar = useMutation({
    mutationFn: () => {
      const dados: Record<string, unknown> = {};
      for (const c of campos) {
        if (c.quando && !c.quando(valores as Registro)) {
          dados[c.nome] = null;
          continue;
        }
        dados[c.nome] = paraBanco(c, valores[c.nome] ?? "");
      }
      return salvarCrmFn({
        data: {
          entidade,
          ...(registro ? { id: String(registro["id"]) } : {}),
          dados,
          ...(escolheAfiliado ? { afiliado } : {}),
        },
      });
    },
    onSuccess: () => {
      toast.success(registro ? "Alterações salvas" : "Registro criado");
      invalidar();
      onFechar();
    },
    onError: (e) => toast.error(e.message),
  });

  const desativar = useMutation({
    mutationFn: () => desativarCrmFn({ data: { entidade, id: String(registro?.["id"]) } }),
    onSuccess: () => {
      toast.success("Registro removido da lista");
      invalidar();
      onFechar();
    },
    onError: (e) => toast.error(e.message),
  });

  const muda = (nome: string, v: string | boolean) => setValores((s) => ({ ...s, [nome]: v }));
  const clienteAtual = String(valores["cliente_id"] ?? "");

  function opcoesDe(c: Campo): [string, string][] {
    if (c.tipo === "cliente")
      return (clientes.data ?? []).map((x) => [String(x["id"]), String(x["nome"])]);
    if (c.tipo === "plano") return (planos.data ?? []).map((p) => [p.codigo, p.nome]);
    if (c.tipo === "oportunidade")
      return (oportunidades.data ?? [])
        .filter((o) => !clienteAtual || o["cliente_id"] === clienteAtual)
        .map((o) => [String(o["id"]), String(o["titulo"])]);
    if (c.tipo === "pedido")
      return (pedidos.data ?? [])
        .filter((p) => !clienteAtual || p["cliente_id"] === clienteAtual)
        .map((p) => [
          String(p["id"]),
          `${p["plano_codigo"] ?? "Pedido"} · ${dataCurta(String(p["data_pedido"]))}`,
        ]);
    return c.opcoes ?? [];
  }

  return (
    <Dialog open onOpenChange={(o) => (!o ? onFechar() : undefined)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {registro ? `Editar ${NOME_ABA[entidade].toLowerCase()}` : NOVO[entidade]}
          </DialogTitle>
          <DialogDescription>
            {registro && entidade !== "clientes" && registro["cliente_nome"]
              ? `Cliente: ${String(registro["cliente_nome"])}`
              : "Campos com * são obrigatórios."}
          </DialogDescription>
        </DialogHeader>

        <form
          id="form-crm"
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate();
          }}
        >
          {escolheAfiliado ? (
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Afiliado</Label>
              <Select value={afiliado} onValueChange={setAfiliado}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="direta">Venda direta (sem afiliado)</SelectItem>
                  {afiliados.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {campos
            .filter((c) => !c.quando || c.quando(valores as Registro))
            .map((c) => {
              const id = `crm-${c.nome}`;
              const v = valores[c.nome] ?? "";
              const rotulo = `${c.rotulo}${c.obrigatorio ? " *" : ""}`;
              if (c.tipo === "sim") {
                return (
                  <label key={c.nome} htmlFor={id} className="flex items-center gap-3 text-sm">
                    <Switch id={id} checked={Boolean(v)} onCheckedChange={(x) => muda(c.nome, x)} />
                    {c.rotulo}
                  </label>
                );
              }
              const opcoes = ["opcoes", "cliente", "plano", "oportunidade", "pedido"].includes(
                c.tipo,
              )
                ? opcoesDe(c)
                : null;
              return (
                <div
                  key={c.nome}
                  className={cn("space-y-1.5", (c.inteira || c.tipo === "area") && "sm:col-span-2")}
                >
                  <Label htmlFor={id}>{rotulo}</Label>
                  {opcoes ? (
                    <Select
                      value={String(v) || SEM}
                      onValueChange={(x) => muda(c.nome, x === SEM ? "" : x)}
                    >
                      <SelectTrigger id={id}>
                        <SelectValue placeholder="Escolha" />
                      </SelectTrigger>
                      <SelectContent>
                        {!c.obrigatorio || !v ? <SelectItem value={SEM}>—</SelectItem> : null}
                        {opcoes.map(([valor, nome]) => (
                          <SelectItem key={valor} value={valor}>
                            {nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : c.tipo === "area" ? (
                    <Textarea
                      id={id}
                      rows={3}
                      value={String(v)}
                      onChange={(e) => muda(c.nome, e.target.value)}
                    />
                  ) : (
                    <Input
                      id={id}
                      type={c.tipo === "data" ? "date" : c.tipo === "numero" ? "number" : "text"}
                      inputMode={c.tipo === "moeda" ? "decimal" : undefined}
                      required={c.obrigatorio}
                      value={String(v)}
                      onChange={(e) => muda(c.nome, e.target.value)}
                    />
                  )}
                </div>
              );
            })}
        </form>

        <DialogFooter className="gap-2 sm:justify-between">
          {registro ? (
            confirmarSaida ? (
              <Button
                type="button"
                variant="destructive"
                disabled={desativar.isPending}
                onClick={() => desativar.mutate()}
              >
                Confirmar remoção
              </Button>
            ) : (
              <Button type="button" variant="ghost" onClick={() => setConfirmarSaida(true)}>
                Remover da lista
              </Button>
            )
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onFechar}>
              Cancelar
            </Button>
            <Button type="submit" form="form-crm" disabled={salvar.isPending}>
              {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Salvar
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
