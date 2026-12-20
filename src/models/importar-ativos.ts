import {
  STATUS_ATIVO,
  STATUS_ATIVO_LABEL,
  TIPOS_ATIVO,
  TIPO_ATIVO_LABEL,
  type StatusAtivo,
  type TipoAtivo,
} from "@/models/ativos";

/**
 * Leitura da planilha de ativos (CSV salvo pelo Excel ou Google Sheets).
 * Aceita ";" ou "," como separador, aspas, datas dd/mm/aaaa ou aaaa-mm-dd
 * e valores como 1.234,56. Só lê: quem valida de verdade é o servidor.
 */

export const COLUNAS_MODELO = [
  "Nome",
  "Tipo",
  "Status",
  "Categoria",
  "Fabricante",
  "Modelo",
  "Número de série",
  "Patrimônio",
  "E-mail do responsável",
  "Departamento",
  "Localidade",
  "Sistema",
  "Fornecedor",
  "Data de aquisição",
  "Valor de aquisição",
  "Garantia até",
  "Vencimento",
  "Quantidade de licenças",
  "Observações",
] as const;

export const MODELO_CSV =
  COLUNAS_MODELO.join(";") +
  "\n" +
  [
    "Notebook Dell Latitude 5440",
    "Hardware",
    "Em uso",
    "Notebook",
    "Dell",
    "Latitude 5440",
    "ABC1234",
    "PAT-0001",
    "ana@empresa.com.br",
    "TI",
    "Matriz",
    "",
    "Dell",
    "15/03/2025",
    "6.500,00",
    "15/03/2028",
    "",
    "",
    "",
  ].join(";") +
  "\n" +
  [
    "Microsoft 365 Business",
    "Licença",
    "Em uso",
    "Produtividade",
    "Microsoft",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "Microsoft",
    "01/01/2026",
    "",
    "",
    "31/12/2026",
    "25",
    "",
  ].join(";") +
  "\n";

const CAMPO: Record<string, string> = {
  nome: "nome",
  tipo: "tipo",
  status: "status",
  situacao: "status",
  categoria: "categoria",
  fabricante: "fabricante",
  modelo: "modelo",
  numerodeserie: "numeroSerie",
  serie: "numeroSerie",
  patrimonio: "patrimonio",
  emaildoresponsavel: "responsavelEmail",
  responsavel: "responsavelEmail",
  departamento: "departamento",
  localidade: "localidade",
  local: "localidade",
  sistema: "sistema",
  fornecedor: "fornecedor",
  datadeaquisicao: "dataAquisicao",
  aquisicao: "dataAquisicao",
  valordeaquisicao: "valorAquisicao",
  valor: "valorAquisicao",
  garantiaate: "garantiaAte",
  garantia: "garantiaAte",
  vencimento: "vencimento",
  quantidadedelicencas: "quantidadeLicencas",
  licencas: "quantidadeLicencas",
  observacoes: "observacoes",
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

function quebrar(linha: string, sep: string): string[] {
  const out: string[] = [];
  let atual = "";
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (aspas) {
      if (c === '"' && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else if (c === '"') aspas = false;
      else atual += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) {
      out.push(atual);
      atual = "";
    } else atual += c;
  }
  out.push(atual);
  return out.map((v) => v.trim());
}

function data(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (br) return `${br[3]}-${br[2]!.padStart(2, "0")}-${br[1]!.padStart(2, "0")}`;
  return t; // aaaa-mm-dd ou inválida: o servidor avisa
}

function numero(v: string): number | null {
  const t = v.trim().replace(/^R\$\s*/i, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

const TIPO_POR_ROTULO = new Map<string, TipoAtivo>(
  TIPOS_ATIVO.flatMap((t) => [
    [norm(t), t],
    [norm(TIPO_ATIVO_LABEL[t]), t],
  ]),
);
TIPO_POR_ROTULO.set("nuvem", "nuvem");

const STATUS_POR_ROTULO = new Map<string, StatusAtivo>(
  STATUS_ATIVO.flatMap((s) => [
    [norm(s), s],
    [norm(STATUS_ATIVO_LABEL[s]), s],
  ]),
);
STATUS_POR_ROTULO.set("estoque", "estoque");
STATUS_POR_ROTULO.set("manutencao", "manutencao");

export interface LeituraAtivos {
  linhas: Record<string, unknown>[];
  erros: string[];
}

export function lerCsvAtivos(texto: string): LeituraAtivos {
  const limpo = texto.replace(/^\uFEFF/, "");
  if (limpo.includes("\u0000")) {
    return { linhas: [], erros: ["O arquivo não é CSV. No Excel: Salvar como › CSV."] };
  }
  const brutas = limpo.split(/\r?\n/).filter((l) => l.trim() !== "");
  const cab = brutas[0];
  if (!cab) return { linhas: [], erros: ["O arquivo está vazio."] };
  const sep = (cab.match(/;/g)?.length ?? 0) >= (cab.match(/,/g)?.length ?? 0) ? ";" : ",";
  const campos = quebrar(cab, sep).map((c) => CAMPO[norm(c)] ?? null);
  if (!campos.includes("nome") || !campos.includes("tipo")) {
    return { linhas: [], erros: ['A planilha precisa das colunas "Nome" e "Tipo". Use o modelo.'] };
  }
  const erros: string[] = [];
  const linhas: Record<string, unknown>[] = [];
  brutas.slice(1).forEach((l, i) => {
    const v = quebrar(l, sep);
    const r: Record<string, unknown> = {};
    campos.forEach((c, j) => {
      if (!c) return;
      const bruto = v[j] ?? "";
      if (c === "dataAquisicao" || c === "garantiaAte" || c === "vencimento") r[c] = data(bruto);
      else if (c === "valorAquisicao") r[c] = numero(bruto);
      else if (c === "quantidadeLicencas") {
        const n = numero(bruto);
        r[c] = n === null ? null : Math.round(n);
      } else r[c] = bruto || null;
    });
    const tipo = TIPO_POR_ROTULO.get(norm(String(r["tipo"] ?? "")));
    if (!tipo) {
      erros.push(`Linha ${i + 2}: tipo "${String(r["tipo"] ?? "")}" desconhecido.`);
      return;
    }
    r["tipo"] = tipo;
    r["status"] = r["status"]
      ? (STATUS_POR_ROTULO.get(norm(String(r["status"]))) ?? "em_uso")
      : "em_uso";
    linhas.push(r);
  });
  if (linhas.length > 2000) return { linhas: [], erros: ["No máximo 2.000 ativos por arquivo."] };
  return { linhas, erros };
}
