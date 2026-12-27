# 0001 · Skill instalada como skill pessoal, fora do plugin
Status: Aceito (a cópia manual no Claude Code foi superada pelo ADR 0006; o MCP saiu do plugin no ADR 0007)
Data: 2026-12-12
Escopo: global

## Contexto
O Claude Code sempre prefixa as skills de plugin com o nome do plugin: dentro do plugin, a skill aparecia como `/tarefas-projetos:tarefas-projetos`. O usuário quer o comando só como `/tarefas-projetos`. Não há opção no `plugin.json` nem no frontmatter que remova o prefixo (docs do Claude Code: skills e plugins-reference).

## Decisão
O `plugin.json` não declara `skills`: o plugin distribui só o MCP. A skill continua versionada em `skill/tarefas-projetos/SKILL.md` e é copiada para `~/.claude/skills/tarefas-projetos/`, onde aparece como `/tarefas-projetos`.

## Alternativas descartadas
- Manter no plugin: o nome com prefixo era justamente o problema.
- Manter nos dois lugares: o menu mostraria os dois comandos, e a cópia do plugin não pode ser escondida.

## Consequências
- A skill não se atualiza com o plugin: a cada mudança em `SKILL.md` é preciso copiar de novo (README, passo 4 da instalação).
- `${user_config.*}` só é substituído em skill de plugin. A skill não pode mais ler configuração assim: o que ela precisa saber vem do MCP (ex.: as opções do projeto, em `opcoes_projeto`).
