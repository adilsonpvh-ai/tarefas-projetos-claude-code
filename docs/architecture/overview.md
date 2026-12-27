# Visão geral

## Blocos

| Bloco | Papel |
|---|---|
| `mcp-tarefas-projetos/server.js` | Só registra as ferramentas de `tools.js` no SDK MCP (com o tratamento de erro) e conecta no stdio. |
| `mcp-tarefas-projetos/tools.js` | As ferramentas MCP (schemas `zod` e handlers): aplicam as regras de status e chamam `obsidian.js` e `git`. Sem efeito ao importar, por isso os testes as chamam direto. |
| `mcp-tarefas-projetos/obsidian.js` | Acesso ao cofre (arquivos `.md`, sem rede): lista e cria projetos (`_projeto.md`), lê e grava cards (`SIGLA-NN - Título.md`, frontmatter e corpo markdown), numera o card novo, troca status e critérios. |
| `mcp-tarefas-projetos/plane.js` | Cópia opcional dos cards no Plane e sincronização de status (ADR 0005). |
| `mcp-tarefas-projetos/queue.js` | `pickNext`: função pura que escolhe a próxima tarefa liberada. |
| `skill/tarefas-projetos/SKILL.md` | Fluxo compartilhado entre Claude Code, Codex e Antigravity. Instalada como skill pessoal; no Claude Code, pelo hook `SessionStart` do plugin (ADR 0001 e 0006). |
| `hooks/register.ts` | Mod do Claude Code: troca modelo e esforço da sessão pela IA recomendada do card (ADR 0004). |
| `scripts/segundo-cerebro.mjs` | Instala os hooks pessoais de início de solicitação e fim de resposta no Codex e Claude Code. Usa as siglas e os cards concluídos do cofre das tarefas e grava memórias em `Segundo Cérebro/Projetos`, no mesmo cofre ou no indicado em `~/.codex/segundo-cerebro/cofres.json`. |
| `.claude-plugin/` | `plugin.json` (MCP e `userConfig`) e `marketplace.json` (este repo é o marketplace `adilsonpvh-ai`). |

## Dependências externas

| Dependência | Crítica? | O que para se cair |
|---|---|---|
| Pasta do cofre (`OBSIDIAN_VAULT`) | sim | Todas as ferramentas, exceto a parte de git do `conferir_tarefa`. |
| Plane (instância do usuário) | não | Só a cópia e o status; o cofre segue funcionando. |
| git local | não | `conferir_tarefa`. |
| Pacotes npm `@modelcontextprotocol/sdk` e `zod` | sim | O servidor não sobe sem eles. |

## Onde roda

| Componente | Onde roda | Ambientes | Dados e estado | Como chega lá | Logs, métricas e alertas |
|---|---|---|---|---|---|
| Servidor MCP | Máquina do usuário, processo filho do Claude Code, do Codex ou do Antigravity (stdio) | Um processo local por conexão | Cards e projetos ficam nos arquivos `.md` do cofre | Plugin no Claude Code; clone com dependências npm e `cwd` por repositório no Codex ou `mcp_config.json` no Antigravity | Os erros voltam como resultado da ferramenta (`isError`) |
| Skill | `~/.claude/skills/tarefas-projetos/` ou `~/.agents/skills/tarefas-projetos/` (Codex e Antigravity) | — | — | Instalador do repositório ou Skills CLI (`npx skills`) | — |
| Cópia de uso do desenvolvedor | `C:\Users\adils\mcp\tarefas-projetos-claude-code` | — | — | `git pull` + `npm ci` | — |

## Conceitos transversais

- **Erros:** `server.js` captura toda exceção das ferramentas e devolve `isError` com `Erro: <mensagem>`; as mensagens dizem o que fazer (ex.: `OBSIDIAN_VAULT` não definido).
- **Datas:** a nota "O que falta" é datada com `toISOString().slice(0, 10)`, ou seja, data em UTC.
- **Idioma:** mensagens e textos gravados em português do Brasil.
- **Auth:** no cofre, o acesso do usuário do sistema operacional; no Plane, a chave da API (ver `operations/security.md`).
