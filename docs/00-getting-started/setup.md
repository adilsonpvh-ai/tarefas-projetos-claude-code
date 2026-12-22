# Setup

## Pré-requisitos

- Node.js 18 ou superior (`engines` do `package.json`).
- git (usado por `conferir_tarefa`).
- Para rodar contra um cofre de verdade: a pasta de um cofre do Obsidian que já exista (os testes usam um cofre temporário e não precisam dela).

## Instalação e testes (na raiz do repositório)

| Passo | Git Bash | PowerShell |
|---|---|---|
| Instalar | `NODE_OPTIONS=--use-system-ca npm ci` | `$env:NODE_OPTIONS='--use-system-ca'; npm ci` |
| Testar | `npm test` | `npm test` |
| Checar sintaxe do servidor | `node --check mcp-tarefas-projetos/server.js` | igual |

`NODE_OPTIONS=--use-system-ca` só é necessário no `npm ci`, quando há inspeção HTTPS (antivírus ou proxy) na máquina; o servidor não usa rede.

Não há etapa de build: o código roda direto de `mcp-tarefas-projetos/`.

## Rodar o servidor

`node mcp-tarefas-projetos/server.js` (fala MCP por stdin/stdout; em uso normal quem o inicia é o Claude Code, pelo plugin).

## Variáveis de ambiente

Não há `.env.example`. A lista é o bloco `mcpServers.tarefas-projetos.env` de `.claude-plugin/plugin.json`, preenchido pelo `userConfig` do plugin:

| Variável | Obrigatória | Para quê |
|---|---|---|
| `OBSIDIAN_VAULT` | sim | Pasta do cofre do Obsidian (vem do `userConfig` `obsidian_vault`, tipo `directory`). Tem de existir; cada projeto vira uma pasta dentro dela |

## Skill

A skill não vem no plugin (ADR 0001). Depois de alterar `skill/tarefas-projetos/SKILL.md`, copie para a skill pessoal:
`cp skill/tarefas-projetos/SKILL.md ~/.claude/skills/tarefas-projetos/`
