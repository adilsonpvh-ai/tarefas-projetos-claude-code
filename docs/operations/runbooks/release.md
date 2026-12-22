# Publicar e reverter versão do plugin
> EXECUÇÃO HUMANA · Ambiente: GitHub (marketplace `adilsonpvh-ai`) e máquina do usuário · Risco: altera
> Testado em: NÃO TESTADO (publicação feita em 2026-12-12 na v2.2.0; o rollback nunca foi executado)
Quando usar: versão nova pronta no `main` local, ou versão publicada com defeito.

## Pré-requisitos
- Push no repositório `adilsonpvh-ai/tarefas-projetos-claude-code` (credencial do git da máquina).
- Critério de pronto de `operations/quality.md` cumprido.

## Destino: marketplace GitHub (plugin do Claude Code)

### Pré-checagens (Git Bash, na raiz do repo)
1. `npm test` → `pass 28`, `fail 0` (ou o total atual).
2. `grep -n '"version"' .claude-plugin/plugin.json package.json && sed -n 1,10p package-lock.json | grep version && grep -n "version:" mcp-tarefas-projetos/server.js` → o mesmo número novo em todos.
3. `CHANGELOG.md` com a entrada da versão.

### Publicar
1. `git commit` com a mensagem terminando em `(vX.Y.Z)`.
2. `git tag -a vX.Y.Z -m "vX.Y.Z"` (tag anotada, como as anteriores).
3. `git push origin main --tags`.
4. Na máquina do usuário, no Claude Code: `/plugin marketplace update adilsonpvh-ai`, depois `/plugin` > tarefas-projetos > atualizar, depois `/reload-plugins`.
5. Se `SKILL.md` mudou: `cp ~/.claude/plugins/marketplaces/adilsonpvh-ai/skill/tarefas-projetos/SKILL.md ~/.claude/skills/tarefas-projetos/`.
6. Cópia de uso do desenvolvedor: `cd /c/Users/adils/mcp/tarefas-projetos-claude-code && git pull && NODE_OPTIONS=--use-system-ca npm ci`.

### Verificar
- `/mcp` mostra `tarefas-projetos` conectado.
- Pedir "lista os projetos": `listar_projetos` responde sem erro.
- O menu `/` mostra `/tarefas-projetos` e não mostra `/tarefas-projetos:tarefas-projetos`.

## Rollback
O marketplace instala o que está no `main`: não há como apontar para uma versão antiga.
1. `git revert <commit da versão>` (sem reescrever histórico, sem `push --force`).
2. Aumente `version` de novo (ex.: 2.2.1): o número publicado não é reutilizado, para o Claude Code oferecer a atualização.
3. Siga "Publicar" a partir do passo 1.

### O que NÃO é revertido
- Arquivos criados ou alterados no cofre pela versão com defeito (cards novos, status, critérios marcados, notas "O que falta"): confira no Obsidian ou no git do cofre, se houver.
- A skill pessoal já copiada: copie de novo depois da reversão.
- A cópia de uso, até o próximo `git pull`.
