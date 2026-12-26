---
name: tarefas-projetos
description: Fila de tarefas dos projetos no cofre do Obsidian, no Claude Code, no Codex e no Antigravity. Use quando o usuário pedir a próxima tarefa, pedir para criar tarefa ou prompt de correção, conferir se um card (SIGLA-N) foi feito, ou ver a tela rodando e comparar com o desenho aprovado.
---

# Tarefas de projetos

Usa as ferramentas do MCP `tarefas-projetos` (`listar_projetos`, `projeto_do_repositorio`, `sugerir_projeto`, `criar_projeto`, `listar_tarefas`, `proxima_tarefa`, `ler_tarefa`, `iniciar_tarefa`, `opcoes_projeto`, `criar_tarefa`, `conferir_tarefa`, `fechar_tarefa`, `mudar_status_projeto`, `gravar_diagnostico`, `selecionar_projeto`; e `enviar_plane`, nas versões com Plane). Se elas não estiverem disponíveis, avise e pare: não use outro caminho (nem editar os arquivos do cofre à mão para criar card) para gravar.

O identificador do card é `SIGLA-NN` (ex.: `APP-12`, `APP-01`), único por projeto; o `SIGLA-00` é o diagnóstico do projeto, não um card. Cite sempre o ID completo; não existe numeração global.

Responda em português. **Cada repositório tem o seu projeto no cofre do Obsidian (uma pasta com o nome do sistema).** Antes de listar, pegar a fila ou criar card, chame `projeto_do_repositorio(repo)` com o caminho absoluto da raiz do repositório e use o projeto devolvido em todas as ferramentas (`projeto`). No Codex, confirme que `pasta_da_sessao` corresponde a essa raiz; se divergir, solicite a correção do `cwd` no MCP do projeto antes de continuar. No Antigravity, se `pasta_da_sessao` divergir da raiz do repositório (MCP global fora do workspace), solicite o `cwd` do MCP por workspace: sem vínculo, `iniciar_tarefa` é recusado. Ele procura `Obsidian: SIGLA` no CLAUDE.md/AGENTS.md/GEMINI.md, depois a linha Origem do projeto, depois nome ou sigla igual ao da pasta. O `Obsidian: SIGLA` fica sozinho numa linha do arquivo. As ferramentas só aceitam o projeto do repositório da sessão e recusam projeto ou card de outro sistema; se o usuário pedir outro projeto, diga que precisa abrir o cliente na pasta dele. Em sessão sem projeto próprio (pasta de análise), antes de criar card, gravar diagnóstico, mudar status ou fechar card, mostre nome e sigla, espere o ok e chame `selecionar_projeto(projeto, confirmado: true)`; `iniciar_tarefa` só funciona na sessão do repositório do sistema. Marcadores `Obsidian:` diferentes na mesma pasta fazem o MCP recusar: peça para deixar uma sigla só. Se recusar por **mais de um**, mostre `listar_projetos` e pergunte qual é. Se recusar por **nenhum projeto**, o sistema é novo: chame `sugerir_projeto(repo)`, mostre UMA linha ("Nome: X · Sigla: Y · Origem: Z"), espere o ok do usuário (ele pode trocar nome ou sigla) e chame `criar_projeto` com esses valores; depois siga com o projeto criado. Um projeto por sistema; nunca crie card em projeto de outro repositório. Achado o projeto, se o repositório ainda não tiver `Obsidian: SIGLA`, ofereça acrescentar essa linha ao `AGENTS.md` (Codex/Antigravity), `GEMINI.md` (Antigravity) ou `CLAUDE.md` (Claude Code), só com o ok do usuário.

## Regras que valem sempre

