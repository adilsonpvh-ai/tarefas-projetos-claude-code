# tarefas-projetos-claude-code

Este repositório é código próprio em desenvolvimento, não um "sistema analisado".
As regras de somente leitura e de "só entregar prompts" do `../CLAUDE.md` (pasta "Projetos - IA") **não se aplicam aqui**:
neste repositório pode editar arquivos, instalar dependências, commitar e dar push (sempre a pedido).

## O que é
- `mcp-tarefas-projetos/`: servidor MCP legado (stdio, Node 18+, ESM) que lê e grava cards num cofre do Obsidian. Fora do plugin desde a 5.0.0 (ADR 0007): só roda registrado à mão.
  - `server.js`: registra as ferramentas de `tools.js` e conecta no stdio. `tools.js`: as ferramentas MCP (handlers e schemas). `obsidian.js`: o cofre (projetos, cards, frontmatter, markdown). `queue.js`: regra da próxima tarefa (`pickNext`).
- `skill/tarefas-projetos/SKILL.md`: skill da fila de cards no Plane, pelo MCP `plane-projetos-ia`. Fora do plugin de propósito (sem `"skills"` no `plugin.json`): o hook `SessionStart` (`hooks/hooks.json`) a instala como skill pessoal em `~/.claude/skills/tarefas-projetos/` para o comando ser só `/tarefas-projetos` (ADR 0006). Detalhes em `references/`.
- `skills/prompt-master/`: cópia da skill `prompt-master` (github.com/nidhinjs/prompt-master, MIT, v1.8.2, LICENSE incluída), carregada pelo plugin em todo projeto; redige o conteúdo dos prompts dos cards. Para atualizar, copie a nova versão por cima e confira que o esqueleto de 9 seções continua mandando.
- `.claude-plugin/`: `plugin.json` (plugin = skills e hooks, sem MCP nem configuração) e `marketplace.json` (este repo é o marketplace `adilsonpvh-ai`).
- Remoto: `github.com/adilsonpvh-ai/tarefas-projetos-claude-code` (privado).
- Obsidian: TPM

## Docs
- Antes de codar, leia `docs/INDEX.md` e só o doc que ele indicar.
- `docs/` é referência, não ordem: não execute runbook nem retome plano sem pedido explícito.
- Docs: layout novo · Tipo: CLI / ferramenta (servidor MCP) · Módulos: nenhum

## Comandos (na raiz do repositório)
- Instalar: `NODE_OPTIONS=--use-system-ca npm ci`
- Testar: `npm test`
- Rodar o MCP legado: `node mcp-tarefas-projetos/server.js` (precisa de `OBSIDIAN_VAULT` no ambiente: a pasta do cofre)
- Sem bundle: o Claude Code instala as dependências do `package.json` + `package-lock.json` da raiz ao instalar o plugin. Mantenha os dois na raiz, só com dependências do registro npm. A cada versão, aumente `version` em `.claude-plugin/plugin.json`.

## Regras
- Cards: criar sempre de cima para baixo, na sequência de execução (etapa 1 primeiro): o número do card segue a ordem de criação. Card de teste por último.
- Sem segredo no código: o MCP legado lê `OBSIDIAN_VAULT` e só usa rede se o Plane estiver configurado (`PLANE_API_KEY`, `PLANE_BASE_URL`, `PLANE_WORKSPACE`, ADR 0005). Não commite o cofre nem `.env`.
- Cópia de uso do MCP legado: `C:\Users\adils\mcp\tarefas-projetos-claude-code`. Depois de push, atualize-a com `git pull` + `npm ci` (na raiz).
