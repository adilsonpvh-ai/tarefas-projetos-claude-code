# Memória

## Armadilhas vigentes

- A skill não vem no plugin (ADR 0001): depois de mudar `skill/tarefas-projetos/SKILL.md`, copie para `~/.claude/skills/tarefas-projetos/`.
- `${user_config.*}` não é substituído em skill pessoal. Informação de configuração que a skill precisa sai do MCP (ex.: `revisao_codex` em `listar_tarefas`).
- A versão fica em quatro lugares: `.claude-plugin/plugin.json`, `package.json`, `server.js` (`McpServer`) e o `package-lock.json` (`npm install --package-lock-only` atualiza).
- `fechar_tarefa` aceita reabrir card Concluída e aceita `CONCLUIDA` sem conferir nada: a proteção está só na skill.
- `createTask` não é atômico: se a gravação do corpo falhar, ele manda o card para a lixeira do Notion; se nem isso der certo, o erro traz o link para apagar à mão.
- Escrita no Notion com 5xx ou timeout não é repetida de propósito (pode ter sido gravada); só leitura e 429 são repetidos.
- Dois cards "Em andamento" no mesmo projeto (ex.: duas sessões): `proxima_tarefa` devolve o primeiro pelo nome nas duas.
- `server.js` não tem teste unitário (conecta ao stdio ao importar): valide com o `tools/list` de `operations/quality.md`.
- Com inspeção HTTPS na máquina, `npm ci` precisa de `NODE_OPTIONS=--use-system-ca`.

## Diário

2026-12-12 [decisão] Skill sai do plugin para o comando ser só `/tarefas-projetos` (ADR 0001). Status automático: começar põe "Em andamento", terminar sem pendência põe "Concluída" (v2.2.0).
2026-12-12 [docs] Criado `docs/` no padrão padrao-docs.
2026-12-12 [decisão] Revisão do sistema: fila retoma card "Em andamento", Notion com tempo limite e retentativa, card incompleto vai para a lixeira, `fechar_tarefa` valida antes de gravar (v2.3.0).
2026-12-14 [decisão] Orientação antes de executar: o Claude mostra IA recomendada e skills/MCP e espera o ok; `proxima_tarefa` deixa de iniciar por padrão; regra nas `instructions` do MCP. Causa: o padrão `iniciar = true` e o `como_seguir` "Siga o prompt" venciam a regra do CLAUDE.md pessoal (v2.4.0).
