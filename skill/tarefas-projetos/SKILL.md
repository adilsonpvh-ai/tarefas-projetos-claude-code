---
name: tarefas-projetos
description: Fila de tarefas dos projetos no cofre do Obsidian. Use SEMPRE que o usuário falar de tarefa, card, fila, etapa ou prompt de correção de um projeto, mesmo sem citar esta skill, por exemplo "qual é a próxima tarefa", "faz o APP-12", "continua o card que ficou em andamento", "cria os cards dessa análise", "gera o prompt de correção e registra", "o TPM-19 já tá feito? confere e fecha", "o PI-50 tá concluído?", "manda para o Plane", "a tela tá diferente do desenho aprovado". Use também quando aparecer um ID no formato SIGLA-N (APP-12, PI-50) ou o diagnóstico SIGLA-00. Não use para tarefas do Notion, do Google Calendar ou issues do GitHub.
---

# Tarefas de projetos

Conduz a fila de cards do cofre do Obsidian pelo MCP `tarefas-projetos`: `projeto_do_repositorio`, `sugerir_projeto`, `criar_projeto`, `selecionar_projeto`, `listar_projetos`, `opcoes_projeto`, `listar_tarefas`, `proxima_tarefa`, `ler_tarefa`, `iniciar_tarefa`, `criar_tarefa`, `conferir_tarefa`, `fechar_tarefa`, `mudar_status_projeto`, `gravar_diagnostico` e, com o Plane configurado, `enviar_plane`. Se elas não estiverem disponíveis, avise e pare. Não grave por outro caminho, nem edite os arquivos do cofre à mão para criar card.

Responda em português.

## Escolha o fluxo

| Pedido | Siga |
|---|---|
| Próxima tarefa, "faz o APP-12", retomar card em andamento | Seção 1 |
| Criar cards, prompt de correção, etapas de uma análise, diagnóstico | Seção 2 e `references/esqueleto-prompt.md` |
| Conferir se um card foi feito, fechar card | Seção 3 |
| Tela rodando contra o desenho aprovado | `references/tela.md` |
| Copiar cards para o Plane (Orca) | `references/plane-orca.md` |

## Identificadores e projeto

- O card é `SIGLA-NN` (ex.: `APP-12`), único por projeto. `SIGLA-00` é o diagnóstico do projeto, não um card. Cite sempre o ID completo: não existe numeração global.
- Antes de listar, pegar a fila ou criar card, chame `projeto_do_repositorio(repo)` com o caminho absoluto da raiz do repositório e use o projeto devolvido em todas as ferramentas (`projeto`). No Codex, confira que `pasta_da_sessao` corresponde a essa raiz; se divergir, peça a correção do `cwd` no MCP antes de continuar. No Antigravity, se `pasta_da_sessao` divergir (MCP global fora do workspace), peça o `cwd` do MCP por workspace: sem vínculo, `iniciar_tarefa` é recusado.
- O projeto é achado por: `Obsidian: SIGLA` no `CLAUDE.md`, `AGENTS.md` ou `GEMINI.md` (linha sozinha); depois a linha Origem do projeto; depois nome ou sigla igual ao da pasta.
- Um projeto por sistema. As ferramentas só aceitam o projeto do repositório da sessão e recusam card de outro sistema. Se o usuário pedir outro, diga que precisa abrir o cliente na pasta dele.
- Recusa por mais de um projeto: mostre `listar_projetos` e pergunte qual é. Marcadores `Obsidian:` diferentes na mesma pasta: peça para deixar uma sigla só.
- Recusa por nenhum projeto (sistema novo): chame `sugerir_projeto(repo)`, mostre uma linha (`Nome: X · Sigla: Y · Origem: Z`), espere o ok (o usuário pode trocar nome ou sigla) e chame `criar_projeto` com esses valores.
- Sessão sem projeto próprio (pasta de análise): antes de criar card, gravar diagnóstico, mudar status ou fechar, mostre nome e sigla, espere o ok e chame `selecionar_projeto(projeto, confirmado: true)`. `iniciar_tarefa` só funciona na sessão do repositório do sistema.
- Projeto achado, mas sem `Obsidian: SIGLA` no repositório: ofereça acrescentar a linha ao `AGENTS.md` (Codex, Antigravity), `GEMINI.md` (Antigravity) ou `CLAUDE.md` (Claude Code), só com o ok do usuário.

## Regras que valem sempre

- Um card = uma etapa. O título leva o código da etapa: `<código> · <tarefa>`.
- Crie os cards de cima para baixo, na sequência de execução (etapa 1 primeiro). Card de teste vai por último.
- Nunca altere card "Concluída" ou "Arquivada" sem pedido explícito do usuário.
- Só cite arquivo, linha, skill ou comando que você confirmou neste repositório.
- Commit só com pedido. Quando pedir, cite o card (`APP-12 descrição`, e `fecha APP-12` no commit final).
- Não escreva OK se os testes não rodaram.
- Card "A fazer" só libera o prompt por `iniciar_tarefa(aprovado: true)`, depois do ok do usuário. Nenhuma outra ferramenta libera esse prompt.

