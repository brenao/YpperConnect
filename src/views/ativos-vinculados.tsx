import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, HardDrive, Link2, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SeletorBusca } from "@/views/seletor-busca";
import { STATUS_ATIVO_LABEL, TIPO_ATIVO_LABEL, type AlvoVinculo } from "@/models/ativos";
import {
  ativosVinculadosFn,
  opcoesVincularAtivoFn,
  vincularAtivoFn,
} from "@/services/ativos.functions";

/**
 * Ativos ligados a um chamado ou a uma mudança.
 *
 * Na mudança, o número de chamados em aberto de cada ativo é o impacto:
 * mexer num servidor que já tem três incidentes abertos pede cuidado.
 * No chamado, o mesmo número diz se o defeito é maior que este chamado.
 */
export function AtivosVinculados({
  alvo,
  alvoId,
  editavel = true,
}: {
  alvo: AlvoVinculo;
  alvoId: string;
  /** false trava a edição mesmo para a TI (ex.: mudança concluída). */
  editavel?: boolean;
}) {
  const qc = useQueryClient();
  const chave = ["ativos", "vinculados", alvo, alvoId];
  const q = useQuery({
    queryKey: chave,
    queryFn: () => ativosVinculadosFn({ data: { alvo, alvoId } }),
  });
  const podeEditar = editavel && (q.data?.podeGerir ?? false);

  const [escolhido, setEscolhido] = useState("");
  const opcoesQ = useQuery({
    queryKey: ["ativos", "opcoes-vincular"],
    queryFn: () => opcoesVincularAtivoFn(),
    enabled: podeEditar,
    staleTime: 60_000,
  });
  const ligados = useMemo(() => new Set((q.data?.ativos ?? []).map((a) => a.id)), [q.data]);
  const opcoes = useMemo(
    () =>
      (opcoesQ.data ?? [])
        .filter((a) => !ligados.has(a.id))
        .map((a) => ({ value: a.id, label: `${a.codigo} · ${a.nome}`, detalhe: a.detalhe })),
    [opcoesQ.data, ligados],
  );

  const alterar = useMutation({
    mutationFn: (v: { ativoId: string; ligar: boolean }) =>
      vincularAtivoFn({ data: { alvo, alvoId, ...v } }),
    onSuccess: (_r, v) => {
      setEscolhido("");
      void qc.invalidateQueries({ queryKey: chave });
      void qc.invalidateQueries({ queryKey: ["ativos", "detalhe", v.ativoId] });
    },
    onError: (e: Error) => toast.error("Não foi possível alterar", { description: e.message }),
  });

  const ativos = q.data?.ativos ?? [];
  const impacto = ativos.reduce((n, a) => n + a.chamadosAbertos, 0);

  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <HardDrive className="size-3.5" />
        {alvo === "mudanca" ? "Ativos afetados" : "Ativos envolvidos"}
      </h3>

      {q.isPending ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : ativos.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {alvo === "mudanca"
            ? "Nenhum. Ligue os servidores, licenças ou equipamentos que esta mudança altera."
            : "Nenhum ativo ligado."}
        </p>
      ) : (
        <>
          {alvo === "mudanca" && impacto > 0 ? (
            <p className="flex items-center gap-1.5 rounded-md border border-warning/30 bg-warning/10 px-2 py-1.5 text-xs text-warning">
              <AlertTriangle className="size-3.5 shrink-0" />
              Os ativos afetados têm {impacto} chamado(s) em aberto. Avalie antes de executar.
            </p>
          ) : null}
          <ul className="divide-y divide-border rounded-lg border border-border">
            {ativos.map((a) => (
              <li key={a.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <Link to="/ativos" search={{ id: a.id }} className="min-w-0 flex-1 hover:underline">
                  <span className="font-mono text-xs text-muted-foreground">{a.codigo}</span>{" "}
                  <span className="truncate">{a.nome}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {TIPO_ATIVO_LABEL[a.tipo]} · {STATUS_ATIVO_LABEL[a.status]}
                    {a.chamadosAbertos
                      ? ` · ${a.chamadosAbertos} outro(s) chamado(s) em aberto`
                      : ""}
                  </span>
                </Link>
                {podeEditar ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label={`Desligar ${a.codigo}`}
                    disabled={alterar.isPending}
                    onClick={() => alterar.mutate({ ativoId: a.id, ligar: false })}
                  >
                    <Trash2 className="size-3.5 text-muted-foreground" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}

      {podeEditar ? (
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <SeletorBusca
              opcoes={opcoes}
              value={escolhido}
              onChange={setEscolhido}
              placeholder={opcoesQ.isPending ? "Carregando ativos..." : "Ligar ativo"}
              placeholderBusca="Código, nome, patrimônio ou série"
              vazio="Nenhum ativo encontrado."
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={!escolhido || alterar.isPending}
            onClick={() => alterar.mutate({ ativoId: escolhido, ligar: true })}
          >
            <Link2 className="size-3.5" /> Ligar
          </Button>
        </div>
      ) : null}
    </section>
  );
}
