import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, ShieldCheck } from "lucide-react";
import logo from "@/assets/beagleone-logo.webp";
import { Button } from "@/components/ui/button";
import { CampoCodigo2fa } from "@/views/codigo-2fa";
import { sairFn, verificarDuasEtapasFn } from "@/services/sessao.functions";

/** Segunda etapa do login: o código do aplicativo autenticador. */
export const Route = createFileRoute("/verificar-2fa")({
  head: () => ({ meta: [{ title: "Verificação em duas etapas · BeagleOne" }] }),
  component: Verificar2fa,
});

function Verificar2fa() {
  const router = useRouter();
  const qc = useQueryClient();
  const [codigo, setCodigo] = useState("");

  const verificar = useMutation({
    mutationFn: (c: string) => verificarDuasEtapasFn({ data: { codigo: c } }),
    onSuccess: async () => {
      qc.clear();
      await router.invalidate();
      await router.navigate({ to: "/" });
    },
    onError: () => setCodigo(""),
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <img src={logo} alt="BeagleOne" width={384} height={384} className="h-24 w-auto" />
        </div>
        <div className="panel space-y-5 p-6 text-center">
          <ShieldCheck className="mx-auto size-8 text-primary" />
          <div className="space-y-1">
            <h1 className="text-lg font-semibold">Verificação em duas etapas</h1>
            <p className="text-sm text-muted-foreground">
              Abra o aplicativo autenticador no celular e digite o código do BeagleOne.
            </p>
          </div>
          <CampoCodigo2fa
            valor={codigo}
            onChange={setCodigo}
            onCompleto={(c) => verificar.mutate(c)}
            desabilitado={verificar.isPending}
          />
          {verificar.isError ? (
            <p className="text-xs text-destructive">{verificar.error.message}</p>
          ) : null}
          <Button
            className="w-full"
            disabled={codigo.length !== 6 || verificar.isPending}
            onClick={() => verificar.mutate(codigo)}
          >
            {verificar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Confirmar
          </Button>
          <button
            type="button"
            className="text-xs text-muted-foreground hover:underline"
            onClick={async () => {
              await sairFn();
              qc.clear();
              await router.invalidate();
              await router.navigate({ to: "/login" });
            }}
          >
            Entrar com outra conta
          </button>
          <p className="text-[11px] text-muted-foreground">
            Perdeu o celular? Peça ao administrador da sua empresa para falar com o suporte do
            BeagleOne.
          </p>
        </div>
      </div>
    </div>
  );
}