- Um card = uma etapa. O título leva o código da etapa: `<código> · <tarefa>`.
- Crie os cards sempre de cima para baixo, na sequência de execução (a etapa 1 primeiro, a última por último), para os números ficarem na ordem de execução. Card de teste vai por último.
- Nunca altere card "Concluída" ou "Arquivada" sem pedido explícito do usuário.
- Só cite arquivo, linha, skill ou comando que você confirmou neste repositório.
- Commit só com pedido do usuário; quando pedir, cite o card (`APP-12 descrição`, e `fecha APP-12` no commit final).
- Não escreva OK se os testes não rodaram.

## 1. Próxima tarefa

Status automático depois do ok: card "A fazer" vira "Em andamento" quando o usuário manda começar; ao terminar sem pendência, vira "Concluída".

1. **Ler sem iniciar.** Fila: `proxima_tarefa(projeto)`. Card pelo ID ("faça o APP-12"): `ler_tarefa(tar)`. Nenhuma das duas muda o status, e de card "A fazer" nenhuma devolve o prompt. Se vier `proxima: null`, mostre as bloqueadas e o que cada uma espera, e pare.
2. **Orientação antes de executar (sempre, mesmo que a sessão já esteja no modelo recomendado).** Mostre o `antes_de_executar.apresentar` exatamente nesse formato (ficha com ID, severidade, dependências, IA recomendada, problema, o que o card pede, escopo, o que preservar, quando parar, critérios e a pergunta final), preenchendo `<MODELO ATUAL>` com o modelo desta sessão e `<DISPONIBILIDADE>` com as skills e MCP disponíveis. O servidor já filtra a ficha para mostrar **somente** a IA recomendada do cliente atual desta sessão (mesmo quando o card grava os três clientes, ou convertendo automaticamente em cards antigos): não liste modelos dos outros clientes no chat. Se o modelo recomendado estiver indisponível na conta, informe um equivalente disponível na sessão. No Claude Code a troca é automática quando o usuário responde ok (mod do plugin, até o card fechar): não peça `/model` nem `/effort`, a menos que o modelo não mude. No Codex e no Antigravity, oriente a troca pelo seletor de modelo e nível (`/model` no CLI). No Antigravity, se a sessão já estiver em `Orchestrator (Neon)` ou `Orchestrator (Carbon)` (Planner + Executor nativo), informe que o usuário pode seguir nele para cards leves ou médios sem trocar em `/model` — trocando para `Gemini 4 Neon` dedicado apenas se quiser raciocínio pesado contínuo em todas as edições. Diga como instalar ou conectar as dependências que faltarem.
   Card sem "IA recomendada" válida (`<Modelo> · <Nível>`): aplique a orientação da seção 2 (passo `ia_recomendada`), diga na ficha que o card não tinha o campo e, com o ok, passe o valor em `iniciar_tarefa`.
   Vários cards pedidos: uma orientação por card, na ordem de execução.
   **Pare aqui e espere o ok.** Não inicie, não marque "Em andamento" e não edite nada antes disso.
3. Depois do ok: `iniciar_tarefa(tar, aprovado: true)` se o card estiver "A fazer"; ela põe "Em andamento" e devolve o prompt (sem isso não há prompt para executar). No Antigravity em modo Orchestrator (Planner → Executor), passe `iniciar_tarefa(tar, aprovado: true)` como primeiro passo do Executor e siga o prompt retornado sem tentar antecipar o conteúdo bloqueado. `retomada: true` vem de `proxima_tarefa` quando o card já estava "Em andamento" (interrompido ou PARCIAL); `ler_tarefa` de um card "Em andamento" é o mesmo caso. Nos dois, rode `conferir_tarefa` para ver o que já foi feito e execute só o que falta.
   Execute o prompt do card exatamente como está (ele já traz escopo, parada, critérios e validação).
