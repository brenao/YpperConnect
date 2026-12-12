import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import logo from "@/assets/beagleone-logo.webp";

/**
 * Política de segurança pública. Só o que o sistema faz de fato: nada de
 * certificação, auditoria ou garantia que não exista.
 */
export const Route = createFileRoute("/politica-seguranca")({
  head: () => ({
    meta: [
      { title: "Segurança · BeagleOne" },
      {
        name: "description",
        content:
          "Como o BeagleOne protege os dados das empresas: isolamento por empresa no banco, verificação em duas etapas, chaves de API, webhooks assinados e como relatar uma vulnerabilidade.",
      },
    ],
  }),
  component: Seguranca,
});

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">{titulo}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

function Seguranca() {
  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <article className="mx-auto w-full max-w-2xl space-y-8">
        <div className="flex items-center justify-between">
          <img src={logo} alt="BeagleOne" width={384} height={384} className="h-14 w-auto" />
          <Link to="/status" className="text-xs text-muted-foreground hover:underline">
            Status do sistema
          </Link>
        </div>
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold">Segurança no BeagleOne</h1>
          <p className="text-sm text-muted-foreground">
            Como protegemos os dados das empresas que usam o BeagleOne e como falar com a gente
            sobre segurança. Atualizado em dezembro de 2026.
          </p>
        </header>

        <Bloco titulo="Onde os dados ficam">
          <p>
            A aplicação roda na Vercel. O banco de dados e a autenticação ficam no Supabase, em
            servidores da AWS na região de São Paulo. Todo o acesso é feito por HTTPS.
          </p>
        </Bloco>

        <Bloco titulo="Uma empresa não vê os dados da outra">
          <p>
            O isolamento entre empresas é feito no próprio banco de dados, com regras de acesso por
            linha (row level security): toda consulta é filtrada pela empresa e pelo perfil de quem
            está logado, mesmo que a tela peça mais do que deveria.
          </p>
          <p>
            Essas regras são verificadas por testes automáticos que rodam a cada nova versão,
            tentando, por exemplo, ler e alterar dados de outra empresa com usuários de verdade.
          </p>
        </Bloco>

        <Bloco titulo="Acesso das pessoas">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Senhas são guardadas pelo serviço de autenticação apenas como hash, nunca em texto.
            </li>
            <li>
              Verificação em duas etapas com aplicativo autenticador; a empresa pode exigir de todos
              os usuários.
            </li>
            <li>Login com a conta Microsoft da empresa, para quem prefere.</li>
            <li>
              Perfis de acesso definem o que cada pessoa vê e faz; o administrador da empresa
              controla quem entra.
            </li>
            <li>
              Exclusões são lógicas e as alterações em cadastros importantes ficam registradas em
              auditoria.
            </li>
          </ul>
        </Bloco>

        <Bloco titulo="Integrações">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Chaves de API aparecem uma única vez; no banco fica só o hash. Cada chave tem
              permissões próprias, pode ser revogada a qualquer momento e tem limite de chamadas por
              minuto.
            </li>
            <li>
              Webhooks só para endereços HTTPS, com assinatura HMAC-SHA256 em cada aviso para o
              sistema de destino confirmar a origem.
            </li>
            <li>E-mails enviados do domínio beagleone.com.br com SPF, DKIM e DMARC.</li>
          </ul>
        </Bloco>

        <Bloco titulo="Dados pessoais (LGPD)">
          <p>
            Dúvidas e pedidos sobre dados pessoais: encarregado pelo e-mail{" "}
            <a className="text-primary hover:underline" href="mailto:privacidade@beagleone.com.br">
              privacidade@beagleone.com.br
            </a>
            . A política de privacidade completa está em{" "}
            <a className="text-primary hover:underline" href="https://beagleone.com.br">
              beagleone.com.br
            </a>
            .
          </p>
        </Bloco>

        <Bloco titulo="Encontrou uma vulnerabilidade?">
          <p>
            Escreva para{" "}
            <a className="text-primary hover:underline" href="mailto:seguranca@beagleone.com.br">
              seguranca@beagleone.com.br
            </a>{" "}
            com a descrição e os passos para reproduzir. Pedimos que não acesse dados de outras
            pessoas, não degrade o serviço e nos dê tempo razoável para corrigir antes de divulgar.
            Respondemos a todo relato.
          </p>
        </Bloco>

        <p className="text-center text-[11px] text-muted-foreground">BeagleOne · BFA Digital</p>
      </article>
    </div>
  );
}
