# Fluxos

## Ciclo do card

Estados: `A fazer`, `Em andamento`, `Concluída`, `Arquivada` (`STATUSES` em `notion.js`).

| De | Para | Quem faz |
|---|---|---|
| (novo) | A fazer | `criar_tarefa` |
| A fazer | Em andamento | `proxima_tarefa` (padrão), `ler_tarefa` com `iniciar: true`, `iniciar_tarefa` |
| qualquer, exceto Arquivada | Concluída | `fechar_tarefa` com `CONCLUIDA` (marca todos os critérios) |
| qualquer, exceto Arquivada | Em andamento | `fechar_tarefa` com `PARCIAL` (marca os atendidos e grava "O que falta") |
| qualquer, exceto Arquivada | A fazer | `fechar_tarefa` com `NAO_CONCLUIDA` (grava "O que falta") |
| qualquer | Arquivada | só à mão no Notion; o MCP não arquiva |

## O que nunca pode acontecer

- O MCP alterar um card Arquivado (`fechar_tarefa` recusa).
- `iniciar_tarefa` mudar um card que não está "A fazer" (recusa com erro). `proxima_tarefa` e `ler_tarefa` deixam o status como está.
- `proxima_tarefa` devolver card "A fazer" com dependência que não está Concluída ou Arquivada (`pickNext` em `queue.js`). Card "Em andamento" é retomado antes de qualquer "A fazer", sem reconferir dependências: já foi iniciado.
- Card criado sem corpo ficar na fila: se a gravação do corpo falha, `criar_tarefa` manda o card para a lixeira do Notion.
- `fechar_tarefa` gravar parte e recusar o resto: a entrada é validada antes da primeira gravação.
- Card criado sem a revisão do Codex quando ela está ligada (`criar_tarefa` recusa).
- Card ir para Concluída sem evidência de todos os critérios. **Garantido só pela skill:** o código aceita `CONCLUIDA` sem conferir.
- Reabrir um card Concluído sem pedido do usuário. **Garantido só pela skill:** `fechar_tarefa` aceita card Concluído.

## Execução de uma tarefa (skill)

1. `proxima_tarefa` ou `ler_tarefa(iniciar: true)`: card vai para Em andamento. Se `proxima_tarefa` vier com `retomada: true`, o card já estava Em andamento: `conferir_tarefa` mostra o que já foi feito e só o resto é executado.
2. O Claude executa o prompt do card; commits `TAR-N descrição` e `fecha TAR-N`.
3. `conferir_tarefa` lê os commits; o Claude confere cada critério.
4. `fechar_tarefa` na mesma resposta, sem pedir confirmação: tudo com evidência → Concluída; pendência → PARCIAL.