4. Ao terminar, faça a seção 3 (conferir e fechar) na mesma resposta, sem esperar pedido: todos os critérios com evidência e testes passando → `CONCLUIDA`; qualquer pendência → `PARCIAL`.
5. Ao encerrar um card, chame `proxima_tarefa(projeto)` (não inicia) e termine a resposta com `Pela fila, o próximo é:` seguido da orientação do passo 2 para esse card.
   - Não inicie o próximo card nem o marque "Em andamento": espere o usuário pedir.
   - Fila vazia (`proxima: null`): não use esta mensagem; mostre as bloqueadas, como no passo 1.

## 2. Criar tarefa

0. **Projeto.** Com o projeto do repositório (`projeto_do_repositorio`), chame `opcoes_projeto(projeto)` antes de analisar. Ele devolve a descrição do projeto (Origem, Stack, Ferramenta de destino) e os valores de Área, Especialista e Tipo de prompt que o projeto aceita (o padrão mais os que os cards dele já usam; `origem_das_opcoes` mostra o que é extra do projeto). Use só esses valores, nos campos do card e como lentes da análise. Use a descrição do projeto para escrever CONTEXTO (sistema, stack) e para a ferramenta de destino do prompt. Valor novo é aceito, mas prefira um dos listados; não invente à toa.
1. Contexto dirigido, nunca o repositório inteiro. Nesta ordem, parando quando já souber onde mexer:
   a. `AGENTS.md`/`GEMINI.md`/`CLAUDE.md` do repositório.
   b. Se existir `docs/INDEX.md` (padrão da skill `padrao-docs`): leia-o e só os docs que ele aponta para a área pedida (arquitetura, regras, fluxos, `operations/erros.md`). Divergência entre doc e código vira achado do card.
   c. Se existir `graphify-out/graph.json`: se houver commits depois da última geração, rode `graphify update .` (sem LLM, só o que mudou). Depois localize com `graphify query "<pergunta sobre a área>" --budget 1500`, `graphify explain "<símbolo>"` ou `graphify path "<A>" "<B>"`, e abra só os trechos apontados (leitura por faixa de linhas).
   d. Sem grafo: se a skill `graphify` estiver instalada, peça autorização para gerar o grafo uma vez com a skill `graphify` e siga o passo c; as próximas análises reaproveitam o grafo. Sem ela, use busca textual direcionada à área.
   Leia o bloco inteiro de cada achado e quem o chama, e nada além disso.
   Analise só com as lentes que se aplicam: os valores de Especialista devolvidos por `opcoes_projeto`.
   - Só entra achado com evidência (arquivo:linha, ou tela e elemento). O que não deu para confirmar é "a verificar", não problema.
   - Severidade: Crítico (quebra, perde dados ou expõe segurança) · Alto (bug relevante ou experiência muito ruim) · Médio (qualidade e manutenção) · Baixo (polimento).
   - Segredo encontrado no código é achado Crítico; nunca repita o valor no chat, no prompt ou no card.
   - Anote também o que funciona e deve ser preservado (vai em "Preservar" no prompt).
