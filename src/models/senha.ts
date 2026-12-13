/**
 * Regras de senha forte. As mesmas na tela (lista que vai ficando verde)
 * e no servidor (que recusa a senha fora da regra).
 */
export interface RegraSenha {
  chave: string;
  texto: string;
  ok: boolean;
}

export const TAMANHO_MINIMO_SENHA = 10;

export function regrasSenha(senha: string, email = ""): RegraSenha[] {
  const usuario = email.split("@")[0]?.toLowerCase() ?? "";
  return [
    {
      chave: "tamanho",
      texto: `Ao menos ${TAMANHO_MINIMO_SENHA} caracteres`,
      ok: senha.length >= TAMANHO_MINIMO_SENHA,
    },
    { chave: "maiuscula", texto: "Uma letra maiúscula", ok: /[A-ZÀ-Ý]/.test(senha) },
    { chave: "minuscula", texto: "Uma letra minúscula", ok: /[a-zß-ÿ]/.test(senha) },
    { chave: "numero", texto: "Um número", ok: /\d/.test(senha) },
    { chave: "simbolo", texto: "Um símbolo (ex.: ! @ # $ %)", ok: /[^A-Za-zÀ-ÿ0-9\s]/.test(senha) },
    {
      chave: "email",
      texto: "Não conter o seu e-mail",
      ok: usuario.length < 4 || !senha.toLowerCase().includes(usuario),
    },
  ];
}

export function senhaForte(senha: string, email = ""): boolean {
  return regrasSenha(senha, email).every((r) => r.ok);
}

export const MENSAGEM_SENHA_FRACA =
  "Senha fraca. Use ao menos 10 caracteres, com letra maiúscula, minúscula, número e símbolo.";
