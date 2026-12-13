import { useState, type ComponentProps } from "react";
import { Check, Eye, EyeOff, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { regrasSenha } from "@/models/senha";

/** Campo de senha com o olho para mostrar o que foi digitado. */
export function CampoSenha({ className, ...props }: Omit<ComponentProps<typeof Input>, "type">) {
  const [visivel, setVisivel] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visivel ? "text" : "password"} className={cn("pr-11", className)} />
      <button
        type="button"
        onClick={() => setVisivel((v) => !v)}
        aria-label={visivel ? "Esconder senha" : "Mostrar senha"}
        aria-pressed={visivel}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
      >
        {visivel ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

/** Lista das regras que vai marcando o que a senha já cumpre. */
export function RegrasDaSenha({
  senha,
  confirmacao,
  email,
}: {
  senha: string;
  confirmacao: string;
  email?: string;
}) {
  const regras = [
    ...regrasSenha(senha, email),
    {
      chave: "confere",
      texto: "As duas senhas conferem",
      ok: senha !== "" && senha === confirmacao,
    },
  ];
  return (
    <ul className="space-y-1 text-xs" aria-live="polite">
      {regras.map((r) => (
        <li
          key={r.chave}
          className={cn(
            "flex items-center gap-1.5",
            r.ok ? "text-success" : "text-muted-foreground",
          )}
        >
          {r.ok ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <X className="size-3.5" aria-hidden />
          )}
          <span>
            {r.texto}
            <span className="sr-only">{r.ok ? " (cumprida)" : " (falta)"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
