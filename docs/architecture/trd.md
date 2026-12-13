# Requisitos técnicos e contratos

## Limites com número (do código)

| Limite | Valor | Onde |
|---|---|---|
| Prints por card | até 10 | `server.js` (`prints`) |
| Tamanho de cada print | até 20 MB (envio simples do Notion) | `notion.js` (`MAX_UPLOAD`) |
| Formatos de print | png, jpg, webp, gif, conferidos pela assinatura do arquivo | `notion.js` (`isImageData`) |
| Prompt do card | mínimo 200 caracteres e as 9 seções do esqueleto | `server.js` (`criar_tarefa`) |
| Texto por bloco do Notion | dividido a cada 1900 caracteres | `notion.js` (`chunk`) |
| Blocos por gravação | lotes de 90 | `notion.js` (`createTask`) |
| Saída do git lida | até 4 MB | `server.js` (`conferir_tarefa`) |
| Tempo limite por chamada ao Notion | 30 s | `notion.js` (`TIMEOUT_MS`) |
| Tentativas por chamada ao Notion | até 3; espera o `Retry-After` (máx. 30 s) ou 1 s e 2 s | `notion.js` (`TENTATIVAS`, `retryDelay`) |

Não há requisito de latência ou volume definido.

## Contratos de fronteira

| Contrato | Direção | Outro lado | Auth | Schema (onde está) | Versão e compatibilidade | Idempotência e retentativa |
|---|---|---|---|---|---|---|
| Ferramentas MCP (stdio) | entrada | Claude Code | processo local | schemas `zod` em `server.js` | segue `version` do `plugin.json` | leituras idempotentes; `criar_tarefa` não é (a skill confere nomes com `listar_tarefas` antes); sem retentativa |
| API REST do Notion | saída | `api.notion.com/v1` | `Bearer NOTION_TOKEN` | propriedades das bases: `README.md`, seção 1 | header `Notion-Version: 2022-06-28` | mudar status é idempotente; criar card não é. Retentativa: 429 em qualquer chamada; 5xx, timeout e falha de rede só em leitura (GET e `/query`). Corpo do card que falha ao gravar: card vai para a lixeira |
| Upload de arquivo do Notion | saída | `/v1/file_uploads` | idem | `notion.js` (`uploadImage`) | idem | só 429 é repetido; o upload ocorre antes de criar o card |
| git | saída | repositório local informado em `repo` | — | `git log --grep`, `git show --name-only`, `git status --short` | qualquer git com essas opções | somente leitura |
| Configuração | entrada | `userConfig` do plugin | — | `.claude-plugin/plugin.json` | — | — |

## Ferramentas MCP

| Ferramenta | Grava no Notion? |
|---|---|
| `listar_projetos`, `listar_tarefas`, `conferir_tarefa` | não |
| `proxima_tarefa` | sim, status "Em andamento" (exceto com `iniciar: false`) |
| `ler_tarefa` | só com `iniciar: true` |
| `iniciar_tarefa` | sim, status |
| `criar_tarefa` | sim, card novo, corpo e prints |
| `fechar_tarefa` | sim, critérios marcados, nota "O que falta" e status |

As transições de status estão em `fluxos.md`.