## 1. Próxima tarefa

Status automático: "A fazer" vira "Em andamento" quando o usuário manda começar; ao terminar sem pendência, vira "Concluída".

1. **Ler sem iniciar.** Fila: `proxima_tarefa(projeto)`. Card pelo ID: `ler_tarefa(tar)`. Nenhuma das duas muda o status, e de card "A fazer" nenhuma devolve o prompt. Se `proxima` vier `null`, mostre as bloqueadas e o que cada uma espera, e pare.
2. **Orientação antes de executar (sempre, mesmo no modelo recomendado).** Mostre `antes_de_executar.apresentar` como a ferramenta devolve: ID, severidade, dependências, IA recomendada, problema, o que o card pede, escopo, o que preservar, quando parar, critérios e a pergunta final. Preencha `<MODELO ATUAL>` com o modelo desta sessão e `<DISPONIBILIDADE>` com as skills e MCP disponíveis. O servidor já mostra só a IA recomendada do cliente desta sessão: não liste modelos de outros clientes. Se o modelo recomendado não estiver na conta, informe um equivalente disponível e ajuste a instrução de troca.
   - **Claude Code:** a troca é automática depois do ok (mod do plugin, ADR 0004). Não peça `/model` nem `/effort`, a menos que o modelo não mude.
   - **Codex e Antigravity:** oriente a troca pelo seletor de modelo e de nível (`/model` no CLI). No Antigravity, se a sessão já estiver em `Orchestrator (Neon)` ou `Orchestrator (Carbon)`, diga que pode seguir nele para cards leves ou médios.
   - Card sem IA recomendada válida (`<Modelo> · <Nível>`): diga na ficha que o campo falta e, com o ok, passe o valor em `iniciar_tarefa` (`ia_recomendada`).
   - Vários cards pedidos: uma ficha por card, na ordem de execução.
   - **Pare e espere o ok.** Não inicie, não marque "Em andamento" e não edite nada antes disso.
3. **Depois do ok.** `iniciar_tarefa(tar, aprovado: true)` se o card estiver "A fazer": ela põe "Em andamento" e devolve o prompt. `retomada: true` (de `proxima_tarefa`, ou de `ler_tarefa` em card "Em andamento") significa card interrompido ou PARCIAL: rode `conferir_tarefa` antes e faça só o que falta. No Antigravity em modo Orchestrator (Planner → Executor), passe `iniciar_tarefa(tar, aprovado: true)` como primeiro passo do Executor e siga o prompt devolvido sem antecipar o conteúdo bloqueado. Execute o prompt como está: ele já traz escopo, parada, critérios e validação.
4. **Ao terminar**, faça a seção 3 na mesma resposta, sem esperar pedido: todos os critérios com evidência e testes passando → `CONCLUIDA`; qualquer pendência → `PARCIAL`.
5. **Próximo.** Ao encerrar um card, chame `proxima_tarefa(projeto)` (não inicia) e termine a resposta com `Pela fila, o próximo é:` seguido da ficha do passo 2 para esse card.
   - Não inicie o próximo card nem o marque "Em andamento": espere o pedido.
   - Fila vazia (`proxima: null`): mostre as bloqueadas, como no passo 1.

## 2. Criar tarefa

0. **Projeto e opções.** Com o projeto do repositório, chame `opcoes_projeto(projeto)` antes de analisar. Ele devolve a descrição do projeto (Origem, Stack, Ferramenta de destino) e os valores aceitos de Área, Especialista e Tipo de prompt. Use só esses valores nos campos e como lentes da análise; valor novo é aceito, mas prefira um dos listados. Use a descrição para o CONTEXTO do prompt e para a ferramenta de destino.
1. **Contexto dirigido**, nunca o repositório inteiro. Nesta ordem, parando quando souber onde mexer:
   a. `AGENTS.md`, `GEMINI.md` ou `CLAUDE.md` do repositório.
   b. Se existir `docs/INDEX.md` (padrão da skill `padrao-docs`): leia-o e só os docs que ele aponta para a área (arquitetura, regras, fluxos, `operations/erros.md`). Divergência entre doc e código vira achado do card.
   c. Se existir `graphify-out/graph.json`: se houver commits depois da última geração, rode `graphify update .` (só o que mudou, sem LLM). Depois localize com `graphify query "<pergunta>" --budget 1500`, `graphify explain "<símbolo>"` ou `graphify path "<A>" "<B>"`, e abra só os trechos apontados.
   d. Sem grafo: se a skill `graphify` estiver instalada, peça autorização para gerar o grafo uma vez e siga o passo c. Sem ela, use busca textual direcionada à área.
   Leia o bloco inteiro de cada achado e quem o chama, e nada além disso. Analise só com as lentes dos Especialistas devolvidos por `opcoes_projeto`.
   - Só entra achado com evidência (arquivo:linha, ou tela e elemento). O que não deu para confirmar é "a verificar", não problema.
   - Severidade: Crítico (quebra, perde dados ou expõe segurança) · Alto (bug relevante ou experiência muito ruim) · Médio (qualidade e manutenção) · Baixo (polimento).
   - Segredo encontrado no código é achado Crítico; nunca repita o valor no chat, no prompt ou no card.
   - Anote também o que funciona e deve ser preservado (vai em "Preservar" no prompt).
