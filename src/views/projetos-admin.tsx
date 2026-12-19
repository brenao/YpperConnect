import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { definirAcompanhamentoProjetosFn } from "@/services/configuracao-projetos.functions";
import { useConfiguracaoProjetos } from "@/views/use-configuracao-projetos";

/** Administração › Projetos: regras dos projetos da empresa. */
export function PainelProjetosAdmin({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const { acompanhamento, carregando } = useConfiguracaoProjetos();
  const salvar = useMutation({
    mutationFn: (ativo: boolean) => definirAcompanhamentoProjetosFn({ data: { ativo } }),
    onSuccess: (_r, ativo) => {
      void qc.invalidateQueries({ queryKey: ["configuracao-projetos"] });
      toast.success(ativo ? "Acompanhamento ligado" : "Acompanhamento desligado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <section className="panel space-y-4 p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <Label htmlFor="acomp-projetos" className="text-sm font-semibold">
            Acompanhamento semanal de status
          </Label>
          <p className="text-xs text-muted-foreground">
            Pede um registro de andamento por semana em cada projeto. Desligado, somem o card de
            Acompanhamento, os alertas de projeto sem atualização, a cobrança na Visão diretoria, o
            item no Instrutor de cronograma e os lembretes por e-mail aos gerentes. Os registros já
            feitos ficam guardados.
          </p>
        </div>
        <Switch
          id="acomp-projetos"
          checked={acompanhamento}
          disabled={!isAdmin || carregando || salvar.isPending}
          onCheckedChange={(v) => salvar.mutate(v)}
        />
      </div>
      {!isAdmin ? (
        <p className="text-xs text-muted-foreground">Só administradores alteram esta opção.</p>
      ) : null}
    </section>
  );
}
