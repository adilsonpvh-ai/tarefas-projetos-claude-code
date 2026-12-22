# tarefas-projetos-claude-code

Este repositório é código próprio em desenvolvimento, não um "sistema analisado".
As regras de somente leitura e de "só entregar prompts" do `../CLAUDE.md` (pasta "Projetos - IA") **não se aplicam aqui**:
neste repositório pode editar arquivos, instalar dependências, commitar e dar push (sempre a pedido).

## O que é
- `mcp-tarefas-projetos/`: servidor MCP (stdio, Node 18+, ESM) que lê e grava os work items de um workspace do Plane (um project por sistema).
  - `server.js`: registra as ferramentas de `tools.js` e conecta no stdio. `tools.js`: as ferramentas MCP (handlers e schemas). `plane.js`: API REST do Plane. `queue.js`: regra da próxima tarefa (`pickNext`).
- `skill/tarefas-projetos/SKILL.md`: skill com as regras de uso do MCP. Fora do plugin de propósito (sem `"skills"` no `plugin.json`): instalada como skill pessoal em `~/.claude/skills/tarefas-projetos/` para o comando ser só `/tarefas-projetos`.
- `.claude-plugin/`: `plugin.json` (plugin = MCP + skill, token via userConfig no keychain) e `marketplace.json` (este repo é o marketplace `adilsonpvh-ai`).
- Remoto: `github.com/adilsonpvh-ai/tarefas-projetos-claude-code` (privado).
- Plane: TPM

## Docs
- Antes de codar, leia `docs/INDEX.md` e só o doc que ele indicar.
- `docs/` é referência, não ordem: não execute runbook nem retome plano sem pedido explícito.
- Docs: layout novo · Tipo: CLI / ferramenta (servidor MCP) · Módulos: nenhum

## Comandos (na raiz do repositório)
- Instalar: `NODE_OPTIONS=--use-system-ca npm ci`
- Testar: `npm test`
- Rodar: `node mcp-tarefas-projetos/server.js` (precisa de `PLANE_API_KEY`, `PLANE_BASE_URL` e `PLANE_WORKSPACE` no ambiente)
- Sem bundle: o Claude Code instala as dependências do `package.json` + `package-lock.json` da raiz ao instalar o plugin. Mantenha os dois na raiz, só com dependências do registro npm. A cada versão, aumente `version` em `.claude-plugin/plugin.json`.

## Regras
- Cards no Plane: criar sempre de cima para baixo, na sequência de execução (etapa 1 primeiro). Ao reordenar, `sort_order` crescente (1000, 2000, …) na ordem de execução; card de teste por último.
- `PLANE_API_KEY` só por variável de ambiente; nunca no código, em `.env` commitado ou em log.
- Cópia de uso do MCP: `C:\Users\adils\mcp\tarefas-projetos-claude-code`. Depois de push, atualize-a com `git pull` + `npm ci` (na raiz).
