# Regras

Fonte: skill na versão 5.0.0 e, nas regras 1 a 18, o código do MCP legado. Este doc é normativo: mudar uma regra aqui exige aprovação, e o código passa a seguir o doc.

## Cards no Plane (skill, ADR 0007)

Valem para o plugin. **Garantidas só pela skill:** nenhum código impede.

- P1. Workspace `projetos-ia`, conferido antes da primeira chamada; outro slug ou MCP indisponível: para, sem gravar em outro lugar.
- P2. Um projeto por sistema, achado pelo `identifier` ou pela linha `Origem:`; criar só com ok. Card só no projeto do repositório atual.
- P3. Próxima tarefa: primeiro as em andamento, depois a fila pela `Onda NN` e número; dependência aberta é pulada; item com sub-itens fica fora da ordem.
- P4. Nada é apagado, nenhum estado é criado, e nada é gravado no Plane sem ok; o ok de um card vale até o fim dele. Card `Done` ou `Cancelled` não é alterado sem pedido.
- P5. Antes de executar: ficha, pergunta de aprovação e parada.
- P6. `Done` só com evidência de todos os critérios, testes rodados e commit `fecha <ID>` (card sem código: com a confirmação do usuário). Card do `/puxar-plane` fica em "Em revisão" até o merge.
- P7. Commit só com pedido, citando o card.
- P8. Um card = uma etapa; só etapa confirmada vira card; nome não se repete; o prompt segue as 9 seções do esqueleto.

As regras 1 a 18, abaixo, são do MCP legado, que saiu do plugin.

## Fila

1. Próxima tarefa = primeiro o card "Em andamento" do projeto (interrompido ou PARCIAL), que é retomado; sem ele, o card "A fazer" cujas dependências estão todas "Concluída" ou "Arquivada" (`queue.js`).
2. Dependências são os IDs (`SIGLA-N`) da linha "Depende de" na descrição do card; o card não depende de si mesmo. Dependência de card de outro projeto fica bloqueada (não some da conta).
3. Ordem (vale para "Em andamento" e para "A fazer"): nome do card em ordem natural pt-BR (`DB2` antes de `DB10`); empate, menor número do card.
4. Projeto é identificado pela sigla, por parte do nome (sem acento e sem diferenciar maiúsculas) ou pelo ID; nome que combina com mais de um projeto é recusado.

## Cards

5. Um card = uma etapa, com título `<código> · <tarefa>`.
6. O prompt segue o esqueleto da skill e precisa das seções PAPEL, CONTEXTO, OBJETIVO, TAREFAS, ESCOPO E PARADA, CRITÉRIOS DE ACEITE, VALIDAÇÃO, COMMITS e AVISO NO CHAT; pelo menos 200 caracteres e 1 critério.
7. O marcador `TAR-N` no prompt, problema, critérios e validação é trocado pelo ID real (`SIGLA-N`) ao criar.
8. Um projeto por sistema. Em sessão vinculada (raiz do git, `Obsidian: SIGLA`, Origem), card só nasce, é lido ou alterado no projeto do próprio repositório; para trabalhar noutro sistema, abra o cliente na pasta dele. Sessão sem projeto próprio (pasta de análise) consulta qualquer projeto, mas só grava card, diagnóstico e status no projeto escolhido por `selecionar_projeto`, com a confirmação do usuário; `iniciar_tarefa` exige sessão vinculada. Exceção: `enviar_plane` sem `projeto` lê os cards abertos de todos os projetos para copiá-los ao Plane, sem gravar nos de fora da sessão. Marcadores `Obsidian:` diferentes na mesma pasta recusam ler e gravar. Sistema sem projeto: a skill propõe nome, sigla e Origem, espera o ok e cria com `criar_projeto`; nunca usa o projeto de outro sistema.
9. Área, Especialista e Tipo de prompt do card são o padrão (`OPCOES_PADRAO`) mais os valores que os cards do próprio projeto já usam (`opcoes_projeto`); valor novo é aceito (texto livre). `prints` não é suportado e é recusado.
10. Só etapa confirmada pelo usuário vira card; nome repetido no projeto não é duplicado (skill).

## Execução e fechamento

11. Antes de executar qualquer card, o Claude mostra a ficha (modelo e nível recomendados, trocados sozinhos pelo mod no Claude Code (ADR 0004) e pelo usuário em Codex e Antigravity, skills e MCP, escopo e critérios) e espera o ok. O prompt de card "A fazer" só é liberado por `iniciar_tarefa` com `aprovado: true`, que põe o card em "Em andamento". Todo card precisa de IA recomendada válida (`<Modelo> · <Nível>`): `criar_tarefa` exige, `iniciar_tarefa` recusa sem ela. **Garantido só pela skill:** o servidor não prova que o usuário deu o ok.
12. Commits citam o card: `SIGLA-N descrição` ao começar e `fecha SIGLA-N` ao terminar; `conferir_tarefa` lê os commits alcançáveis do HEAD.
13. Ao terminar, a conferência e o fechamento acontecem na mesma resposta. Concluída só com evidência de todos os critérios; na dúvida, PARCIAL. PARCIAL exige ao menos um critério atendido (nenhum atendido é NAO_CONCLUIDA); número de critério inexistente é recusado antes de gravar. `fechar_tarefa` só aceita CONCLUIDA com o `repo` da sessão e um commit alcançável do HEAD com `fecha SIGLA-N`; card sem código usa `sem_commit: true`, com a confirmação do usuário. O commit não substitui a conferência de cada critério. Exceção: card concluído no Plane é fechado no cofre sem commit (regra 17).
14. Card "Concluída" ou "Arquivada" não é alterado sem pedido explícito do usuário.

## Plane (cópia opcional, ADR 0005)

15. Só com a chave, a URL e o workspace do Plane preenchidos. O cofre é a fonte: o Plane recebe os cards e só devolve o status. Falha do Plane não impede operação no cofre.
16. O envio cria só o que falta; item que já existe no Plane não é reescrito, e item apagado lá não é recriado. `enviar_plane` mostra a prévia e só envia com o ok do usuário (`confirmado: true`).
17. O Plane ganha no status: "In Progress" e "Em revisão" valem "Em andamento"; "Done" vale "Concluída" sem commit nem conferência, com registro no card; "Cancelled" vale "Arquivada". Status que só mudou no cofre é empurrado para o Plane.
18. Card dividido em partes não repete arquivo entre partes abertas da mesma onda. As restrições do orquestrador (sem commit, push ou PR, sem segredos, parar após 2 falhas) vão em todo item enviado.

## Permissões

Na skill, o alcance é o da chave do MCP do Plane configurado no cliente. O resto desta seção é do MCP legado.

Não há papéis. Sem o Plane, não há credencial. O alcance é o do usuário do sistema operacional sobre a pasta do cofre (`OBSIDIAN_VAULT`); a regra 8 limita a sessão vinculada ao projeto do próprio repositório; sem vínculo, ela só grava no projeto selecionado.

## Glossário

| Termo | Definição | Nome no código | Não confundir com |
|---|---|---|---|
| Card | Item de trabalho do Plane (no MCP legado, arquivo `SIGLA-NN - Título.md` do cofre) | `item`, `task` | Projeto |
| SIGLA-N | ID do card e nome do arquivo: sigla do projeto + número (maior número existente + 1) | `tar`, `numero` | — |
| Projeto | Sistema analisado; é uma pasta do cofre com o nome dele e um `_projeto.md` | `projeto`, `projectId` | Este repositório |
| Etapa | Uma unidade de trabalho; vira um card | — | Tarefa dentro do prompt (seção TAREFAS) |
