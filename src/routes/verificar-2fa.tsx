import { createFileRoute, useRouter } from "@tanstack/react-router";
import { limparSessaoCache } from "@/lib/sessao-cache";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, ShieldCheck } from "lucide-react";
import logo from "@/assets/beagleone-logo.webp";
import { Button } from "@/components/ui/button";
import { CampoCodigo2fa } from "@/views/codigo-2fa";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  sairFn,
  usarCodigoRecuperacaoFn,
  verificarDuasEtapasFn,
} from "@/services/sessao.functions";

/** Segunda etapa do login: o código do aplicativo autenticador. */
export const Route = createFileRoute("/verificar-2fa")({
  head: () => ({ meta: [{ title: "Verificação em duas etapas · BeagleOne" }] }),
  component: Verificar2fa,
});

function Verificar2fa() {
  const router = useRouter();
  const qc = useQueryClient();
  const [codigo, setCodigo] = useState("");
  const [recuperando, setRecuperando] = useState(false);
  const [codigoRec, setCodigoRec] = useState("");

  const recuperar = useMutation({
    mutationFn: () => usarCodigoRecuperacaoFn({ data: { codigo: codigoRec } }),
    onSuccess: async () => {
      qc.clear();
      toast.success("Código de recuperação aceito", {
        description: "Cadastre o aplicativo autenticador de novo e gere novos códigos.",
      });
      await router.invalidate();
      await router.navigate({ to: "/minha-conta" });
    },
  });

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
              limparSessaoCache();
              await sairFn();
              qc.clear();
              await router.invalidate();
              await router.navigate({ to: "/login" });
            }}
          >
            Entrar com outra conta
          </button>
          {recuperando ? (
            <div className="space-y-2 border-t border-border pt-4 text-left">
              <p className="text-xs text-muted-foreground">
                Digite um dos códigos de recuperação que você guardou (ex.: ABCDE-23456). Cada
                código vale uma vez.
              </p>
              <Input
                value={codigoRec}
                onChange={(e) => setCodigoRec(e.target.value.toUpperCase())}
                placeholder="XXXXX-XXXXX"
                className="font-mono"
                autoComplete="one-time-code"
              />
              {recuperar.isError ? (
                <p className="text-xs text-destructive">{recuperar.error.message}</p>
              ) : null}
              <Button
                variant="outline"
                className="w-full"
                disabled={codigoRec.replace(/[^A-Z0-9]/g, "").length < 10 || recuperar.isPending}
                onClick={() => recuperar.mutate()}
              >
                {recuperar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                Entrar com código de recuperação
              </Button>
            </div>
          ) : (
            <button
              type="button"
              className="block w-full text-xs text-primary hover:underline"
              onClick={() => setRecuperando(true)}
            >
              Perdeu o celular? Usar código de recuperação
            </button>
          )}
          <p className="text-[11px] text-muted-foreground">
            Sem códigos de recuperação? Peça ao administrador da sua empresa para falar com o
            suporte do BeagleOne.
          </p>
        </div>
      </div>
    </div>
  );
}
