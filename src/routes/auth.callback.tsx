import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import logo from "@/assets/beagleone-logo.webp";
import { concluirLoginExternoFn } from "@/services/sessao.functions";

/**
 * Volta do login com a Microsoft.
 *
 * A Microsoft devolve ao Supabase, que redireciona para cá com `code`
 * (deu certo) ou `error_description` (a pessoa cancelou, a conta foi
 * recusada...). Tudo no beforeLoad: a página só aparece se houver erro.
 */
export const Route = createFileRoute("/auth/callback")({
  head: () => ({ meta: [{ title: "Entrando · BeagleOne" }] }),
  validateSearch: (s: Record<string, unknown>): { code: string; erro: string } => ({
    code: typeof s["code"] === "string" ? s["code"] : "",
    erro: typeof s["error_description"] === "string" ? s["error_description"] : "",
  }),
  beforeLoad: async ({ search }) => {
    if (search.erro) return { erro: traduzir(search.erro) };
    if (!search.code) return { erro: "Login incompleto. Tente de novo." };
    const r = await concluirLoginExternoFn({ data: { code: search.code } });
    if (r.erro) return { erro: r.erro };
    throw redirect({ to: "/" });
  },
  component: VoltaDoLogin,
});

function traduzir(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes("signups not allowed") || m.includes("signup"))
    return "Esta conta Microsoft não tem acesso ao BeagleOne. Peça ao administrador da sua empresa um convite para o seu e-mail.";
  if (m.includes("email") && m.includes("provider"))
    return "A Microsoft não informou o e-mail da conta. Tente com a conta de trabalho da sua empresa.";
  if (m.includes("access_denied") || m.includes("cancel"))
    return "O login com a Microsoft foi cancelado.";
  return msg;
}

function VoltaDoLogin() {
  const { erro } = Route.useRouteContext();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm text-center">
        <img
          src={logo}
          alt="BeagleOne"
          width={384}
          height={384}
          className="mx-auto mb-8 h-24 w-auto"
        />
        <div className="rounded-lg border border-border bg-card p-6">
          <h1 className="text-lg font-semibold">Não foi possível entrar</h1>
          <p className="mt-2 text-sm text-muted-foreground">{erro}</p>
          <Link to="/login" className="mt-6 inline-block text-sm text-primary hover:underline">
            Voltar para o login
          </Link>
        </div>
      </div>
    </div>
  );
}
