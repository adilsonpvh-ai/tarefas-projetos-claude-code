# Visão geral

## Blocos

| Bloco | Papel |
|---|---|
| `mcp-tarefas-projetos/server.js` | Só registra as ferramentas de `tools.js` no SDK MCP (com o tratamento de erro) e conecta no stdio. |
| `mcp-tarefas-projetos/tools.js` | As 11 ferramentas MCP (schemas `zod` e handlers): aplicam as regras de status e chamam `plane.js` e `git`. Sem efeito ao importar, por isso os testes as chamam direto. |
| `mcp-tarefas-projetos/plane.js` | Cliente da API REST do Plane: resolve project e state (cria os 5 states que faltam: A fazer, Em andamento, Concluída, Arquivada, Cancelada), consulta e cria work items, lê e grava `description_html`. |
| `mcp-tarefas-projetos/queue.js` | `pickNext`: função pura que escolhe a próxima tarefa liberada. |
| `skill/tarefas-projetos/SKILL.md` | Regras de uso para o Claude (próxima, criar, conferir, ver a tela). Instalada como skill pessoal, fora do plugin (ADR 0001). |
| `.claude-plugin/` | `plugin.json` (MCP, `userConfig`, hosts de rede) e `marketplace.json` (este repo é o marketplace `adilsonpvh-ai`). |

## Dependências externas

| Dependência | Crítica? | O que para se cair |
|---|---|---|
| API do Plane (`PLANE_BASE_URL`) | sim | Todas as ferramentas, exceto a parte de git do `conferir_tarefa`. |
| git local | não | `conferir_tarefa`. |
| Pacotes npm `@modelcontextprotocol/sdk` e `zod` | sim | O servidor não sobe sem eles. |

## Onde roda

| Componente | Onde roda | Ambientes | Dados e estado | Como chega lá | Logs, métricas e alertas |
|---|---|---|---|---|---|
| Servidor MCP | Máquina do usuário, processo filho do Claude Code (stdio) | Só o da máquina; não há teste nem produção separados | Nenhum estado local; tudo fica no Plane | Push no `main` do GitHub → `/plugin marketplace update` + atualizar plugin (`operations/runbooks/release.md`) | Sem logs nem métricas; erros voltam como resultado da ferramenta (`isError`) |
| Skill | `~/.claude/skills/tarefas-projetos/` na máquina do usuário | — | — | Cópia manual de `skill/tarefas-projetos/SKILL.md` | — |
| Cópia de uso do desenvolvedor | `C:\Users\adils\mcp\tarefas-projetos-claude-code` | — | — | `git pull` + `npm ci` | — |

## Conceitos transversais

- **Erros:** `server.js` captura toda exceção das ferramentas e devolve `isError` com `Erro: <mensagem>`; as mensagens dizem o que fazer (ex.: integração não conectada à página).
- **Datas:** a nota "O que falta" é datada com `toISOString().slice(0, 10)`, ou seja, data em UTC.
- **Idioma:** mensagens e textos gravados em português do Brasil.
- **Auth:** chave de API pessoal do Plane no cabeçalho `X-API-Key` (ver `operations/security.md`).
