# Qualidade

## Testes

- A suíte `node:test` em `mcp-tarefas-projetos/test.mjs` cobre fila, aprovações, recomendações por cliente, escopo por repositório, persistência no cofre, evidência no Git e instalador da skill. Os testes que acessam o disco usam cofres e repositórios temporários. Falhas de disco são simuladas com `comFalha` e `syncBuiltinESMExports`.
- Rodar: `npm test`.
- Mudança em `obsidian.js` que mexe no markdown do card (`buildBody`, `lePrompt`, `parseCriterios`, `trocaCriterios`, `fmLe`, `fmEscreve`) precisa de teste de ida e volta, inclusive com card editado à mão no Obsidian. Formato em `architecture/trd.md`, "Formato dos arquivos no cofre".
- No teste de integração, o cliente do SDK sobe `server.js` por stdio, confere a versão e o conjunto de ferramentas e chama `proxima_tarefa` em um projeto fictício com fila vazia. Os testes rodam na máquina local, pelo `npm test`; o workflow `test` do GitHub fica desativado, então Linux e Node.js 18 e 22 não têm cobertura automática.
- Rode `claude plugin validate .` e `claude plugin test .` localmente com o CLI do Claude Code. O teste do mod precisa do executor `claude-code/testing`, fornecido pela CLI.

## Skill

Mudança na descrição ou no fluxo da skill: meça com `claude -p`, `disableAllHooks` e um MCP do Plane falso, nunca o Plane real. Confira que a skill é carregada sem ser chamada e que nada é gravado antes do ok.

## Matriz de clientes

As execuções abaixo são anteriores à 5.0.0, com o MCP no plugin.

Execução em 2026-12-23, Windows NT 10.0.26300, Node.js 26.13.1, MCP 4.13.0. Os três comandos do instalador da skill foram executados com `SKILLS_DIR` apontando para destinos temporários distintos. A instalação partiu de pasta vazia, a reversão restaurou a skill do commit `30a1f25` e a atualização repôs a cópia atual. O conteúdo foi comparado por hash em cada etapa.

| Cliente e versão | Instalação limpa | Atualização | Reversão | Fila vazia, troca de card e modelo manual |
|---|---|---|---|---|
| Claude Code 2.1.357 | Skill instalada. `claude plugin validate .` passou com aviso sobre o `CLAUDE.md` na raiz. Instalação via marketplace pendente. | Skill atualizada. Atualização nativa do plugin pendente. | Skill restaurada. Reversão do plugin publicado pendente. | Fila vazia e avanço ao próximo card cobertos pelo MCP. `claude plugin test .` passou 7 testes com motor simulado, incluindo voltar ao modelo da sessão ao fechar o card e respeitar `/model` durante a execução. |
| Codex CLI 0.180.0 | Skill instalada com `--codex`. Carregamento da configuração MCP no cliente pendente. | Skill atualizada. Atualização do clone dentro do cliente pendente. | Skill restaurada. Reversão do clone dentro do cliente pendente. | Fila vazia e avanço ao próximo card cobertos pelo MCP. A suíte testa aprovação e recomendação para Codex. Seleção manual de modelo na interface pendente. |
| Antigravity, versão indisponível | Skill instalada com `--antigravity`. Carregamento da configuração MCP no cliente pendente. | Skill atualizada. Atualização do clone dentro do cliente pendente. | Skill restaurada. Reversão do clone dentro do cliente pendente. | Fila vazia e avanço ao próximo card cobertos pelo MCP. A suíte testa aprovação e recomendação para Antigravity. Seleção manual de modelo na interface pendente. |

O Claude Code recusou adicionar o marketplace local porque a CLI não conseguiu verificar o diretório temporário. O Codex estava disponível por CLI, sem uma sessão descartável configurada para o MCP e o seletor de modelo. O Antigravity não estava disponível no terminal.

Para repetir os casos nativos, use perfil e cofre descartáveis, siga os passos de instalação e atualização do [README](../../README.md) e de reversão do [runbook](runbooks/release.md). Em cada versão, consulte um projeto sem cards, conclua o primeiro de dois cards fictícios e confira se a fila oferece o segundo. No Claude Code, use `/model` com um card ativo e confira se o próximo turno respeita o modelo escolhido. No Codex e no Antigravity, confira a seleção manual no seletor de modelo do cliente.

### Revalidação do TPM-18

A revalidação partiu de uma cópia isolada do commit `54f3f31`, em Windows. Os três instaladores da skill voltaram a passar por instalação limpa, atualização e reversão com conteúdo conferido por hash. A suíte, incluindo o MCP por stdio, passou com 71 testes em cada versão do Node.js: 18.20.8, 22.24.0 e 26.13.1. No Node.js 18, dois testes de subprocessos receberam `EPERM` do sandbox ao resolver o diretório temporário; a suíte completa passou na mesma cópia fora do sandbox.

- **Claude Code 2.1.357.** Em perfil e cofre descartáveis, fora do sandbox, o marketplace local registrou e instalou o plugin. Em um clone local separado, o CLI confirmou a instalação da versão 4.12.0, a atualização para 4.13.0 e a versão 4.12.0 após reverter a fonte. `claude plugin validate .` passou com um aviso sobre o `CLAUDE.md` da raiz, e `claude plugin test .` passou os sete testes. `claude mcp list` encontrou o servidor configurado e deixou a conexão sem checagem porque a pasta descartável não tinha sido marcada como confiável. A reversão do plugin publicado segue pendente.
- **Codex CLI 0.180.0.** `codex mcp get` reconheceu a configuração stdio e o caminho do cofre fictício fornecidos por parâmetro. A chamada ao MCP pelo cliente e a seleção manual de modelo na interface continuam pendentes.
- **Antigravity.** O instalador da skill passou com `--antigravity`. O cliente continua indisponível no terminal para validação nativa.

## Cobertura e linters

Sem medição de cobertura e sem linter configurados. Checagem mínima: `node --check mcp-tarefas-projetos/server.js`.

## Critério de pronto

- `npm test` passa, incluindo descoberta e chamada pelo MCP via stdio.
- Ferramenta nova ou alterada: `architecture/trd.md` atualizado.
- Mudança de status: `architecture/fluxos.md` atualizado.
- Versão nova: `version` igual em `.claude-plugin/plugin.json`, `package.json` e `package-lock.json`, e entrada no `CHANGELOG.md`. O servidor usa `versao.js` para ler `package.json`.
- Mudou a skill: no Claude Code o hook atualiza a cópia na próxima sessão depois de publicar; para testar antes, ou em Codex e Antigravity, use os comandos em [Setup](../00-getting-started/setup.md#skill).
