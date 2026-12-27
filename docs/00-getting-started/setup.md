# Setup

## Pré-requisitos

- Node.js 18 ou superior (`engines` do `package.json`).
- git (usado por `conferir_tarefa`).
- Para usar a skill: o MCP do Plane (`plane-projetos-ia`) configurado no cliente.
- Para rodar o MCP legado contra um cofre de verdade: a pasta de um cofre do Obsidian que já exista (os testes usam um cofre temporário e não precisam dela).

## Instalação e testes (na raiz do repositório)

| Passo | Git Bash | PowerShell |
|---|---|---|
| Instalar | `NODE_OPTIONS=--use-system-ca npm ci` | `$env:NODE_OPTIONS='--use-system-ca'; npm ci` |
| Testar | `npm test` | `npm test` |
| Checar sintaxe do servidor | `node --check mcp-tarefas-projetos/server.js` | igual |

`NODE_OPTIONS=--use-system-ca` só é necessário no `npm ci`, quando há inspeção HTTPS (antivírus ou proxy) na máquina; o servidor não usa rede.

Não há etapa de build: o código roda direto de `mcp-tarefas-projetos/`.

## Rodar o MCP legado

`node mcp-tarefas-projetos/server.js` (MCP por stdin/stdout). O plugin não o registra: registre à mão no cliente ([README](../../README.md#mcp-legado-do-obsidian-fora-do-plugin)).

## Variáveis de ambiente

A skill não usa variável de ambiente. As abaixo são do MCP legado, definidas no registro dele no cliente.

| Variável | Obrigatória | Para quê |
|---|---|---|
| `OBSIDIAN_VAULT` | Só no MCP legado | Pasta existente do cofre. Fora do Codex, pode ficar em branco para detectar o cofre aberto no Obsidian |
| `TAREFAS_CLIENTE` | Não | Sobrescreve a detecção automática do cliente (`claude`, `codex` ou `antigravity`) usada para filtrar `ia_recomendada` na ficha |

## Skill

A mesma fonte em `skill/tarefas-projetos/` atende aos três clientes. No Claude Code o hook `SessionStart` do plugin instala e atualiza a cópia pessoal (ADR 0006); num clone, rode `npm run instalar-skill`, e nos outros clientes `npm run instalar-skill -- --codex` no Codex ou `npm run instalar-skill -- --antigravity` no Antigravity (ou via `npx skills add ./skill/tarefas-projetos --skill tarefas-projetos -a <cliente> -g`).
