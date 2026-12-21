/**
 * Guia de uso do BeagleOne: fonte da Central de ajuda (/ajuda) e da
 * ferramenta consultarGuia do Assistente. Texto curto, com o caminho de
 * menu de cada tela. Ao mudar uma tela, atualize o trecho aqui.
 */
export interface SecaoGuia {
  id: string;
  titulo: string;
  publico: "todos" | "ti" | "admin";
  palavras: string[];
  texto: string;
}

export const GUIA: SecaoGuia[] = [
  {
    id: "abrir-chamado",
    titulo: "Como abrir um chamado",
    publico: "todos",
    palavras: ["abrir", "chamado", "incidente", "requisicao", "solicitacao", "prioridade"],
    texto:
      "Clique em **Abrir chamado**, no alto da tela. Escolha o tipo:\n" +
      "- **Incidente**: algo parou ou está com erro.\n" +
      "- **Requisição de serviço**: pedido do catálogo (acesso, equipamento, instalação).\n" +
      "- **Demanda de melhoria** ou **Tarefa**.\n" +
      "Descreva o que aconteceu, desde quando e quantas pessoas foram afetadas. A prioridade sai do **impacto × urgência**. Enquanto você escreve, o sistema mostra artigos da base que podem resolver; se um deles resolver, clique em **Resolveu meu problema** e o chamado não é aberto.\n" +
      "Você também pode abrir pelo **Assistente IA**, conversando.",
  },
  {
    id: "acompanhar-chamado",
    titulo: "Acompanhar, confirmar e reabrir chamados",
    publico: "todos",
    palavras: ["acompanhar", "status", "fechar", "reabrir", "resolvido", "avaliar", "prazo", "sla"],
    texto:
      "Em **ITSM › Chamados** você vê os seus chamados e a situação de cada um (Novo, Em triagem, Em andamento, Aguardando terceiros, Resolvido, Fechado). O painel de SLA mostra os prazos de resposta e solução.\n" +
      "Quando a TI resolve, você **confirma e fecha** ou **reabre** contando o que ainda não funciona. Sem resposta em 3 dias úteis, o chamado fecha sozinho. Depois você pode **avaliar** o atendimento.",
  },
  {
    id: "assistente",
    titulo: "Assistente IA",
    publico: "todos",
    palavras: ["assistente", "ia", "inteligencia", "chat", "cota", "perguntar"],
    texto:
      "O **Assistente IA** (no alto do menu) ajuda a abrir chamados, consulta quantos chamados estão abertos, a situação de um chamado pelo código (ex.: INC-1024), sugere artigos da base e prepara **tarefas e riscos** de projetos para você confirmar num cartão.\n" +
      "Ele só fala do BeagleOne e da empresa em que você está conectado. A empresa tem uma **cota mensal de usos de IA**, que aparece em **Administração › Assinatura**.",
  },
  {
    id: "conhecimento",
    titulo: "Catálogo de serviços e Base de conhecimento",
    publico: "ti",
    palavras: ["catalogo", "servico", "base", "conhecimento", "artigo", "publicar", "faq"],
    texto:
      "**ITSM › Catálogo de serviços**: os serviços que a TI oferece, usados para classificar e direcionar os chamados.\n" +
      "**ITSM › Base de conhecimento**: artigos com soluções. Só artigos **publicados** aparecem como sugestão ao abrir chamado e no Assistente. A TI pode **gerar um artigo com IA** a partir de um tema e revisar antes de publicar.",
  },
  {
    id: "atender",
    titulo: "Atender chamados (equipe de TI)",
    publico: "ti",
    palavras: [
      "atender",
      "responsavel",
      "atribuir",
      "encerramento",
      "solucao",
      "analista",
      "triagem",
    ],
    texto:
      "No chamado, a TI define o **responsável**, atualiza o **status** e escreve a **descrição para encerramento** (solução, causa e orientação). O botão **Sugerir com IA** propõe esse texto com base no chamado, nos artigos e em chamados parecidos já resolvidos; revise antes de salvar.",
  },
  {
    id: "problemas-mudancas",
    titulo: "Problemas e Mudanças (plano Pro)",
    publico: "ti",
    palavras: ["problema", "causa", "raiz", "mudanca", "rfc", "cab", "aprovacao", "erro conhecido"],
    texto:
      "**ITSM › Problemas**: investigação da causa raiz de incidentes recorrentes. Todo problema precisa de **pelo menos 1 incidente** vinculado; registre contorno, solução definitiva e erro conhecido. Em **Chamados**, o painel **Incidentes com a mesma causa › Analisar com IA** agrupa incidentes abertos parecidos e cria o problema com um clique.\n" +
      "**ITSM › Mudanças**: toda mudança precisa de **pelo menos 1 vínculo** (incidente, problema ou demanda), pode afetar vários sistemas, recebe anexos nos planos de implantação, teste e retorno e passa por **aprovação por níveis**.",
  },
  {
    id: "ativos",
    titulo: "Ativos de TI / CMDB (plano Pro)",
    publico: "ti",
    palavras: ["ativo", "cmdb", "inventario", "equipamento", "licenca", "garantia"],
    texto:
      "**ITSM › Ativos**: inventário de equipamentos e softwares, vinculados a chamados e mudanças, com aviso de vencimento (garantia, contrato, licença).\n" +
      "- **Relações**: no detalhe do ativo, ligue um ao outro (depende de, hospeda, usa...). **Ver mapa** desenha as ligações e o aviso mostra o que para se o ativo parar.\n" +
      "- **Licenças em uso × compradas**: em licenças e softwares, aloque para pessoas ou equipamentos; o sistema não deixa passar do comprado.\n" +
      "- **Importar**: baixe o modelo, preencha no Excel e salve como CSV.",
  },
  {
    id: "projetos",
    titulo: "Projetos: cronograma, baseline, riscos e acompanhamento",
    publico: "todos",
    palavras: [
      "projeto",
      "cronograma",
      "tarefa",
      "baseline",
      "marco",
      "predecessora",
      "risco",
      "gantt",
      "kanban",
      "acompanhamento",
    ],
    texto:
      "Em **Projetos › Em andamento**, abra o projeto. Na aba **Cronograma**:\n" +
      "- **Nova tarefa**: informe o esforço (horas ou dias); o término é calculado. Defina **responsáveis**, **predecessoras** e marque **marcos**.\n" +
      "- **Gerar com IA**: descreva o projeto e a IA sugere fases, tarefas, esforço e marcos; você revisa e escolhe o que criar.\n" +
      "- **Salvar baseline**: foto do plano para comparar o andamento (quem gerencia o projeto).\n" +
      "- **Riscos**, **Pontos de atenção** e **Acompanhamento** (atualização semanal, se a empresa usar).\n" +
      "Abas **Gantt** e **Kanban** mostram o mesmo cronograma de outras formas. O **Instrutor de cronograma** avalia o plano e tem botões para corrigir cada ponto.",
  },
  {
    id: "portfolio",
    titulo: "Matriz de priorização, Backlog, Recursos e Visão diretoria (plano Pro)",
    publico: "todos",
    palavras: [
      "matriz",
      "priorizacao",
      "backlog",
      "recursos",
      "capacidade",
      "diretoria",
      "portfolio",
      "evm",
    ],
    texto:
      "**Projetos › Matriz de priorização de projetos**: valor × esforço das demandas.\n" +
      "**Projetos › Backlog**: demandas aguardando decisão. **Recursos e capacidade**: alocação das pessoas.\n" +
      "**Visão diretoria** (no alto do menu): painel consolidado de chamados e projetos, com prazo, acompanhamento e valor agregado (SPI e CPI). O botão **Gerar resumo** escreve com IA um resumo executivo com pontos de atenção e recomendações; o administrador vê também o uso de IA e os chamados evitados pela base de conhecimento.",
  },
  {
    id: "usuarios",
    titulo: "Usuários, convites e papéis (administrador)",
    publico: "admin",
    palavras: [
      "usuario",
      "convite",
      "cadastrar",
      "pendente",
      "reenviar",
      "papel",
      "perfil",
      "departamento",
      "equipe",
    ],
    texto:
      "**Administração › Usuários**: cadastre pessoas, escolha departamento, cargo e equipe; o papel (Analista de TI, Gerente de projetos, Diretoria, Usuário final) sai do perfil de acesso.\n" +
      "Quem ainda não criou a senha aparece como **Convite pendente**; use o **envelope** para reenviar o convite. **Administração › Perfis de acesso** define as telas de cada perfil; **Departamentos** define quais áreas são de TI.",
  },
  {
    id: "acesso",
    titulo: "Primeiro acesso, senha e verificação em duas etapas",
    publico: "todos",
    palavras: [
      "primeiro",
      "acesso",
      "senha",
      "login",
      "entrar",
      "esqueci",
      "codigo",
      "cnpj",
      "2fa",
      "duas etapas",
    ],
    texto:
      "No login, clique em **Primeiro acesso**: informe seu e-mail e o **CNPJ da empresa**, digite o código de 6 dígitos enviado por e-mail e crie uma senha forte (10+ caracteres, maiúscula, minúscula, número e símbolo).\n" +
      "Esqueceu a senha? Use **Esqueci minha senha** no login. Se o e-mail não chegar, confira o lixo eletrônico. A empresa pode exigir **verificação em duas etapas** (Administração › Segurança).\n" +
      "Com as duas etapas ativas, gere os **códigos de recuperação** em Minha conta e guarde. Se perder o celular, no login clique em **Usar código de recuperação** e cadastre o aplicativo de novo. Consultores sem CNPJ usam o **CPF** no lugar do CNPJ.",
  },
  {
    id: "assinatura",
    titulo: "Assinatura, plano e forma de pagamento (administrador)",
    publico: "admin",
    palavras: [
      "assinatura",
      "plano",
      "pagamento",
      "pix",
      "cartao",
      "usuarios",
      "cobranca",
      "pro",
      "essencial",
      "cancelar",
      "cancelamento",
      "proporcional",
    ],
    texto:
      "**Administração › Assinatura**: plano atual, módulos, usuários pagantes, renovação e o uso de IA no mês. Para contratar ou mudar de plano, escolha o plano, o ciclo (mensal ou anual), o número de usuários e a forma de pagamento (**Pix** ou **cartão de crédito**). O novo valor vale nas próximas cobranças; no aumento, os dias que faltam do período já pago são cobrados à parte (proporcional). Para encerrar, use **Cancelar assinatura** no fim da página: o acesso continua até o fim do período pago.",
  },
  {
    id: "notificacoes",
    titulo: "Notificações, Teams e integrações (administrador)",
    publico: "admin",
    palavras: ["notificacao", "email", "teams", "aviso", "integracao", "api", "webhook"],
    texto:
      "**Administração › Notificações**: avisos por e-mail e no Microsoft Teams. **Administração › Integrações** (plano Pro): chaves de API e webhooks para ligar o BeagleOne a outros sistemas.",
  },
  {
    id: "horas",
    titulo: "Apontamento de horas, custo e curva S (plano Pro)",
    publico: "todos",
    palavras: [
      "horas",
      "apontamento",
      "apontar",
      "timesheet",
      "cronometro",
      "custo",
      "curva s",
      "ms project",
      "exportar",
    ],
    texto:
      "**Projetos › Minhas horas**: aponte o tempo nas tarefas em que você é responsável, digitando (ex.: 1:30) ou com o **cronômetro**. Na aba **Horas** do projeto, o gerente vê planejado × apontado por tarefa, o custo (horas × custo/hora do recurso, cadastrado em Recursos), a **curva S** e os índices SPI e CPI.\n" +
      "**Exportar para o MS Project**: botão ao lado das abas do projeto; no Project, use Arquivo › Abrir e escolha o .xml.",
  },
  {
    id: "configuracoes",
    titulo: "Personalização e regras dos projetos (administrador)",
    publico: "admin",
    palavras: [
      "personalizacao",
      "cores",
      "cards",
      "regras",
      "acompanhamento semanal",
      "calendario",
      "feriado",
      "sistemas",
    ],
    texto:
      "**Administração › Personalização** (Pro): cores dos cards do quadro dos projetos. **Administração › Projetos**: ligar ou desligar o acompanhamento semanal de status. **Calendário**: feriados usados nos prazos. **Sistemas**: inventário de sistemas e atribuição automática de chamados.",
  },
];

function normalizar(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Seções do guia mais ligadas ao assunto (busca simples, sem IA). */
export function buscarNoGuia(assunto: string, limite = 3): SecaoGuia[] {
  const termos = normalizar(assunto)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
  if (termos.length === 0) return GUIA.slice(0, limite);
  return GUIA.map((s) => {
    const base = normalizar(`${s.titulo} ${s.palavras.join(" ")}`);
    const texto = normalizar(s.texto);
    let pontos = 0;
    for (const t of termos) {
      if (base.includes(t)) pontos += 3;
      if (texto.includes(t)) pontos += 1;
    }
    return { s, pontos };
  })
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, limite)
    .map((x) => x.s);
}
