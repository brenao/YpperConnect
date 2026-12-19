import { useQuery } from "@tanstack/react-query";
import { configuracaoProjetosFn } from "@/services/configuracao-projetos.functions";

/** Configuração dos projetos da empresa. Enquanto carrega, vale o padrão (ligado). */
export function useConfiguracaoProjetos() {
  const q = useQuery({
    queryKey: ["configuracao-projetos"],
    queryFn: () => configuracaoProjetosFn(),
    staleTime: 5 * 60_000,
  });
  return { acompanhamento: q.data?.acompanhamento ?? true, carregando: q.isPending };
}
