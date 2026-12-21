# Requisitos técnicos e contratos

## Limites com número (do código)

| Limite | Valor | Onde |
|---|---|---|
| Prints por card | não suportado; `criar_tarefa` recusa | `server.js` (`prints`) |
| Prompt do card | mínimo 200 caracteres e as 9 seções do esqueleto | `server.js` (`criar_tarefa`) |
| Corpo do card | uma string `description_html`, gravada numa chamada só | `plane.js` (`buildDescription`) |
| Saída do git lida | até 4 MB | `server.js` (`conferir_tarefa`) |
| Tempo limite por chamada ao Plane | 30 s | `plane.js` (`TIMEOUT_MS`) |
| Tentativas por chamada ao Plane | até 3; espera o `Retry-After` (máx. 30 s) ou 1 s e 2 s | `plane.js` (`TENTATIVAS`, `retryDelay`) |

Não há requisito de latência ou volume definido.

## Contratos de fronteira

| Contrato | Direção | Outro lado | Auth | Schema (onde está) | Versão e compatibilidade | Idempotência e retentativa |
|---|---|---|---|---|---|---|
| Ferramentas MCP (stdio) | entrada | Claude Code | processo local | schemas `zod` em `server.js` | segue `version` do `plugin.json` | leituras idempotentes; `criar_tarefa` não é (a skill confere nomes com `listar_tarefas` antes); sem retentativa |
| API REST do Plane | saída | `${PLANE_BASE_URL}/api/v1/workspaces/${PLANE_WORKSPACE}` | header `X-API-Key` | states, labels e priority: `README.md`, seção 1 | API v1; `/work-items/` com queda para `/issues/` em instância antiga | mudar status é idempotente; criar card não é. Retentativa: 429 em qualquer chamada; 5xx, timeout e falha de rede só em `GET`. Descrição que falha ao gravar: o card vai para um state do grupo `cancelled` |
| git | saída | repositório local informado em `repo` | — | `git log --grep`, `git show --name-only`, `git status --short` | qualquer git com essas opções | somente leitura |
| Configuração | entrada | `userConfig` do plugin | — | `.claude-plugin/plugin.json` | — | — |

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
