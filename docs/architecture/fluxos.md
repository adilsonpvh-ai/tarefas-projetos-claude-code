# Fluxos

## Ciclo do card

Estados: `A fazer`, `Em andamento`, `Concluída`, `Arquivada` (`STATUSES` em `plane.js`), lidos pelo **grupo** do state do Plane (`unstarted`/`backlog`, `started`, `completed`, `cancelled`), não pelo nome.

| De | Para | Quem faz |
|---|---|---|
| (novo) | A fazer | `criar_tarefa` |
| A fazer | Em andamento | `iniciar_tarefa`, `proxima_tarefa` ou `ler_tarefa` com `iniciar: true` (só depois do ok do usuário) |
| qualquer, exceto Arquivada | Concluída | `fechar_tarefa` com `CONCLUIDA` (marca todos os critérios) |
| qualquer, exceto Arquivada | Em andamento | `fechar_tarefa` com `PARCIAL` (marca os atendidos e grava "O que falta") |
| qualquer, exceto Arquivada | A fazer | `fechar_tarefa` com `NAO_CONCLUIDA` (grava "O que falta") |
| qualquer | Arquivada | só à mão no Plane; o MCP não arquiva |

## O que nunca pode acontecer

- O MCP alterar um card Arquivado (`fechar_tarefa` recusa).
- `iniciar_tarefa` mudar um card que não está "A fazer" (recusa com erro). `proxima_tarefa` e `ler_tarefa` deixam o status como está.
- `proxima_tarefa` devolver card "A fazer" com dependência que não está Concluída ou Arquivada (`pickNext` em `queue.js`). Card "Em andamento" é retomado antes de qualquer "A fazer", sem reconferir dependências: já foi iniciado.
- Card criado sem corpo ficar na fila: se a gravação da descrição falha, `criar_tarefa` move o card para um state do grupo `cancelled`.
- `fechar_tarefa` gravar parte e recusar o resto: a entrada é validada antes da primeira gravação.
- Card criado com Área, Especialista ou Tipo de prompt que o projeto não tem (`criar_tarefa` recusa e lista as opções do projeto).
- Card ir para Concluída sem evidência de todos os critérios. **Garantido só pela skill:** o código aceita `CONCLUIDA` sem conferir.
- Reabrir um card Concluído sem pedido do usuário. **Garantido só pela skill:** `fechar_tarefa` aceita card Concluído.

## Execução de uma tarefa (skill)

1. `proxima_tarefa` ou `ler_tarefa`, sem iniciar: o Claude mostra `antes_de_executar` (IA recomendada com `/model` e `/effort`, skills e MCP do card) e espera o ok. Regra também nas `instructions` do servidor MCP.
2. Depois do ok: `iniciar_tarefa` põe o card em Em andamento. Se `proxima_tarefa` veio com `retomada: true`, o card já estava Em andamento: `conferir_tarefa` mostra o que já foi feito e só o resto é executado.
3. O Claude executa o prompt do card; commits `SIGLA-N descrição` e `fecha SIGLA-N` (ex.: `APP-12`).
4. `conferir_tarefa` lê os commits; o Claude confere cada critério.
5. `fechar_tarefa` na mesma resposta, sem pedir confirmação: tudo com evidência → Concluída; pendência → PARCIAL.