2. Divida em etapas pequenas (no máximo 8 arquivos em "Pode alterar" por etapa). Pedido visual sem desenho aprovado: mostre a proposta e espere o ok antes de criar o card.
3. **Confirmação antes de gravar.** Mostre a tabela `ID | Severidade | Área | Onde | Problema | Etapa` e o prompt de cada etapa, e pergunte quais etapas o usuário confirma. Só etapa confirmada vira card; as outras ficam só no chat. Item "a verificar" confirmado vira card com nome iniciando por "Verificar" e prompt que pede a checagem e o relato, sem alterar código.
   Antes de criar, chame `listar_tarefas(projeto)`: se já existir card com o mesmo nome, não duplique; avise e mostre o ID existente.
   Escreva o prompt de cada etapa confirmada no esqueleto abaixo e chame `criar_tarefa`, na ordem de dependência. Use o marcador `TAR-N` em COMMITS e AVISO NO CHAT: a ferramenta troca pelo ID real. Em "Depende de", use o ID real dos cards anteriores.
   Área, Especialista e Tipo de prompt viram propriedades da nota do card (`area`, `especialista`, `prompt_tipo`); o texto é livre, e `opcoes_projeto` lista o que o projeto já usa.
   Achado visual: `criar_tarefa` não tem parâmetro de imagem. Guarde as capturas fora do repositório, cite os caminhos em "Onde" e descreva a diferença no prompt.
   **Redação do prompt (`prompt-master`, em todo projeto).** Para redigir o texto de cada seção do esqueleto antes do `criar_tarefa`, use a skill `prompt-master` (github.com/nidhinjs/prompt-master), disponível no plugin do Claude Code (`tarefas-projetos:prompt-master`) ou como skill pessoal no Claude Code, Codex e Antigravity. Use a "Ferramenta de destino" do projeto (`opcoes_projeto`) ou o cliente atual quando o campo estiver vazio. Dispense as perguntas de esclarecimento do prompt-master. Use a skill só para o conteúdo (objetivo, restrições, escopo, critérios verificáveis, ferramenta de destino); não copie a linha "🎯 Target" nem entregue um bloco único: o esqueleto e as 9 seções obrigatórias valem sempre, na ordem abaixo, e `TAR-N` continua como marcador. Se, mesmo assim, ela não estiver disponível, avise o usuário em uma linha e escreva direto no esqueleto.
   Envie também `ia_recomendada` em todo card com os **três clientes** separados por ` | ` (`<Claude> | <Codex> | <Antigravity>`), para o mesmo card funcionar em qualquer cliente (na exibição, o servidor mostra somente a do cliente em uso):
   - Ajuste mecânico em um arquivo: `Haiku 5.5 · Low | GPT-6.2 Mini · Low | Gemini 4 Hydrogen · Low`
   - Correção comum em poucos arquivos: `Sonnet 5.5 · Medium | GPT-6.2 Sol · Medium | Gemini 4 Carbon · Medium`
   - Vários arquivos ou lógica de negócio: `Sonnet 5.5 · High | GPT-6.2 Sol · High | Gemini 4 Carbon · High`
   - Segurança, banco, migração ou severidade Crítico: `Opus 5.6 · High | GPT-6.2 Sol · High | Gemini 4 Neon · High`
   - Refatoração ampla ou bug complexo sem causa conhecida: `Opus 5.6 · Max | GPT-6.2 Sol · XHigh | Gemini 4 Neon · XHigh`
   Na dúvida entre níveis, suba se a severidade for Alto ou Crítico e o modelo oferecer o nível. Ao mostrar `ler_tarefa` ou `proxima_tarefa`, mostre somente a IA recomendada do cliente atual (já filtrada em `antes_de_executar.apresentar`).
   **Skills e MCP no prompt.** Indique só o que resolve uma tarefa concreta da etapa, sempre como opcional, dizendo para quê e em qual tarefa. Primeiro as skills do próprio projeto (`.agents/skills/` no Codex e no Antigravity, ou `.claude/skills/` no Claude Code, além das citadas no `AGENTS.md`, `GEMINI.md` ou `CLAUDE.md`). Depois, pelo achado:

   | Achado | Skill | MCP |
   |---|---|---|
   | Visual genérico, sem hierarquia ou inconsistente | `frontend-design` | Figma, shadcn |
   | Layout diferente do design | `frontend-design` | Figma ("o frame [link] é a fonte da verdade") |
   | Gráficos ou dashboards confusos | `dataviz` | — |
   | Bug em fluxo de tela | — | Playwright (percorrer o fluxo depois da correção), Chrome DevTools |
   | Página lenta, erro de console ou de rede | — | Chrome DevTools (console, rede, trace) |
   | Uso errado ou antigo de biblioteca | — | Context7 ("consulte a documentação atual de [biblioteca] antes de alterar") |
   | Banco, permissões, consultas | — | Supabase (projeto de desenvolvimento, somente leitura) ou o do banco usado |
   | Erros em produção | — | Sentry |
   | Sistema gera ou lê docx, pdf, xlsx ou pptx | `docx`, `pdf`, `xlsx`, `pptx` | — |
   | Trabalho com issues ou PR | — | GitHub |

   O prompt roda em outra ferramenta (Lovable, Cursor): ela pode não ter a skill ou o MCP. Nesse caso, escreva a orientação como instrução dentro do prompt e avise o usuário do que ele precisa instalar ou conectar.
