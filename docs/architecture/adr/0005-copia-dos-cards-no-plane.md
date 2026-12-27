# 0005 · Cópia opcional dos cards no Plane, para o Orca
Status: Substituído por 0007
Data: 2026-12-26
Escopo: global

## Contexto
O usuário orquestra os agentes no Orca a partir da fila de um Plane self-hosted (`/puxar-plane`, `/orquestrar`). Os cards nascem no cofre do Obsidian (ADR 0003), então não apareciam nessa fila.

## Decisão
O cofre continua a fonte dos cards. `mcp-tarefas-projetos/plane.js` copia para o Plane, pela API REST e sem biblioteca, quando `PLANE_API_KEY`, `PLANE_BASE_URL` e `PLANE_WORKSPACE` estão preenchidas (`userConfig`, a chave como `sensitive`). Sem elas, o comportamento é o da 4.14.0.
- Projeto e itens são achados por `external_source: "obsidian"` + `external_id` (sigla, `SIGLA-NN`, `SIGLA-NN-TIPO`). Repetir o envio cria só o que falta e não reescreve item existente.
- Projeto criado à mão é casado pela linha `Origem:`, a mesma que o `/puxar-plane` usa.
- Card dividido em partes (ex.: API e TELA) vira um item pai e um sub-item por parte, com agente (etiqueta), onda (no título), branch, arquivos permitidos, restrições do orquestrador, critérios e validação. As partes ficam no próprio card, na seção `## Partes para o Orca`.
- Só entra em Todo o item da menor onda aberta, sem dependência pendente; card sem onda nasce em Backlog.
- Ordem: sem relações nativas (a edição self-hosted responde 404), vai no título `Onda NN` e na linha "Depende de".
- Só o status volta do Plane, e ele ganha: `plane_status` guarda o que foi visto lá (`pai|efetivo`); mudou no Plane, vale o Plane; não mudou, o cofre é empurrado. "Em revisão" conta como "Em andamento".
- Falha do Plane nunca derruba a operação no cofre: vira `aviso_plane`.

## Alternativas descartadas
- Voltar o Plane como backend: perde o que o ADR 0003 ganhou (arquivos legíveis, sem depender de rede).
- Skill que copia os cards pelo MCP do Plane: depende de o agente lembrar de copiar e não sincroniza status.
- Só enviar, sem trazer status: o card ficaria "A fazer" no cofre enquanto o Orca já o executou.

## Consequências
- O MCP passa a usar rede e uma credencial quando configurado; o texto dos cards vai para a instância do Plane.
- **Concluída no Plane fecha o card sem `fecha SIGLA-N` e sem conferir critérios.** Fica registrado no card (`## Status vindo do Plane`).
- Card movido no Plane para "Em andamento" passa a mostrar o prompt em `ler_tarefa` sem passar por `iniciar_tarefa`.
- Consultas passam a poder gravar status e mover a nota (só no projeto da sessão ou no selecionado).
- Nada promove item de Backlog para Todo depois do envio: a próxima onda é movida à mão no Plane, depois do merge.
- `enviar_plane` sem `projeto` lê os cards de todos os projetos; só grava `plane_status` e `plane_partes` no da sessão. Nos demais, item apagado no Plane volta num novo envio, e no primeiro contato vence o lado mais adiantado.
