# Memória

## Armadilhas vigentes

- A skill não vem no plugin (ADR 0001): depois de mudar `skill/tarefas-projetos/SKILL.md`, copie para `~/.claude/skills/tarefas-projetos/`.
- `${user_config.*}` não é substituído em skill pessoal. Informação de configuração que a skill precisa sai do MCP (ex.: as opções do projeto, em `opcoes_projeto`).
- A versão fica em quatro lugares: `.claude-plugin/plugin.json`, `package.json`, `server.js` (`McpServer`) e o `package-lock.json` (`npm install --package-lock-only` atualiza).
- `fechar_tarefa` aceita reabrir card Concluída e aceita `CONCLUIDA` sem conferir nada: a proteção está só na skill.
- `createTask` não é atômico: se a gravação da descrição falhar, ele move o card para um state do grupo `cancelled`; se nem isso der certo, o erro traz o ID para apagar à mão.
- Escrita no Plane com 5xx ou timeout não é repetida de propósito (pode ter sido gravada); só `GET` e 429 são repetidos.
- As opções de Área, Especialista e Prompt vêm das labels do project (`opcoesDoProjeto`); project sem labels usa `OPCOES_PADRAO` e `labelIds` cria as labels no primeiro card. Valor fora das labels existentes é recusado: para um valor novo, crie a label no Plane.
- A ida e volta dos critérios no `description_html` do Plane ainda não foi testada contra uma instância real (só com HTML simulado): ver o `// shortcut:` em `plane.js`.
- Dois cards "Em andamento" no mesmo projeto (ex.: duas sessões): `proxima_tarefa` devolve o primeiro pelo nome nas duas.
- `server.js` não tem teste unitário (conecta ao stdio ao importar): valide com o `tools/list` de `operations/quality.md`.
- Com inspeção HTTPS na máquina, `npm ci` precisa de `NODE_OPTIONS=--use-system-ca`.

## Diário

2026-12-12 [decisão] Skill sai do plugin para o comando ser só `/tarefas-projetos` (ADR 0001). Status automático: começar põe "Em andamento", terminar sem pendência põe "Concluída" (v2.2.0).
2026-12-12 [docs] Criado `docs/` no padrão padrao-docs.
2026-12-12 [decisão] Revisão do sistema: fila retoma card "Em andamento", chamadas com tempo limite e retentativa, card incompleto é descartado, `fechar_tarefa` valida antes de gravar (v2.3.0).
2026-12-14 [decisão] Orientação antes de executar: o Claude mostra IA recomendada e skills/MCP e espera o ok; `proxima_tarefa` deixa de iniciar por padrão; regra nas `instructions` do MCP. Causa: o padrão `iniciar = true` e o `como_seguir` "Siga o prompt" venciam a regra do CLAUDE.md pessoal (v2.4.0).
2026-12-21 [decisão] Os 4 sistemas que estavam no Notion (EDUCESC, Pagamentos IAAMO, Site IAAMO, Sistema Internato) não são migrados: o Plane começa do zero, um project por sistema conforme forem analisados. O Notion fica como histórico, somente leitura. Causa: os IDs mudam de TAR-N global para SIGLA-N por projeto, então as referências entre cards e nos commits antigos não acompanhariam de qualquer forma.
2026-12-21 [decisão] Troca do Notion pelo Plane, só na camada de API (`notion.js` → `plane.js`); as 8 ferramentas, a fila e as travas continuam. O ID passa a ser o do Plane (`SIGLA-N`, por projeto) e o status é lido pelo grupo do state. `prints` deixa de existir (v3.0.0).
