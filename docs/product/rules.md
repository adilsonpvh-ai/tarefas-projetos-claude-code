# Regras

Fonte: código do MCP e skill na versão 2.2.0. Este doc é normativo: mudar uma regra aqui exige aprovação, e o código passa a seguir o doc.

## Fila

1. Próxima tarefa = primeiro o card "Em andamento" do projeto (interrompido ou PARCIAL), que é retomado; sem ele, o card "A fazer" cujas dependências estão todas "Concluída" ou "Arquivada" (`queue.js`).
2. Dependências são os `TAR-N` da linha "Depende de" no corpo do card; o card não depende de si mesmo.
3. Ordem (vale para "Em andamento" e para "A fazer"): nome do card em ordem natural pt-BR (`DB2` antes de `DB10`); empate, menor número de TAR.
4. Projeto é identificado por nome (parte do nome, sem acento e sem diferenciar maiúsculas) ou pelo ID; nome que combina com mais de um projeto é recusado.

## Cards

5. Um card = uma etapa, com título `<código> · <tarefa>`.
6. O prompt segue o esqueleto da skill e precisa das seções PAPEL, CONTEXTO, OBJETIVO, TAREFAS, ESCOPO E PARADA, CRITÉRIOS DE ACEITE, VALIDAÇÃO, COMMITS e AVISO NO CHAT; pelo menos 200 caracteres e 1 critério.
7. O texto `TAR-N` no prompt, problema, critérios e validação é trocado pelo número real ao criar.
8. "IA recomendada" só aceita opção que já existe na coluna da base.
9. Com a revisão do Codex ligada, nenhum card é criado sem o parecer em `revisao_codex`.
10. Só etapa confirmada pelo usuário vira card; nome repetido no projeto não é duplicado (skill).

## Execução e fechamento

11. Antes de executar qualquer card, o Claude mostra a IA recomendada e as skills e MCP do card, e espera o ok do usuário. Com o ok, um card "A fazer" vai para "Em andamento", sem nova pergunta.
12. Commits citam o card: `TAR-N descrição` ao começar e `fecha TAR-N` ao terminar; `conferir_tarefa` lê isso.
13. Ao terminar, a conferência e o fechamento acontecem na mesma resposta. Concluída só com evidência de todos os critérios; na dúvida, PARCIAL. PARCIAL exige ao menos um critério atendido (nenhum atendido é NAO_CONCLUIDA); número de critério inexistente é recusado antes de gravar.
14. Card "Concluída" ou "Arquivada" não é alterado sem pedido explícito do usuário.

## Permissões

Não há papéis. O alcance é o da integração do Notion dona do token: só as páginas conectadas a ela.

## Glossário

| Termo | Definição | Nome no código | Não confundir com |
|---|---|---|---|
| Card | Página na base "Tarefas de projetos" | `page`, `task` | Projeto |
| TAR-N | Número do card, vindo da propriedade `ID` | `tar`, `numero` | ID da página do Notion (`page_id`) |
| Projeto | Sistema analisado, ligado ao card pela relação `Projeto` | `projeto`, `projectId` | Este repositório |
| Etapa | Uma unidade de trabalho; vira um card | — | Tarefa dentro do prompt (seção TAREFAS) |
