# Setup

## Pré-requisitos

- Node.js 18 ou superior (`engines` do `package.json`).
- git (usado por `conferir_tarefa`).
- Para rodar contra o Plane de verdade: chave de API pessoal, URL da instância e slug do workspace (como obter: `README.md`, seções 1 e 2).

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
| `PLANE_API_KEY` | sim | Chave de API pessoal do Plane (ver `operations/security.md`) |
| `PLANE_BASE_URL` | sim | URL da instância (ex.: `https://app.plane.so`), sem barra no fim |
| `PLANE_WORKSPACE` | sim | Slug do workspace |
| `TAREFAS_REVISAO_CODEX` | não | `true` exige parecer do Codex no `criar_tarefa` |

## Skill

A skill não vem no plugin (ADR 0001). Depois de alterar `skill/tarefas-projetos/SKILL.md`, copie para a skill pessoal:
`cp skill/tarefas-projetos/SKILL.md ~/.claude/skills/tarefas-projetos/`
