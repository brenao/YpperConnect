import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, FileUp, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { importarCronogramaFn } from "@/services/projetos.functions";
import { lerCsvCronograma, MODELO_CSV, type LeituraCsv } from "@/services/importar-cronograma";
import { msProjectParaCsv, pareceMsProject } from "@/services/importar-msproject";
import { cn } from "@/lib/utils";
import { sessaoFn } from "@/services/sessao.functions";

/**
 * Traz um cronograma de fora, em CSV.
 *
 * O caso que motivou: a pessoa pede o cronograma a uma IA e precisa
 * passá-lo para cá sem redigitar trinta linhas. Também serve para quem
 * já mantinha o plano numa planilha.
 *
 * O arquivo é lido e conferido aqui, antes de qualquer gravação, e a
 * pré-visualização mostra a árvore montada — é a única forma de a pessoa
 * perceber que a coluna Nivel ficou errada antes de o cronograma entrar
 * torto. O servidor lê o mesmo arquivo de novo: a conferência da tela é
 * conveniência, não autorização.
 */
export function DialogoImportarCsv({
  projetoId,
  temTarefas,
}: {
  projetoId: string;
  /** Decide se a opção de substituir aparece: sem cronograma, não há o que substituir. */
  temTarefas: boolean;
}) {
  const qc = useQueryClient();
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: () => sessaoFn() });
  const pro = sessao.data?.plano?.nivel === "pro";
  const [aberto, setAberto] = useState(false);
  const [nomeArquivo, setNomeArquivo] = useState<string | null>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [leitura, setLeitura] = useState<LeituraCsv | null>(null);
  const [substituir, setSubstituir] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  function limpar() {
    setNomeArquivo(null);
    setCsv(null);
    setLeitura(null);
    setSubstituir(false);
    if (entrada.current) entrada.current.value = "";
  }

  const importar = useMutation({
    mutationFn: () =>
      importarCronogramaFn({
        data: { projetoId, csv: csv ?? "", substituir },
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["projeto", projetoId] });
      qc.invalidateQueries({ queryKey: ["projetos"] });
      toast.success(`${r.criadas} tarefa(s) importada(s)`, {
        description: r.avisos.length > 0 ? r.avisos.join(" ") : undefined,
      });
      setAberto(false);
      limpar();
    },
    onError: (e: Error) => toast.error("Não foi possível importar", { description: e.message }),
  });

  /**
   * Lê o arquivo como texto.
   *
   * UTF-8 primeiro e, se o resultado tiver o caractere de substituição,
   * relê como Windows-1252: é o que o Excel brasileiro grava por padrão,
   * e sem isto todo acento voltaria trocado — o que a pessoa leria como
   * "o sistema estragou meu arquivo".
   */
  async function receber(file: File | undefined) {
    if (!file) return;

    const buffer = await file.arrayBuffer();
    let texto = new TextDecoder("utf-8").decode(buffer);
    if (texto.includes("\uFFFD")) {
      try {
        texto = new TextDecoder("windows-1252").decode(buffer);
      } catch {
        // Navegador sem esse decodificador: segue com o que deu.
      }
    }

    setNomeArquivo(file.name);

    // .mpp é binário: o Project precisa salvar como XML antes.
    if (/\.mpp$/i.test(file.name)) {
      setCsv(null);
      setLeitura({
        linhas: [],
        erros: [
          {
            linha: null,
            mensagem:
              "O arquivo .mpp não pode ser lido direto. No MS Project, use Arquivo › Salvar como › XML e importe o arquivo .xml.",
          },
        ],
        avisos: [],
      });
      return;
    }

    // XML do MS Project vira o mesmo CSV: mesma conferência, mesma gravação.
    if (pareceMsProject(file.name, texto)) {
      if (!pro) {
        setCsv(null);
        setLeitura({
          linhas: [],
          erros: [
            {
              linha: null,
              mensagem:
                "A importação do MS Project faz parte do plano Pro. No Essencial, importe o cronograma em CSV.",
            },
          ],
          avisos: [],
        });
        return;
      }
      const r = msProjectParaCsv(texto);
      if (!r.csv) {
        setCsv(null);
        setLeitura({
          linhas: [],
          erros: [{ linha: null, mensagem: r.erro ?? "Arquivo inválido." }],
          avisos: [],
        });
        return;
      }
      const leituraCsv = lerCsvCronograma(r.csv);
      setCsv(r.csv);
      setLeitura({ ...leituraCsv, avisos: [...r.avisos, ...leituraCsv.avisos] });
      return;
    }

    setCsv(texto);
    setLeitura(lerCsvCronograma(texto));
  }

  function baixarModelo() {
    const url = URL.createObjectURL(new Blob([MODELO_CSV], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "modelo-cronograma.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const erros = leitura?.erros ?? [];
  const podeImportar = leitura !== null && erros.length === 0 && leitura.linhas.length > 0;

  return (
    <Dialog
      open={aberto}
      onOpenChange={(v) => {
        setAberto(v);
        if (!v) limpar();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Upload className="size-4" /> Importar cronograma
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar cronograma</DialogTitle>
          <DialogDescription>
            Um CSV com uma tarefa por linha ou o XML do MS Project (Arquivo › Salvar como › XML). No
            CSV, a coluna <strong>Nivel</strong> monta a hierarquia: nível 2 vira subtarefa da
            última linha de nível 1 acima dela.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          {/* Área de soltar. O clique abre o seletor, porque arrastar não
              é um gesto que todo mundo tenta. */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setArrastando(true);
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={(e) => {
              e.preventDefault();
              setArrastando(false);
              void receber(e.dataTransfer.files[0]);
            }}
            onClick={() => entrada.current?.click()}
            className={cn(
              "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition-colors",
              arrastando ? "border-primary bg-primary/5" : "border-border hover:border-primary/50",
            )}
          >
            <FileUp className="size-6 text-muted-foreground" />
            {nomeArquivo ? (
              <>
                <p className="text-sm font-medium">{nomeArquivo}</p>
                <p className="text-xs text-muted-foreground">
                  Clique ou arraste outro arquivo para trocar.
                </p>
              </>
            ) : (
              <>
                <p className="text-sm">Arraste o arquivo aqui ou clique para escolher</p>
                <p className="text-xs text-muted-foreground">Arquivo .csv ou .xml do MS Project</p>
              </>
            )}
            <input
              ref={entrada}
              type="file"
              accept=".csv,text/csv,.xml,text/xml,application/xml,.mpp"
              className="hidden"
              onChange={(e) => void receber(e.target.files?.[0])}
            />
          </div>

          <button
            type="button"
            onClick={baixarModelo}
            className="inline-flex items-center gap-1.5 self-start text-xs text-primary hover:underline"
          >
            <Download className="size-3.5" /> Baixar modelo preenchido
          </button>

          {/* Erro primeiro, e a pré-visualização some: oferecer o botão de
              importar ao lado de uma lista de erros confunde sobre o que
              vai acontecer. */}
          {erros.length > 0 ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3">
              <p className="flex items-center gap-1.5 text-sm font-medium text-destructive">
                <AlertTriangle className="size-4" />
                {erros.length === 1
                  ? "Um problema impede a importação"
                  : `${erros.length} problemas`}
              </p>
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                {erros.slice(0, 12).map((e, i) => (
                  <li key={i}>
                    {e.linha !== null ? <strong>Linha {e.linha}: </strong> : null}
                    {e.mensagem}
                  </li>
                ))}
                {erros.length > 12 ? <li>e mais {erros.length - 12}...</li> : null}
              </ul>
            </div>
          ) : leitura !== null ? (
            <>
              <div>
                <p className="text-sm font-medium">
                  {leitura.linhas.length} tarefa(s) prontas para importar
                </p>
                {leitura.avisos.map((a, i) => (
                  <p key={i} className="mt-1 text-xs text-warning">
                    {a}
                  </p>
                ))}
              </div>

              {/* A árvore indentada é a conferência que importa: é nela
                  que se vê a coluna Nivel errada antes de gravar. */}
              <ul className="max-h-56 space-y-0.5 overflow-y-auto rounded-md border border-border p-2 text-sm">
                {leitura.linhas.map((l) => (
                  <li
                    key={l.linha}
                    className="flex items-baseline gap-2 truncate"
                    style={{ paddingLeft: `${(l.nivel - 1) * 16}px` }}
                  >
                    <span className="w-6 shrink-0 text-right font-mono text-xs text-muted-foreground">
                      {l.linha}
                    </span>
                    <span className="truncate">{l.nome}</span>
                    {l.duracao !== null ? (
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        {l.duracao}
                        {l.unidade === "dias" ? "d" : "h"}
                      </span>
                    ) : null}
                    {l.responsaveis.length > 0 ? (
                      <span className="truncate text-xs text-muted-foreground">
                        {l.responsaveis.join(", ")}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>

              {temTarefas ? (
                <label
                  htmlFor="substituir-cronograma"
                  className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-3"
                >
                  <Switch
                    id="substituir-cronograma"
                    checked={substituir}
                    onCheckedChange={setSubstituir}
                  />
                  <span className="text-sm">
                    Substituir o cronograma atual
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {substituir
                        ? "As tarefas de hoje saem do cronograma, com o progresso lançado nelas. As baselines continuam guardadas."
                        : "Desligado, as tarefas importadas entram no fim do cronograma existente."}
                    </span>
                  </span>
                </label>
              ) : null}
            </>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setAberto(false)} disabled={importar.isPending}>
            Cancelar
          </Button>
          <Button
            disabled={!podeImportar || importar.isPending}
            onClick={() => importar.mutate()}
            className={cn(substituir ? "bg-destructive hover:bg-destructive/90" : "")}
          >
            {importar.isPending ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" /> Importando...
              </>
            ) : substituir ? (
              "Substituir cronograma"
            ) : (
              "Importar"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
