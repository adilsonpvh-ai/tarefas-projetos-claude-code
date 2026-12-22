# Requisitos técnicos e contratos

## Limites com número (do código)

| Limite | Valor | Onde |
|---|---|---|
| Prints por card | não suportado; `criar_tarefa` não tem o parâmetro `prints` (anexe à mão no Plane) | `tools.js` (`criar_tarefa`) |
| Prompt do card | mínimo 200 caracteres e as 9 seções do esqueleto | `tools.js` (`criar_tarefa`) |
| Corpo do card | uma string `description_html`, gravada numa chamada só | `plane.js` (`buildDescription`) |
| Saída do git lida | até 4 MB | `tools.js` (`conferir_tarefa`) |
| Tempo limite por chamada ao Plane | 30 s | `plane.js` (`TIMEOUT_MS`) |
| Tentativas por chamada ao Plane | até 3; espera o `Retry-After` (máx. 30 s) ou 1 s e 2 s | `plane.js` (`TENTATIVAS`, `retryDelay`) |

Não há requisito de latência ou volume definido.

## Contratos de fronteira

| Contrato | Direção | Outro lado | Auth | Schema (onde está) | Versão e compatibilidade | Idempotência e retentativa |
|---|---|---|---|---|---|---|
| Ferramentas MCP (stdio) | entrada | Claude Code | processo local | schemas `zod` em `tools.js` | segue `version` do `plugin.json` | leituras idempotentes; `criar_tarefa` recusa nome já existente no projeto (comparação normalizada), mas não é atômica; sem retentativa |
| API REST do Plane | saída | `${PLANE_BASE_URL}/api/v1/workspaces/${PLANE_WORKSPACE}` | header `X-API-Key` | states, labels e priority: `README.md`, seção 1 | API v1; `/work-items/` com queda para `/issues/` em instância antiga | mudar status é idempotente; criar card não é. Retentativa: 429 em qualquer chamada; 5xx, timeout e falha de rede só em `GET`. Descrição que falha ao gravar: o card vai para um state do grupo `cancelled` |
| git | saída | repositório local informado em `repo` | — | `git log --grep`, `git show --name-only`, `git status --short` | qualquer git com essas opções | somente leitura |
| Configuração | entrada | `userConfig` do plugin | — | `.claude-plugin/plugin.json` | — | — |

## Formato do HTML dos work items

O corpo do card é um `description_html`. Fixtures reais do Plane em [`mcp-tarefas-projetos/fixtures/`](../../mcp-tarefas-projetos/fixtures/): `plane-prompt-cortado.html` (card salvo no editor com o prompt cortado) e `plane-tpm11-salvo-no-editor.html` (card de teste salvo no editor).

**O que o código grava** (`buildDescription`, `plane.js`): parágrafos `IA recomendada` e `Onde`; `<h2>` "Problema e impacto", "Prompt", "Critérios de aceite" e "Validação"; o prompt em `<pre><code>` **sem linhas em branco**; os critérios em `<ul data-type="taskList">` com `<li data-type="taskItem" data-checked="true|false"><label><input type="checkbox"><span></span></label><div><p>texto</p></div></li>` (`criteriosHtml`). Gravado pela API, o HTML volta igual.

**O que o Plane devolve depois que o card é editado e salvo na interface** (visto nas fixtures): parágrafos e títulos ganham `class` e `data-id`; o `<pre>` do prompt é cortado na primeira linha em branco e o resto vira `h1`/`p`/`ol`/`ul` com `<code>` inline; `ul.todo-list` vira lista comum (`ul.list-disc`, sem checkbox); a lista marcável nativa é `ul[data-type="taskList"]`; o `- [ ]` do prompt também vira `taskList`. Abrir o card só reescreve quando o HTML não é o canônico do editor.

**Como cada leitor lê:**

| Leitor | Faz | Aceita |
| --- | --- | --- |
| `lePrompt` | reconstrói o prompt entre `<h2>Prompt</h2>` e `<h2>Critérios de aceite</h2>` | bloco único ou cortado em vários blocos |
| `parseCriterios` / `trocaCriterios` | procuram a lista na seção "Critérios de aceite" | `taskList`, `todo-list`, lista comum |
| `campoDaDescricao` | lê "IA recomendada" e "Onde" pelo texto (`htmlParaTexto`) | com ou sem `class` e `data-id` |

Card sem lista de critérios legível: `fechar_tarefa` recusa CONCLUIDA.

## Ferramentas MCP

| Ferramenta | Grava no Plane? |
|---|---|
| `listar_projetos`, `listar_tarefas`, `conferir_tarefa` | não |
| `proxima_tarefa` | só com `iniciar: true` (padrão `false`) |
| `ler_tarefa` | só com `iniciar: true` |
| `iniciar_tarefa` | sim, status |
| `criar_tarefa` | sim, work item novo e a descrição |
| `fechar_tarefa` | sim, critérios marcados, nota "O que falta" e status, numa escrita só |

As transições de status estão em `fluxos.md`.
