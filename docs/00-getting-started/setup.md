# Setup

## Pré-requisitos

- Node.js 18 ou superior (`engines` do `package.json`).
- git (usado por `conferir_tarefa`).
- Para rodar contra o Notion de verdade: token de uma integração interna e o ID da base "Tarefas de projetos" (como obter: `README.md`, seções 1 e 2).

## Instalação e testes (na raiz do repositório)

| Passo | Git Bash | PowerShell |
|---|---|---|
| Instalar | `NODE_OPTIONS=--use-system-ca npm ci` | `$env:NODE_OPTIONS='--use-system-ca'; npm ci` |
| Testar | `npm test` | `npm test` |
| Checar sintaxe do servidor | `node --check mcp-tarefas-projetos/server.js` | igual |

`NODE_OPTIONS=--use-system-ca` só é necessário quando há inspeção HTTPS (antivírus ou proxy) na máquina.

Não há etapa de build: o código roda direto de `mcp-tarefas-projetos/`.

## Rodar o servidor

`node mcp-tarefas-projetos/server.js` (fala MCP por stdin/stdout; em uso normal quem o inicia é o Claude Code, pelo plugin).

## Variáveis de ambiente

Não há `.env.example`. A lista é o bloco `mcpServers.tarefas-projetos.env` de `.claude-plugin/plugin.json`, preenchido pelo `userConfig` do plugin:

| Variável | Obrigatória | Para quê |
|---|---|---|
| `NOTION_TOKEN` | sim | Segredo da integração do Notion (ver `operations/security.md`) |
| `NOTION_TASKS_DB` | sim | ID da base "Tarefas de projetos" |
| `NOTION_PROJECTS_DB` | não | ID da base de projetos; vazio: os projetos são descobertos pelas relações dos cards |
| `NOTION_RESPONSAVEL_ID` | não | Usuário do Notion gravado em "Responsável" nos cards novos |
| `TAREFAS_REVISAO_CODEX` | não | `true` exige parecer do Codex no `criar_tarefa` |

## Skill

A skill não vem no plugin (ADR 0001). Depois de alterar `skill/tarefas-projetos/SKILL.md`, copie para a skill pessoal:
`cp skill/tarefas-projetos/SKILL.md ~/.claude/skills/tarefas-projetos/`
