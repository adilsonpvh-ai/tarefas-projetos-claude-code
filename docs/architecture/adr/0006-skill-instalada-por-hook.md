# 0006 · Instalar a skill pessoal por um hook SessionStart do plugin
Status: Aceito (as instruções do servidor MCP saíram com o ADR 0007)
Data: 2026-12-26
Escopo: global

## Contexto
O ADR 0001 deixou a skill fora do plugin para o comando ser só `/tarefas-projetos`. O custo era rodar o instalador à mão na instalação e a cada atualização, e cópias velhas ficavam em uso sem aviso.

## Decisão
`hooks/hooks.json` declara, ao lado do mod, um hook `SessionStart` que roda `scripts/instalar-skill.mjs --quieto`. Ele copia a skill para `~/.claude/skills/tarefas-projetos/` só quando o conteúdo difere e só fala quando copia. Para o Claude carregá-la sem ser chamada, a descrição lista os pedidos do dia a dia e as instruções do servidor MCP mandam carregá-la antes das ferramentas.

## Alternativas descartadas
- Declarar a skill no plugin: volta o prefixo `/tarefas-projetos:tarefas-projetos`.
- Copiar dentro do mod: exigiria código próprio para o que o instalador já faz.

## Consequências
- Edições feitas direto na cópia instalada são sobrescritas na sessão seguinte.
- Na primeira instalação a skill pode só aparecer na sessão seguinte (não verificado).
- Codex e Antigravity não carregam o plugin: continuam com `npm run instalar-skill`.
- Desinstalar o plugin não apaga a cópia pessoal.
