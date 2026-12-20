/**
 * Busca de artigos publicados que podem resolver um problema descrito.
 * SOMENTE SERVIDOR. Sem IA (custo zero): pontua palavras do texto no
 * título, no resumo e no conteúdo. Usa o cliente da sessão, então cada
 * pessoa só vê os artigos da própria empresa.
 */

const VAZIAS = new Set(
  (
    "a o e de da do das dos em no na nos nas um uma uns umas para pra por com sem que se ao aos " +
    "meu minha meus minhas seu sua nao não esta está estao estão esta tá ta foi ser ter tem " +
    "consigo consegue conseguir hoje ontem agora ainda mais muito pouco como quando onde porque " +
    "problema erro ajuda favor preciso quero estou fica ficou sistema"
  ).split(" "),
);

function normalizar(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function palavrasChave(texto: string): string[] {
  return [
    ...new Set(
      normalizar(texto)
        .split(/[^a-z0-9]+/)
        .filter((p) => p.length >= 3 && !VAZIAS.has(p)),
    ),
  ].slice(0, 20);
}

export interface ArtigoSugerido {
  id: string;
  titulo: string;
  resumo: string;
  conteudo: string;
  pontos: number;
}

export async function sugerirArtigos(texto: string, limite = 3): Promise<ArtigoSugerido[]> {
  const palavras = palavrasChave(texto);
  if (palavras.length === 0) return [];
  const { listarArtigos } = await import("@/repositories/artigos.repo");
  return (
    (await listarArtigos())
      .filter((a) => a.status === "publicado")
      .map((a) => {
        const titulo = normalizar(a.titulo);
        const resumo = normalizar(a.resumo ?? "");
        const conteudo = normalizar(a.conteudo);
        let pontos = 0;
        for (const p of palavras) {
          if (titulo.includes(p)) pontos += 3;
          if (resumo.includes(p)) pontos += 2;
          if (conteudo.includes(p)) pontos += 1;
        }
        return {
          id: a.id,
          titulo: a.titulo,
          resumo: a.resumo ?? a.conteudo.slice(0, 240),
          conteudo: a.conteudo.slice(0, 4000),
          pontos,
        };
      })
      // Exige mais de uma ocorrência fraca: evita sugerir artigo por uma palavra solta.
      .filter((a) => a.pontos >= 3)
      .sort((x, y) => y.pontos - x.pontos)
      .slice(0, limite)
  );
}
