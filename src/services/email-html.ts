/**
 * Versão HTML dos e-mails do BeagleOne, montada a partir do texto.
 *
 * Os avisos são escritos em texto simples (que continua indo junto, para
 * leitores que não mostram HTML). Aqui o texto ganha o visual da marca:
 *
 *   - parágrafos separados por linha em branco;
 *   - linhas que começam com "• " viram lista;
 *   - uma linha que é só um link do app vira botão (o rótulo depende do
 *     destino: criar senha, entrar, abrir chamado...);
 *   - o trecho depois de "—" vira o rodapé.
 *
 * Tabelas e estilos em linha: é o que os leitores de e-mail (Outlook,
 * Gmail) mostram de forma igual.
 */

const COR = {
  marca: "#13877F",
  marcaEscura: "#0B5C56",
  texto: "#0E1726",
  apagado: "#4A5568",
  fundo: "#F6F7F4",
  cartao: "#FFFFFF",
  borda: "#D3DAD6",
};

const FONTE = "Arial, Helvetica, sans-serif";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Links e e-mails soltos no meio do texto. */
function linkar(s: string): string {
  return esc(s)
    .replace(
      /(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g,
      `<a href="$1" style="color:${COR.marca};text-decoration:underline">$1</a>`,
    )
    .replace(
      /(^|[\s(])([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g,
      `$1<a href="mailto:$2" style="color:${COR.marca};text-decoration:underline">$2</a>`,
    );
}

function rotuloDoBotao(url: string): string {
  if (url.includes("/auth/confirm")) return "Criar minha senha e entrar";
  if (url.includes("/login")) return "Entrar no BeagleOne";
  if (url.includes("/chamados")) return "Abrir o chamado";
  if (url.includes("/mudancas")) return "Abrir a mudança";
  if (url.includes("/problemas")) return "Abrir o problema";
  if (url.includes("/ativos")) return "Abrir o ativo";
  if (url.includes("/avaliar")) return "Avaliar o atendimento";
  if (url.includes("/projetos")) return "Abrir o projeto";
  return "Abrir no BeagleOne";
}

function botao(url: string): string {
  const href = esc(url);
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px">` +
    `<tr><td style="border-radius:8px;background:${COR.marca}">` +
    `<a href="${href}" style="display:inline-block;padding:13px 24px;font-family:${FONTE};` +
    `font-size:15px;font-weight:bold;color:#FFFFFF;text-decoration:none;border-radius:8px">` +
    `${esc(rotuloDoBotao(url))}</a></td></tr></table>` +
    `<p style="margin:0 0 20px;font-family:${FONTE};font-size:12px;line-height:18px;color:${COR.apagado}">` +
    `Se o botão não abrir, copie este endereço no navegador:<br>` +
    `<a href="${href}" style="color:${COR.marca};word-break:break-all">${esc(url)}</a></p>`
  );
}

const P = `margin:0 0 16px;font-family:${FONTE};font-size:15px;line-height:23px;color:${COR.texto}`;

function bloco(paragrafo: string, primeiro: boolean): string {
  const linhas = paragrafo.split("\n");

  // Só um link: botão.
  if (linhas.length === 1 && /^https?:\/\/\S+$/.test(linhas[0]!.trim())) {
    return botao(linhas[0]!.trim());
  }

  // Texto + link na última linha ("Crie sua senha:\nhttps://..."): texto e botão.
  const ultima = linhas[linhas.length - 1]!.trim();
  if (linhas.length > 1 && /^https?:\/\/\S+$/.test(ultima)) {
    return bloco(linhas.slice(0, -1).join("\n"), primeiro) + botao(ultima);
  }

  // Lista com "• ", com ou sem frase antes ("Primeiros passos:\n• ...").
  const primeiraLista = linhas.findIndex((l) => l.trim().startsWith("• "));
  if (primeiraLista > 0 && linhas.slice(primeiraLista).every((l) => l.trim().startsWith("• "))) {
    return (
      bloco(linhas.slice(0, primeiraLista).join("\n"), primeiro) +
      bloco(linhas.slice(primeiraLista).join("\n"), false)
    );
  }
  if (linhas.every((l) => l.trim().startsWith("• ") || l.trim() === "")) {
    const itens = linhas
      .filter((l) => l.trim())
      .map(
        (l) =>
          `<li style="margin:0 0 6px;font-family:${FONTE};font-size:15px;line-height:22px;color:${COR.texto}">` +
          `${linkar(l.trim().slice(2))}</li>`,
      )
      .join("");
    return `<ul style="margin:0 0 16px;padding-left:20px">${itens}</ul>`;
  }

  // Primeiro parágrafo curto ("Olá, Fulano!"): saudação em destaque.
  if (primeiro && linhas.length === 1 && paragrafo.length <= 80) {
    return (
      `<p style="margin:0 0 16px;font-family:${FONTE};font-size:20px;line-height:28px;` +
      `font-weight:bold;color:${COR.texto}">${linkar(paragrafo)}</p>`
    );
  }

  return `<p style="${P}">${linhas.map(linkar).join("<br>")}</p>`;
}

export function textoParaHtml(assunto: string, texto: string): string {
  const [corpo = "", rodape = ""] = texto.split(/\n\s*—\s*\n/);
  const paragrafos = corpo
    .trim()
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const conteudo = paragrafos.map((p, i) => bloco(p, i === 0)).join("");
  const rodapeHtml = rodape.trim()
    ? rodape
        .trim()
        .split("\n")
        .map((l) => linkar(l))
        .join("<br>")
    : "BeagleOne";

  return (
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><title>${esc(assunto)}</title></head>` +
    `<body style="margin:0;padding:0;background:${COR.fundo}">` +
    // Prévia na lista de e-mails: o começo do texto, não o "BeagleOne" do topo.
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0">` +
    `${esc(corpo.trim().replace(/\s+/g, " ").slice(0, 140))}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COR.fundo}">` +
    `<tr><td align="center" style="padding:32px 16px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">` +
    // Marca
    `<tr><td style="padding:0 4px 16px;font-family:${FONTE};font-size:22px;font-weight:bold;letter-spacing:-0.3px">` +
    `<span style="color:${COR.texto}">Beagle</span><span style="color:${COR.marca}">One</span></td></tr>` +
    // Cartão
    `<tr><td style="background:${COR.cartao};border:1px solid ${COR.borda};border-radius:12px;` +
    `border-top:4px solid ${COR.marca};padding:32px 32px 16px">${conteudo}</td></tr>` +
    // Rodapé
    `<tr><td style="padding:16px 4px 0;font-family:${FONTE};font-size:12px;line-height:18px;color:${COR.apagado}">` +
    `${rodapeHtml}<br>BFA Digital · beagleone.com.br</td></tr>` +
    `</table></td></tr></table></body></html>`
  );
}
