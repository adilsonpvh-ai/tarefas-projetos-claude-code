# Regras

Fonte: código do MCP e skill na versão 3.0.0. Este doc é normativo: mudar uma regra aqui exige aprovação, e o código passa a seguir o doc.

## Fila

1. Próxima tarefa = primeiro o card "Em andamento" do projeto (interrompido ou PARCIAL), que é retomado; sem ele, o card "A fazer" cujas dependências estão todas "Concluída" ou "Arquivada" (`queue.js`).
2. Dependências são os IDs (`SIGLA-N`) da linha "Depende de" na descrição do card; o card não depende de si mesmo. Dependência de card de outro projeto fica bloqueada (não some da conta).
3. Ordem (vale para "Em andamento" e para "A fazer"): nome do card em ordem natural pt-BR (`DB2` antes de `DB10`); empate, menor número do card.
4. Projeto é identificado pela sigla, por parte do nome (sem acento e sem diferenciar maiúsculas) ou pelo ID; nome que combina com mais de um projeto é recusado.

## Cards

5. Um card = uma etapa, com título `<código> · <tarefa>`.
6. O prompt segue o esqueleto da skill e precisa das seções PAPEL, CONTEXTO, OBJETIVO, TAREFAS, ESCOPO E PARADA, CRITÉRIOS DE ACEITE, VALIDAÇÃO, COMMITS e AVISO NO CHAT; pelo menos 200 caracteres e 1 critério.
7. O marcador `TAR-N` no prompt, problema, critérios e validação é trocado pelo ID real do Plane ao criar.
8. Um projeto por sistema. Card só nasce, e só é lido ou alterado, no projeto do próprio repositório da sessão: com o projeto resolvido pela pasta (raiz do git, `Plane: SIGLA`, Origem), todas as ferramentas recusam projeto ou `SIGLA-N` de outro sistema; para trabalhar noutro sistema, abra o Claude Code na pasta dele. Sistema sem projeto: a skill propõe nome, sigla e Origem, espera o ok e cria com `criar_projeto`; nunca usa o projeto de outro sistema.
9. Área, Especialista e Tipo de prompt do card têm de ser o padrão ou valores das labels `Área:`, `Esp:` e `Prompt:` do próprio project; o `criar_tarefa` recusa o resto e lista as opções (`opcoes_projeto`). `prints` não é suportado e é recusado.
10. Só etapa confirmada pelo usuário vira card; nome repetido no projeto não é duplicado (skill).

## Execução e fechamento

11. Antes de executar qualquer card, o Claude mostra a IA recomendada e as skills e MCP do card, e espera o ok do usuário. Com o ok, um card "A fazer" vai para "Em andamento", sem nova pergunta.
12. Commits citam o card: `SIGLA-N descrição` ao começar e `fecha SIGLA-N` ao terminar; `conferir_tarefa` lê isso.
13. Ao terminar, a conferência e o fechamento acontecem na mesma resposta. Concluída só com evidência de todos os critérios; na dúvida, PARCIAL. PARCIAL exige ao menos um critério atendido (nenhum atendido é NAO_CONCLUIDA); número de critério inexistente é recusado antes de gravar.
14. Card "Concluída" ou "Arquivada" não é alterado sem pedido explícito do usuário.

## Permissões

Não há papéis. O alcance é o do usuário dono da chave de API: os projects do workspace a que ele tem acesso.

## Glossário

| Termo | Definição | Nome no código | Não confundir com |
|---|---|---|---|
| Card | Work item de um project do Plane | `item`, `task` | Projeto |
| SIGLA-N | ID do card: sigla do project + `sequence_id` | `tar`, `numero` | UUID do work item (`item.id`) |
| Projeto | Sistema analisado; é um project do Plane | `projeto`, `projectId` | Este repositório |
| Etapa | Uma unidade de trabalho; vira um card | — | Tarefa dentro do prompt (seção TAREFAS) |
