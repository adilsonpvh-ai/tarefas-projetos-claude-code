# Plane e Orca

Use esta referência só quando o MCP estiver com o Plane configurado: a resposta de `criar_tarefa` traz `plane`. Sem isso, pule este passo.

- Monte o card como o `/orquestrar` delega:
  - Card com backend e tela: passe `partes`, uma por agente (`API` e `TELA`), cada uma com `agente`, `onda`, `branch`, `contexto`, `objetivo`, `tarefas`, `arquivos` (lista fechada), `criterios` e `validacao`.
  - Card de um agente só: `agente` e `onda`.
- Roteamento: `claude` para backend crítico, segurança e banco; `cursor` para backend comum, APIs, CRUD e testes; `antigravity` só para tela (nunca backend, banco ou rota de API); `codex` para 1 ou 2 arquivos.
- Onda: partes da mesma onda não compartilham arquivo (o servidor recusa o caminho repetido; pasta ou glob fica por sua conta). A API vem uma onda antes da tela que a consome.
- Não repita nas `restricoes` o que o servidor já põe (sem commit, push ou PR, sem segredos, parar após 2 falhas).
- Avise o usuário: depois do merge, ele move a próxima onda de Backlog para Todo no Plane. Nada é promovido sozinho.
- `aviso_plane` na resposta: o card está no cofre. Mostre o aviso e siga.
- Cards que já existiam: `enviar_plane` sem `confirmado` mostra o que iria. Mostre ao usuário e só então chame com `confirmado: true`.
- Status mudado no Plane vale no cofre, inclusive "Done" sem commit. Diga isso se um card aparecer concluído sem conferência.