4. No fim, mostre a tabela `Ordem | ID | Etapa | Depende de | Status` com os links.
5. **Plane e Orca** (só se o MCP estiver com o Plane configurado; a resposta de `criar_tarefa` traz `plane`). Monte o card como o `/orquestrar` delega:
   - Card com backend e tela: passe `partes`, uma por agente (`API` e `TELA`), cada uma com `agente`, `onda`, `branch`, `contexto`, `objetivo`, `tarefas`, `arquivos` (lista fechada), `criterios` e `validacao`. Card de um agente só: `agente` e `onda`.
   - Roteamento: `claude` para backend crítico, segurança e banco; `cursor` para backend comum, APIs, CRUD e testes; `antigravity` só para tela (nunca backend, banco ou rota de API); `codex` para 1 ou 2 arquivos.
   - Onda: partes da mesma onda não compartilham arquivo (o servidor recusa o caminho repetido; pasta ou glob é com você). A API vem uma onda antes da tela que a consome.
   - Não repita nas `restricoes` o que o servidor já põe (sem commit, push ou PR, sem segredos, parar após 2 falhas).
   - Avise o usuário: depois do merge, ele move a próxima onda de Backlog para Todo no Plane; nada é promovido sozinho.
   - `aviso_plane` na resposta: o card está no cofre; mostre o aviso e siga.
   - Cards que já existiam: `enviar_plane` sem `confirmado` mostra o que iria; mostre ao usuário e só então chame com `confirmado: true`.
   - Status mudado no Plane vale no cofre, inclusive "Done" sem commit: diga isso se um card aparecer concluído sem conferência.

### Esqueleto do prompt

`TAR-N` é só o ID do próprio card (COMMITS e AVISO NO CHAT): a ferramenta troca todo `TAR-N` do texto pelo ID real. Em "Depende de" use o ID real da etapa anterior (ex.: `APP-11`), nunca `TAR-N`.

```
# ETAPA [código] · [tarefa]
Depende de: [SIGLA-N da etapa anterior | nenhuma]
# PAPEL
Especialista sênior em [stack/área].
# CONTEXTO
Sistema: [nome] — [o que faz]. Stack: [...].
Versão: commit [hash]. Se algo mudou, localize pelo conteúdo.
Preservar: [o que já funciona].
# OBJETIVO
[Resultado esperado em 1–2 frases.]
# ANTES DE EDITAR
1. Leia [instruções de agentes] e siga; se contradisserem este prompt, pare e avise.
2. Abra só o citado em TAREFAS e chamadas diretas.
3. Escreva o plano em até 5 linhas e siga direto para a edição.
# SKILLS E MCP
- Skill `[nome]` ([caminho, se for do projeto]): [para quê], na tarefa [N].
- MCP [nome]: [para quê], na tarefa [N] ou na validação.
Se algum não estiver disponível, siga sem ele e avise no final.
(Se nenhum: "Nenhuma skill ou MCP específico para esta etapa.")
# TAREFAS
1. `[arquivo:linha ou tela/elemento]` — Problema: [...]. Correção: [...].
# ESCOPO E PARADA
Pode alterar: [lista fechada].
Não toque: [lista].
Menor mudança que cumpre os critérios. Não refatore nem adicione dependência fora da tarefa.
Pare e pergunte se: referência não existir; precisar editar fora da lista; exigir mudança de banco ou nova dependência; quebrar teste existente; mesma falha persistir após 2 tentativas.
# CRITÉRIOS DE ACEITE
- [ ] [condição verificável por comando ou na tela]
# VALIDAÇÃO
[Comandos.] Não desative testes nem silencie erros para passar.
# COMMITS
Só commite se o usuário pedir. Então cite o card: `TAR-N descrição` e `fecha TAR-N` no commit final. Sem pedido, não commite.
# AVISO NO CHAT
Sua última mensagem neste chat deve começar com uma destas linhas:
- `TAR-N OK`: todos os critérios de aceite cumpridos e os testes rodaram e passaram.
- `TAR-N COM PENDÊNCIA`: algo ficou sem fazer, um teste falhou ou não pôde ser rodado.
Em seguida, em até 6 linhas: o que foi feito, quais testes rodaram e o resultado, e o que falta.
# ENTREGA
Liste `arquivo:linha` alterados, o que mudou e por quê, skills usadas e pendências.
```

