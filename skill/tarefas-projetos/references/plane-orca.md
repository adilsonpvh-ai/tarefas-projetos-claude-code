# Partes, ondas e agentes (Orca)

Use quando o card tiver API e tela, ou mais de um agente. É o formato que o `/puxar-plane` lê; o projeto Foto Avenida (FA) é o exemplo.

- **Etiquetas de agente** (uma por item executável): `claude` para arquitetura, backend crítico, segurança, banco e revisão; `cursor` para backend comum, APIs, CRUD e testes; `antigravity` só para tela (nunca backend, banco ou rota de API); `codex` para 1 ou 2 arquivos. Se a etiqueta não existir no projeto, crie-a (`label create`) junto com os cards confirmados.
- **Card com partes:** o card-pai `<código> · <tarefa>` leva o problema, a IA recomendada, o prompt completo e nenhuma etiqueta. Cada parte é um sub-item (`parent` = id do pai) chamado `Onda NN · <código>-API · <título>` ou `...-TELA ...`, com:
  - cabeçalho `Agente · Onda · Branch` e a linha `Depende de:`;
  - Contexto, Objetivo, Tarefas, Arquivos permitidos (lista fechada), Restrições, Critérios de aceite (lista de marcar) e Validação.
- **Restrições de toda parte:** sem commit, push ou PR (o orquestrador commita depois do ok, citando o card); não ler `.env`; outro arquivo, dependência ou banco: parar e reportar; 2 falhas iguais: parar.
- **Ondas:** partes da mesma onda não compartilham arquivo. Arquivo tocado por hook (versão, lockfile) conta como compartilhado. A API vem uma onda antes da tela que a consome.
- **Estado inicial:** só a menor onda aberta, sem dependência pendente, nasce na Fila; o resto em Backlog. Nada é promovido sozinho: depois do merge, a próxima onda é movida à mão.
