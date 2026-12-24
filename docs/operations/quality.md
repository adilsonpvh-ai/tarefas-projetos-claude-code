# Qualidade

## Testes

- Unitários com `node:test` em `mcp-tarefas-projetos/test.mjs`: `parseDeps`/`parseTar`, `pickNext` (dependências, dependência de outro projeto e retomada de "Em andamento"), `orientacao`, `parseIA` (Claude, GPT e Gemini/Antigravity), `shapeTask`, frontmatter (ida e volta e valor sem aspas), prompt inteiro com linhas em branco e crases, critérios `- [ ]`, `createProject`, `criar_tarefa` (troca do marcador `TAR-N`, numeração em sequência, recusa de nome repetido), `fechar_tarefa` numa escrita só, `findTask`, `resolveProject`, `casarProjeto`, `opcoes_projeto`, `projeto_do_repositorio` (`Obsidian: SIGLA` em `CLAUDE.md`, `AGENTS.md` e `GEMINI.md`), escopo por repositório, `instalar-skill` (Claude Code, `--codex` e `--antigravity`), exigência de `OBSIDIAN_VAULT` (ou cofre aberto no Obsidian), pastas por status (criação e arrumação automática), `sugerir_projeto`, nomes reservados do Windows e o "fecha" no corpo do commit. São 70 testes, todos com um cofre temporário (`OBSIDIAN_VAULT` apontando para um `mkdtemp`); não há rede nem simulação de `fetch`. Falha de disco é simulada trocando a função de `node:fs/promises` (`comFalha` + `syncBuiltinESMExports`).
- Rodar: `npm test`.
- Mudança em `obsidian.js` que mexe no markdown do card (`buildBody`, `lePrompt`, `parseCriterios`, `trocaCriterios`, `fmLe`, `fmEscreve`) precisa de teste de ida e volta, inclusive com card editado à mão no Obsidian. Formato em `architecture/trd.md`, "Formato dos arquivos no cofre".
- As ferramentas (`tools.js`) têm teste em `test.mjs`, com um cofre temporário e um repositório git temporário. `server.js` só registra e conecta no stdio: valide que sobe e expõe as ferramentas (Git Bash):

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}' '{"jsonrpc":"2.0","method":"notifications/initialized"}' '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | OBSIDIAN_VAULT=. timeout 5 node mcp-tarefas-projetos/server.js
```

  A resposta com `"id":2` lista as 15 ferramentas.

## Cobertura e linters

Sem medição de cobertura e sem linter configurados. Checagem mínima: `node --check mcp-tarefas-projetos/server.js`.

## Critério de pronto

- `npm test` passa e o `tools/list` acima responde.
- Ferramenta nova ou alterada: tabela "O que faz" do `README.md` e `architecture/trd.md` atualizados.
- Mudança de status: `architecture/fluxos.md` atualizado.
- Versão nova: `version` igual em `.claude-plugin/plugin.json`, `package.json`, `server.js` (`McpServer`) e `package-lock.json`, e entrada no `CHANGELOG.md`.
- Mudou `SKILL.md`: atualizar a cópia pessoal pelos comandos em [Setup](../00-getting-started/setup.md#skill).
