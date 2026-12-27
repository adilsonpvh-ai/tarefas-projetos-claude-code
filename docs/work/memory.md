# Memória

## Armadilhas vigentes

- Desde a 5.0.0 os cards ficam no Plane (ADR 0007) e o plugin não leva o MCP do cofre: as armadilhas de cofre, `fechar_tarefa` e `server.js` abaixo são do MCP legado, e o mod fica inerte.
- Plane self-hosted: sem PQL, relações dão 404, páginas fora da API, 429 em lote. O editor corta o `<pre>` na primeira linha em branco quando o card é salvo na interface.
- O ok antes de executar e o fechamento só com commit são texto da skill, sem trava em código.
- O Segundo Cérebro ainda lê siglas e cards concluídos do cofre, não do Plane.
- A skill não é declarada no plugin (ADR 0001): o hook `SessionStart` a copia para `~/.claude/skills/tarefas-projetos/` (ADR 0006), sobrescrevendo edições feitas lá. Ele copia a versão do plugin instalado: num clone com mudança não publicada, a próxima sessão repõe a versão antiga.
- `${user_config.*}` não é substituído em skill pessoal. Informação de configuração que a skill precisa sai do MCP (ex.: as opções do projeto, em `opcoes_projeto`).
- A versão fica em quatro lugares: `.claude-plugin/plugin.json`, `package.json`, `server.js` (`McpServer`) e o `package-lock.json` (`npm install --package-lock-only` atualiza).
- `fechar_tarefa` aceita reabrir card Concluída (`reabrir: true`) e não confere os critérios: em `CONCLUIDA` o código só exige `fecha SIGLA-N` no HEAD (ou `sem_commit: true`); o resto está só na skill.
- O número do card é reservado em `<projeto>/.reservas/<número>` (`wx`) antes de gravar, então processos simultâneos no mesmo cofre local não repetem ID; não apague essa pasta. Edição do mesmo card não tem trava: duas sessões, ou o Obsidian aberto, vale a última gravação.
- Consultas não movem arquivos: nota com status mudado à mão fica na pasta antiga até a próxima transição (`iniciar_tarefa`, `fechar_tarefa`) ou até ser arrastada. O status que vale é o do frontmatter.
- As opções de Área, Especialista e Prompt são `OPCOES_PADRAO` mais os valores que os cards do projeto já usam (`opcoesDoProjeto`); valor novo é aceito, é texto livre no frontmatter.
- O status do projeto vive no `_projeto.md` e não há ferramenta que o mude: edita-se à mão no Obsidian. O status do card vive no frontmatter do próprio card.
- O prompt do card volta inteiro do arquivo, com linhas em branco: ele fica num bloco cercado com crases em número maior que qualquer sequência do prompt (`cercaPara`). Card editado à mão no Obsidian é lido (frontmatter com ou sem aspas, `- [x]` marcado).
- Dois cards "Em andamento" no mesmo projeto (ex.: duas sessões): `proxima_tarefa` devolve o primeiro pelo nome nas duas.
- `server.js` não tem teste unitário (conecta ao stdio ao importar): valide com o `tools/list` de `operations/quality.md`.
- Com inspeção HTTPS na máquina, `npm ci` precisa de `NODE_OPTIONS=--use-system-ca`.

- Cópia no Plane (ADR 0005, `plane.js`): os testes usam um Plane falso em `plane.test.mjs`; a suíte apaga `PLANE_*` do ambiente, mantenha isso em teste novo. O Plane falso não prova o formato da API real.

## Histórico do Plane (não vale mais)

[2026-12-26] O Plane voltou só como cópia opcional (ADR 0005); o que segue é do backend antigo.

[superado em 2026-12-22 pelo cofre do Obsidian, ADR 0003] Tudo desta seção descreve o backend Plane, removido na v4.0.0 (ADR 0003). Fica só como registro: o código atual não tem HTML, states, labels nem fixtures.

- O que o Plane faz com o `description_html` (testado numa instância real, 2026-12-21): gravado pela API, volta igual. Abrir o card na interface só reescreve se o HTML não for o canônico do editor (visto no SISTEMAFIN-1, que tinha `ul.todo-list` com `data-type="taskList"` e `<li>` sem `<label>`: abriu, o editor normalizou e salvou sozinho; o TPM-3 e o TPM-11 ficaram intactos). Quando alguém edita e salva na interface (ex.: marcar um checkbox), o editor reescreve tudo: `<pre><code>` do prompt é cortado na primeira linha em branco e o resto vira `h1`/`p`/`ol`/`ul` com `<code>` inline (`lePrompt` reconstrói); `ul.todo-list` vira `ul.list-disc` sem checkbox, e a lista marcável nativa é `ul[data-type=taskList]`. O "- [ ]" do prompt também vira `taskList` (antes da seção dos critérios), então `parseCriterios`/`trocaCriterios` procuram a lista na seção `h2` "Critérios de aceite" e aceitam as três formas; `criteriosHtml` grava a forma nativa `taskList`, que o editor mantém como checkbox ao salvar (TPM-2; o estado "feito" de um card que já virou lista comum não volta). A API troca `checked="checked"` por `checked=""`. Fixtures reais em `mcp-tarefas-projetos/fixtures/` (`plane-prompt-cortado.html`, `plane-tpm11-salvo-no-editor.html`). Para o card nunca nascer cortado, `buildDescription` não grava linha em branco no prompt (TPM-8).
- 2026-12-21 · Prompt cortado: o editor do Plane corta o `<pre>` na primeira linha em branco ao salvar o card. Causa do card "vazio" no Sistema financeiro. Regra: nunca grave linha em branco no prompt (`buildDescription`) e leia sempre por `lePrompt`.
- 2026-12-21 · HTML normalizado: ao salvar, o editor acrescenta `class`/`data-id` e reescreve listas; `ul.todo-list` perde o checkbox. Regra: leitor nunca assume o HTML que o código gravou.
- 2026-12-21 · Checkbox: só `ul[data-type="taskList"]` com `taskItem`/`data-checked` é marcável e sobrevive ao salvar. Regra: critérios sempre por `criteriosHtml`.
- States: o status vem do GRUPO. Arquivada e Cancelada dividem o grupo cancelled; `stateFor("Arquivada")` prefere o state de nome Arquivada. `ensureStates` (chamado por `criar_projeto` e por `stateFor` quando falta o grupo) cria só o que falta e nunca renomeia: um "Todo" convive com o "A fazer" novo.

