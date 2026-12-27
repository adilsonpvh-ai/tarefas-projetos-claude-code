# 0007 · Cards no Plane, pela skill e pelo MCP do Plane
Status: Aceito
Data: 2026-12-27
Escopo: global

## Contexto
O usuário passou a manter os cards no Plane (`plane.iaamo.org`, workspace `projetos-ia`), onde também orquestra os agentes (`/puxar-plane`). A instrução global dele manda usar o MCP `plane-projetos-ia` e não o cofre. A skill e o plugin ainda mandavam criar e ler cards no cofre do Obsidian (ADR 0003), com o Plane só como cópia (ADR 0005).

## Decisão
O Plane é a fonte dos cards. A skill usa o MCP do Plane configurado no cliente, direto, no formato de card que o projeto FA já usa. O plugin deixa de registrar o MCP `tarefas-projetos` e de pedir configuração (`mcpServers` e `userConfig` saem do `plugin.json`). Versão 5.0.0.
- O ID é o do Plane (`SIGLA-N`); o projeto é achado pelo `identifier` ou pela linha `Origem:` da descrição.
- Card executado e conferido na sessão vai para Done; o do `/puxar-plane` para em "Em revisão".
- O diagnóstico é um item `Diagnóstico` em Backlog, fora da fila.
- O código do MCP e os testes dele continuam no repositório, para quem registrar o servidor à mão.

## Alternativas descartadas
- Reescrever o MCP com o Plane como armazenamento: código novo de API para o que o MCP oficial do Plane já faz.
- Manter o cofre como fonte e a cópia do ADR 0005: contraria a instrução do usuário, e o card mudado no Plane só voltava como status.
- Apagar o código do MCP: não foi pedido, e os cards que só existem no cofre ficariam sem ferramenta.

## Consequências
- Ficha antes de executar, ok antes de gravar e "Done só com commit" viram só texto da skill: nenhum código impede.
- A troca automática de modelo (ADR 0004) para de acontecer: o mod só reage às ferramentas do MCP `tarefas-projetos`. Voltam `/model` e `/effort`.
- A skill fica presa ao workspace `projetos-ia`; para outro, edita-se o `SKILL.md`.
- Cards que só existem no cofre não foram migrados.
- O Segundo Cérebro continua lendo siglas e cards concluídos do cofre: o que for feito no Plane não entra nele.
- Codex e Antigravity precisam do MCP do Plane configurado neles.
- Voltar atrás: `git revert` desta versão, aumentar `version` e publicar.