2. **Etapas pequenas**: no máximo 8 arquivos em "Pode alterar" por etapa. Pedido visual sem desenho aprovado: mostre a proposta e espere o ok antes de criar o card.
3. **Confirmação antes de gravar.** Mostre a tabela `ID | Severidade | Área | Onde | Problema | Etapa` e o prompt de cada etapa, e pergunte quais o usuário confirma. Só etapa confirmada vira card; o resto fica só no chat. Item "a verificar" confirmado vira card com nome começando por "Verificar" e prompt que pede a checagem e o relato, sem alterar código.
   - Antes de criar, chame `listar_tarefas(projeto)`: se já existir card com o mesmo nome, não duplique; avise e mostre o ID existente.
   - Escreva o prompt de cada etapa confirmada no esqueleto de `references/esqueleto-prompt.md` e chame `criar_tarefa` na ordem de dependência. Use `TAR-N` no texto de COMMITS e AVISO NO CHAT: a ferramenta troca pelo ID real. Em "Depende de", use o ID real dos cards anteriores.
   - Área, Especialista e Tipo de prompt viram propriedades da nota (`area`, `especialista`, `prompt_tipo`).
   - Envie `ia_recomendada` com os três clientes separados por ` | `, conforme a tabela de `references/esqueleto-prompt.md`.
   - **Redação do prompt.** Use a skill `prompt-master` para o conteúdo de cada seção: `tarefas-projetos:prompt-master` no plugin do Claude Code, ou a skill pessoal nos três clientes. Use a ferramenta de destino do projeto (`opcoes_projeto`) ou o cliente atual, se o campo estiver vazio. Dispense as perguntas de esclarecimento dela e não copie a linha "🎯 Target". O esqueleto e as 9 seções valem sempre. Sem a skill, avise em uma linha e escreva direto no esqueleto.
   - **Skills e MCP no prompt.** Indique só o que resolve uma tarefa concreta da etapa, sempre como opcional, dizendo para quê e em qual tarefa. Tabela em `references/esqueleto-prompt.md`.
   - **Achado visual.** `criar_tarefa` não recebe imagem. Guarde as capturas fora do repositório, cite os caminhos em "Onde" e descreva a diferença no prompt.
4. **No fim**, mostre a tabela `Ordem | ID | Etapa | Depende de | Status` com os links.
5. **Plane e Orca**, só com o Plane configurado (a resposta de `criar_tarefa` traz `plane`). Ver `references/plane-orca.md`.

## 3. Conferir

1. `conferir_tarefa(tar, repo)` com o caminho absoluto do repositório.
2. Sem commits: olhe `nao_commitado` e verifique os critérios no código mesmo assim. O trabalho pode estar feito e sem commit; avise isso. Só dê NAO_CONCLUIDA se nada foi feito.
3. Verifique cada critério no código ou rodando o comando de validação do card. Critério visual só conta com a tela vista (`references/tela.md`).
4. Mostre a tabela `Critério | Atende? | Evidência` e chame `fechar_tarefa` em seguida, sem pedir confirmação:
   - todos com evidência → `CONCLUIDA`, passando o mesmo `repo` do `conferir_tarefa`. A ferramenta exige um commit alcançável do HEAD com `fecha SIGLA-N` (menção em outra branch não vale). O commit não substitui a conferência de cada critério. `sem_commit: true` só para card que não gera código, e só com a confirmação do usuário;
   - parte → `PARCIAL`, com `criterios_atendidos` (ao menos um) e `o_que_falta`;
   - nada → `NAO_CONCLUIDA`, com `o_que_falta`.
   Na dúvida, PARCIAL.
   Se `criterios` vier vazio, o card perdeu a lista de critérios e `CONCLUIDA` é recusada. Peça ao usuário para refazer a lista de marcar em "Critérios de aceite" (`- [ ]`), ou feche como `PARCIAL`.
5. PARCIAL mantém o card "Em andamento": a próxima sessão o retoma pela fila (`proxima_tarefa` devolve `retomada: true`). Só crie card complementar se o usuário pedir.

## 4. Ver a tela rodando

Ver `references/tela.md`.