## Diário

2026-12-12 [decisão] Skill sai do plugin para o comando ser só `/tarefas-projetos` (ADR 0001). Status automático: começar põe "Em andamento", terminar sem pendência põe "Concluída" (v2.2.0).
2026-12-12 [docs] Criado `docs/` no padrão padrao-docs.
2026-12-12 [decisão] Revisão do sistema: fila retoma card "Em andamento", chamadas com tempo limite e retentativa, card incompleto é descartado, `fechar_tarefa` valida antes de gravar (v2.3.0). (tempo limite e retentativa de chamada [superado em 2026-12-22 pelo cofre do Obsidian, ADR 0003])
2026-12-14 [decisão] Orientação antes de executar: o Claude mostra IA recomendada e skills/MCP e espera o ok; `proxima_tarefa` deixa de iniciar por padrão; regra nas `instructions` do MCP. Causa: o padrão `iniciar = true` e o `como_seguir` "Siga o prompt" venciam a regra do CLAUDE.md pessoal (v2.4.0).
2026-12-21 [decisão] Os 4 sistemas que estavam no Notion (EDUCESC, Pagamentos IAAMO, Site IAAMO, Sistema Internato) não são migrados: o Plane começa do zero, um project por sistema conforme forem analisados. O Notion fica como histórico, somente leitura. Causa: os IDs mudam de TAR-N global para SIGLA-N por projeto, então as referências entre cards e nos commits antigos não acompanhariam de qualquer forma. (o Plane também ficou só como histórico em 2026-12-22)
2026-12-21 [decisão] Troca do Notion pelo Plane, só na camada de API (`notion.js` → `plane.js`); as 8 ferramentas, a fila e as travas continuam. O ID passa a ser o do Plane (`SIGLA-N`, por projeto) e o status é lido pelo grupo do state. `prints` deixa de existir (v3.0.0). [superado em 2026-12-22 pelo cofre do Obsidian, ADR 0003]
2026-12-21 [descoberta] O editor do Plane corta o prompt na linha em branco só quando o card é salvo na interface (provado com o TPM-11); leitura robusta em `lePrompt`/`readBody.promptCompleto` (TPM-1). A leitura aceita as duas formas; a escrita (`buildDescription`) passou a não gravar linha em branco no prompt (TPM-8), para o card não nascer cortado. [superado em 2026-12-22 pelo cofre do Obsidian, ADR 0003]
2026-12-21 [decisão] Versão única em `package.json` (lida por `versao.js`, mostrada nas instruções do servidor); `workspace()` e `baseUrl()` aparam espaço e barras (link sem "//"). A pasta `undefined/` da raiz é do plugin AutoMode (checkpoints), não do projeto: não apagar. (`workspace()`/`baseUrl()` [superado em 2026-12-22 pelo cofre do Obsidian, ADR 0003])
2026-12-22 [decisão] Troca do Plane pelo cofre do Obsidian (ADR 0003, v4.0.0): `plane.js` sai, `obsidian.js` entra; cada projeto é uma pasta com `_projeto.md` e um `SIGLA-N.md` por card; só `OBSIDIAN_VAULT` é configuração (acabaram chave, URL, workspace e keychain). As 11 ferramentas, a fila, o ID `SIGLA-N` e os 4 status continuam. Cards do Plane não foram migrados: o cofre começa vazio. Marcador do repositório: `Obsidian: SIGLA`. Perde a UI de board do Plane; ganha arquivos legíveis e versionáveis. Edição simultânea do mesmo card não tem trava.
2026-12-22 [decisão] Nome dos arquivos vira `SIGLA-NN - Título.md` (v4.2.0); `SIGLA-00 - Diagnóstico.md` nasce com o projeto (opção A do usuário).
2026-12-22 [decisão] Cards mudam de subpasta com o status (v4.5.0): uma subpasta por status (A fazer, Em andamento, Concluída, Arquivada), criadas com o projeto; o frontmatter manda se o card for movido à mão.
2026-12-26 [descoberta] Com as ferramentas MCP à mão, o modelo pulava a skill em 2 de 3 pedidos. A descrição nova mais a linha nas instruções do servidor levaram a 6 de 6 (v4.16.0); o efeito de cada uma em separado não foi medido. O avaliador de gatilho do skill-creator não serve aqui (0 disparos com as duas descrições); meça com `claude -p` num cofre descartável e `disableAllHooks`.
2026-12-27 [decisão] Cards passam para o Plane, pela skill e pelo MCP do Plane; o MCP do cofre sai do plugin (ADR 0007, v5.0.0). Sem migração.