## 3. Conferir

1. `conferir_tarefa(tar, repo)` com o caminho absoluto do repositório.
2. Sem commits: olhe `nao_commitado` e verifique os critérios no código mesmo assim (o trabalho pode estar feito e sem commit; avise que está sem commit). Só dê NAO_CONCLUIDA se nada foi feito.
3. Verifique cada critério no código ou rodando o comando de validação do card. Critério visual só conta com a tela vista (seção 4).
4. Mostre a tabela `Critério | Atende? | Evidência` e chame `fechar_tarefa` em seguida, sem pedir confirmação:
   - todos com evidência → `CONCLUIDA`, passando o mesmo `repo` do `conferir_tarefa`: a ferramenta exige o `repo` e um commit alcançável do HEAD com `fecha SIGLA-N` (menção ao ID ou commit só em outra branch não valem). O commit não substitui a conferência de cada critério. `sem_commit: true` só para card que não gera código, e só com a confirmação do usuário;
   - parte → `PARCIAL`, com `criterios_atendidos` (obrigatório, ao menos um) e `o_que_falta`;
   - nada → `NAO_CONCLUIDA`, com `o_que_falta`.
   Na dúvida, PARCIAL.
   Se `criterios` vier vazio, o card perdeu a lista de critérios (alguém apagou ou reescreveu a lista na nota): `CONCLUIDA` é recusada. Peça ao usuário para refazer a lista de marcar em "Critérios de aceite" (lista `- [ ]`) ou feche como `PARCIAL`.
5. PARCIAL mantém o card "Em andamento": a próxima sessão o retoma pela fila (`proxima_tarefa` devolve `retomada: true`). Só crie card complementar (seção 2) se o usuário pedir.

## 4. Ver a tela rodando

1. Descubra como o projeto sobe para teste, nesta ordem: instruções de agentes, `package.json` (scripts `dev`, `e2e`, servidor de mock), `playwright.config.*`. Prefira o servidor de mock dos testes e2e, que não precisa de banco nem de login real.
2. Suba o servidor em segundo plano e tire as capturas com o Playwright (o do próprio projeto, o MCP do Playwright com `browser_take_screenshot` e `fullPage`, ou a skill `playwright-skill`), em 1440 px e 390 px de largura, página inteira. Salve em uma pasta temporária fora do repositório e guarde os caminhos absolutos.
3. Abra as capturas e a referência aprovada (procure em `docs/referencias/` e no card) e compare bloco a bloco: ordem, espaços, tamanhos de letra, cores, textos cortados ou sobrepostos, rolagem lateral.
4. Mostre as capturas ao usuário e liste as diferenças. Não corrija nada nesta etapa: diferença vira card (seção 2), com os caminhos absolutos das capturas na linha "Onde" e a diferença descrita no prompt, ou entra no `o_que_falta` do card conferido. O MCP não anexa imagens: se o usuário quiser a evidência visual no card, ele a arrasta para a nota no Obsidian.
5. Encerre o servidor que você subiu.
