# Fluxos

> Até "O que nunca pode acontecer", é o MCP legado, fora do plugin (ADR 0007). O fluxo da skill no Plane está em "Execução de uma tarefa (skill)".

## Ciclo do card

Estados: `A fazer`, `Em andamento`, `Concluída`, `Arquivada` (`STATUSES` em `obsidian.js`), gravados no campo `status` do frontmatter do card.

| De | Para | Quem faz |
|---|---|---|
| (novo) | A fazer | `criar_tarefa` |
| A fazer | Em andamento | `iniciar_tarefa` com `aprovado: true` (só depois do ok do usuário), em sessão vinculada ao projeto do card e com dependências Concluída ou Arquivada; é a única ferramenta que devolve o prompt de card "A fazer" |
| qualquer, exceto Arquivada | Concluída | `fechar_tarefa` com `CONCLUIDA` (marca todos os critérios) |
| qualquer, exceto Arquivada | Em andamento | `fechar_tarefa` com `PARCIAL` (marca os atendidos e grava "O que falta") |
| qualquer, exceto Arquivada | A fazer | `fechar_tarefa` com `NAO_CONCLUIDA` (grava "O que falta") |
| qualquer | Arquivada | só à mão no Obsidian (editar o `status` do card); o MCP não arquiva |

## Pasta do card

Só a transição de status move a nota para a pasta do novo status (`reescreve` em `obsidian.js`). Listar, ler, consultar a próxima tarefa e calcular o progresso não movem, não criam pasta e não reescrevem nada.

A transição **move primeiro e grava depois**. Se mover falhar, nada muda; se gravar falhar, a nota volta para a pasta anterior.

Nota fora da pasta do status (status mudado à mão no Obsidian, card antigo na raiz) continua visível, com o status do frontmatter. Para corrigir: arraste a nota no Obsidian para a pasta do status, ou deixe que a próxima transição (`iniciar_tarefa`, `fechar_tarefa`) a mova.

## Status do projeto

`criar_tarefa` e `fechar_tarefa` acertam, depois do card, o `status`, o `progresso` e o `atualizado_em` do `_projeto.md` e o bloco `## Andamento` do `SIGLA-00`:

| Cards | Status do projeto |
|---|---|
| todos Concluída ou Arquivada | Concluído |
| algum pendente, e o projeto estava Concluído | Em correção |
| algum Em andamento ou Concluída | Em correção |
| nos demais casos | o que já estava |

`mudar_status_projeto` grava o status escolhido pelo usuário (inclusive "Concluído" com card pendente) e recalcula o andamento. `iniciar_tarefa` não mexe no resumo.

## Falha no meio de uma gravação

| Falha | Fica no cofre | Recuperação |
|---|---|---|
| mover ou gravar o card (`iniciar_tarefa`, `fechar_tarefa`) | o card como estava (se nem a volta der certo, o erro diz onde a nota ficou) | repetir a operação |
| gravar card novo (`criar_tarefa`) | nenhum card; o número reservado fica pulado | repetir a operação |
| gravar `_projeto.md` ou `SIGLA-00` depois do card | o card pronto e o resumo atrasado | a resposta traz `aviso`; `mudar_status_projeto` recalcula pelos cards |
| processo encerrado no meio | nota íntegra (antiga ou nova); pode sobrar um `*.tmp`, e um card movido ainda com o status anterior | repetir a operação; apagar o `*.tmp` à mão |

A fila que ordena as gravações de `_projeto.md` e `SIGLA-00` vale dentro de um processo. Com dois clientes gravando no mesmo instante o resumo pode atrasar; o recálculo pelos cards o corrige.

## O que nunca pode acontecer

- O MCP alterar um card Arquivado (`fechar_tarefa` recusa).
- `iniciar_tarefa` mudar um card que não está "A fazer" (recusa com erro). `proxima_tarefa` e `ler_tarefa` deixam o status como está.
- `proxima_tarefa` devolver card "A fazer" com dependência que não está Concluída ou Arquivada, nem `iniciar_tarefa` iniciar um pelo ID (as duas usam `bloqueios` em `queue.js`; a recusa e a lista `bloqueadas` apontam pendentes, inexistentes e ciclos). Card "Em andamento" é retomado antes de qualquer "A fazer", sem reconferir dependências: já foi iniciado.
- Sessão sem projeto próprio gravar em projeto existente sem `selecionar_projeto`, ou iniciar card (`exigeSelecao` e `exigeVinculo` em `tools.js`).
- Card criado sem corpo ficar na fila: o card é publicado de uma vez a partir de um temporário (`criaNota`): ou existe inteiro, ou não existe. Nunca sobrescreve arquivo existente.
- Nota do cofre ficar pela metade: toda regravação substitui o arquivo inteiro de uma vez (`gravaNota`).
- Dois cards receberem o mesmo número, mesmo com vários processos criando ao mesmo tempo: `createTask` reserva o número antes de gravar (`reservaNumero`, arquivo exclusivo em `.reservas/`). A reserva não é apagada; se o processo morrer antes de gravar o card, o número fica pulado e a próxima criação usa o seguinte.
- Ler ou gravar pelo ID quando dois arquivos têm o mesmo número (cópia feita à mão, card de versão antiga): a ferramenta recusa citando os arquivos, sem alterar, mover nem renumerar.
- `fechar_tarefa` gravar parte e recusar o resto: a entrada é validada antes da primeira gravação.
- Card ir para Concluída sem evidência de todos os critérios. O código exige só o `fecha SIGLA-N` no HEAD (ou `sem_commit: true`); a conferência de cada critério é **garantida só pela skill**.
- Reabrir um card Concluído sem pedido do usuário. **Garantido só pela skill:** `fechar_tarefa` aceita card Concluído.

## Execução de uma tarefa (skill)

Estados no Plane: Backlog (aguardando), Todo (fila), In Progress, Em revisão (orquestração), Done, Cancelled.

1. A skill confere o workspace, acha o projeto do repositório e lê o card sem mudar nada.
2. Mostra a ficha (o que fazer, escopo, risco, IA recomendada) e espera o ok.
3. Depois do ok: move para In Progress e executa o prompt.
4. Confere cada critério no código e no git.
5. Tudo com evidência e commit `fecha <ID>`: Done. Falta algo: fica In Progress, com comentário. Card do `/puxar-plane`: Em revisão até o merge.
6. Mostra a ficha do próximo card, sem iniciar.
