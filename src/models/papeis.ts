/**
 * Papel exibido nas listas de usuários (Administração › Usuários e
 * Plataforma › Usuários da empresa). Vem do cargo do perfil de acesso;
 * perfil criado pela empresa (sem cargo) aparece como o próprio nome.
 */
export type Papel =
  "admin_ti" | "gp" | "analista_ti" | "analista" | "diretoria" | "usuario" | "outro" | "sem";

export interface DadosPapel {
  cargo: string | null;
  area: string | null;
  /** Nome do perfil de acesso (null = sem perfil). */
  perfil: string | null;
  /** Perfil do sistema (Usuário final etc.) ou criado pela empresa. */
  perfilDoSistema?: boolean;
}

export function papelDe(d: DadosPapel): Papel {
  if (d.cargo === "administrador") return "admin_ti";
  if (d.cargo === "gerente_projetos") return "gp";
  if (d.cargo === "diretoria") return "diretoria";
  // Analista fora da TI é o perfil "Usuário final" (perfil_do_cargo no banco).
  if (d.cargo === "analista") return d.area === "ti" ? "analista_ti" : "usuario";
  if (!d.perfil) return "sem";
  if (d.perfilDoSistema === false) return "outro";
  return "usuario";
}

export const PAPEIS: Record<Papel, { label: string; classe: string }> = {
  admin_ti: { label: "Administrador de TI", classe: "border-primary/40 text-primary" },
  gp: { label: "Gerente de projetos", classe: "border-violet-500/40 text-violet-600" },
  analista_ti: { label: "Analista de TI", classe: "border-sky-500/40 text-sky-600" },
  analista: { label: "Analista", classe: "border-sky-500/40 text-sky-600" },
  diretoria: { label: "Diretoria", classe: "border-amber-500/40 text-amber-600" },
  usuario: { label: "Usuário final", classe: "text-muted-foreground" },
  outro: { label: "Perfil próprio", classe: "border-teal-500/40 text-teal-600" },
  sem: { label: "Sem perfil", classe: "border-warning/40 text-warning" },
};

/** Rótulo: o nome do perfil quando é um perfil criado pela empresa. */
export function rotuloPapel(d: DadosPapel): string {
  const p = papelDe(d);
  return p === "outro" && d.perfil ? d.perfil : PAPEIS[p].label;
}

export type FiltroPapel =
  "todos" | "gp" | "analistas" | "diretoria" | "admin_ti" | "usuarios" | "sem";

export const FILTROS_PAPEL: { valor: FiltroPapel; label: string; aceita: (p: Papel) => boolean }[] =
  [
    { valor: "todos", label: "Todos os papéis", aceita: () => true },
    { valor: "admin_ti", label: "Administradores de TI", aceita: (p) => p === "admin_ti" },
    { valor: "gp", label: "GPs", aceita: (p) => p === "gp" },
    {
      valor: "analistas",
      label: "Analistas",
      aceita: (p) => p === "analista" || p === "analista_ti",
    },
    { valor: "diretoria", label: "Diretoria", aceita: (p) => p === "diretoria" },
    {
      valor: "usuarios",
      label: "Usuários finais",
      aceita: (p) => p === "usuario" || p === "outro",
    },
    { valor: "sem", label: "Sem perfil", aceita: (p) => p === "sem" },
  ];
