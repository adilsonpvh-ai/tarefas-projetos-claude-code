# Qualidade

## Testes

- A suíte `node:test` em `mcp-tarefas-projetos/test.mjs` cobre fila, aprovações, recomendações por cliente, escopo por repositório, persistência no cofre, evidência no Git e instalador da skill. Os testes que acessam o disco usam cofres e repositórios temporários. Falhas de disco são simuladas com `comFalha` e `syncBuiltinESMExports`.
- Rodar: `npm test`.
- Mudança em `obsidian.js` que mexe no markdown do card (`buildBody`, `lePrompt`, `parseCriterios`, `trocaCriterios`, `fmLe`, `fmEscreve`) precisa de teste de ida e volta, inclusive com card editado à mão no Obsidian. Formato em `architecture/trd.md`, "Formato dos arquivos no cofre".
- No teste de integração, o cliente do SDK sobe `server.js` por stdio, confere a versão e o conjunto de ferramentas e chama `proxima_tarefa` em um projeto fictício com fila vazia. O CI roda esse teste em Windows e Linux, com Node.js 18 e 22, pelo próprio `npm test`.
- Rode `claude plugin validate .` e `claude plugin test .` localmente com o CLI do Claude Code. O workflow provisiona Node.js e o teste do mod precisa do executor `claude-code/testing`, fornecido pela CLI. A checagem do mod fica manual até haver provisionamento desse CLI no runner.

## Matriz de clientes

Execução em 2026-12-23, Windows NT 10.0.26300, Node.js 26.13.1, MCP 4.13.0. Os três comandos do instalador da skill foram executados com `SKILLS_DIR` apontando para destinos temporários distintos. A instalação partiu de pasta vazia, a reversão restaurou a skill do commit `30a1f25` e a atualização repôs a cópia atual. O conteúdo foi comparado por hash em cada etapa.

| Cliente e versão | Instalação limpa | Atualização | Reversão | Fila vazia, troca de card e modelo manual |
|---|---|---|---|---|
| Claude Code 2.1.357 | Skill instalada. `claude plugin validate .` passou com aviso sobre o `CLAUDE.md` na raiz. Instalação via marketplace pendente. | Skill atualizada. Atualização nativa do plugin pendente. | Skill restaurada. Reversão do plugin publicado pendente. | Fila vazia e avanço ao próximo card cobertos pelo MCP. `claude plugin test .` passou 7 testes com motor simulado, incluindo voltar ao modelo da sessão ao fechar o card e respeitar `/model` durante a execução. |
| Codex CLI 0.180.0 | Skill instalada com `--codex`. Carregamento da configuração MCP no cliente pendente. | Skill atualizada. Atualização do clone dentro do cliente pendente. | Skill restaurada. Reversão do clone dentro do cliente pendente. | Fila vazia e avanço ao próximo card cobertos pelo MCP. A suíte testa aprovação e recomendação para Codex. Seleção manual de modelo na interface pendente. |
| Antigravity, versão indisponível | Skill instalada com `--antigravity`. Carregamento da configuração MCP no cliente pendente. | Skill atualizada. Atualização do clone dentro do cliente pendente. | Skill restaurada. Reversão do clone dentro do cliente pendente. | Fila vazia e avanço ao próximo card cobertos pelo MCP. A suíte testa aprovação e recomendação para Antigravity. Seleção manual de modelo na interface pendente. |

O Claude Code recusou adicionar o marketplace local porque a CLI não conseguiu verificar o diretório temporário. O Codex estava disponível por CLI, sem uma sessão descartável configurada para o MCP e o seletor de modelo. O Antigravity não estava disponível no terminal.

Para repetir os casos nativos, use perfil e cofre descartáveis, siga os passos de instalação e atualização do [README](../../README.md) e de reversão do [runbook](runbooks/release.md). Em cada versão, consulte um projeto sem cards, conclua o primeiro de dois cards fictícios e confira se a fila oferece o segundo. No Claude Code, use `/model` com um card ativo e confira se o próximo turno respeita o modelo escolhido. No Codex e no Antigravity, confira a seleção manual no seletor de modelo do cliente.

## Cobertura e linters

Sem medição de cobertura e sem linter configurados. Checagem mínima: `node --check mcp-tarefas-projetos/server.js`.

## Critério de pronto

- `npm test` passa, incluindo descoberta e chamada pelo MCP via stdio.
- Ferramenta nova ou alterada: tabela "O que faz" do `README.md` e `architecture/trd.md` atualizados.
- Mudança de status: `architecture/fluxos.md` atualizado.
- Versão nova: `version` igual em `.claude-plugin/plugin.json`, `package.json` e `package-lock.json`, e entrada no `CHANGELOG.md`. O servidor usa `versao.js` para ler `package.json`.
- Mudou `SKILL.md`: atualizar a cópia pessoal pelos comandos em [Setup](../00-getting-started/setup.md#skill).
