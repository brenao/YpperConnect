import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { definirExigir2faFn, segurancaEmpresaFn } from "@/services/seguranca.functions";

/** Administração › Segurança: exigência de duas etapas e quem já ativou. */
export function PainelSegurancaEmpresa() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["seguranca-empresa"], queryFn: () => segurancaEmpresaFn() });
  const definir = useMutation({
    mutationFn: (exigir: boolean) => definirExigir2faFn({ data: { exigir } }),
    onSuccess: (_r, exigir) => {
      toast.success(
        exigir
          ? "Duas etapas exigidas: quem não ativou será levado ao cadastro no próximo acesso."
          : "Exigência desligada",
      );
      void qc.invalidateQueries({ queryKey: ["seguranca-empresa"] });
    },
    onError: (e: Error) => toast.error("Não foi possível alterar", { description: e.message }),
  });

  if (q.isPending) return <Loader2 className="size-4 animate-spin text-muted-foreground" />;
  if (q.isError) return <p className="text-sm text-destructive">{q.error.message}</p>;
  const d = q.data;
  const ativos = d.membros.filter((m) => m.ativo).length;

  return (
    <div className="space-y-4">
      <section className="panel flex items-start gap-4 p-5">
        <Switch
          checked={d.exigir}
          disabled={definir.isPending}
          onCheckedChange={(v) => definir.mutate(v)}
          aria-label="Exigir verificação em duas etapas"
        />
        <div className="space-y-1">
          <p className="text-sm font-medium">Exigir verificação em duas etapas de todos</p>
          <p className="text-xs text-muted-foreground">
            Quem ainda não ativou é levado ao cadastro no próximo acesso e só entra depois de
            configurar o aplicativo autenticador. Para ligar, ative antes na{" "}
            <Link to="/minha-conta" className="text-primary hover:underline">
              sua conta
            </Link>
            .
          </p>
        </div>
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">
            Quem já ativou ({ativos} de {d.membros.length})
          </h2>
        </div>
        <ul className="divide-y divide-border text-sm">
          {d.membros.map((m) => (
            <li key={m.id} className="flex items-center gap-2 px-4 py-2">
              {m.ativo ? (
                <CheckCircle2 className="size-4 text-success" />
              ) : (
                <Circle className="size-4 text-muted-foreground/50" />
              )}
              <span className="min-w-0 flex-1">
                {m.nome}
                <span className="block text-[11px] text-muted-foreground">{m.email}</span>
              </span>
              <span className="text-xs text-muted-foreground">
                {m.ativo ? "Ativada" : "Não ativada"}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
