# Qualidade

## Testes

- Unitários com `node:test` em `mcp-tarefas-projetos/test.mjs` (20 testes): `parseDeps`/`parseTar`, `pickNext` (dependências, dependência de outro projeto e retomada de "Em andamento"), `orientacao`, `shapeTask`, `stateFor` (escolha pelo grupo e queda para `backlog`), `labelIds`, ida e volta dos critérios no HTML, `buildDescription`, `createTask` (troca do marcador `TAR-N` e cancelamento do card sem corpo, recusa de `prints`), `closeTask` numa escrita só, queda de `/work-items/` para `/issues/`, `findTask`, `resolveProject` e exigência das variáveis de ambiente. O Plane é simulado com `plane.setFetch`. O teste de tempo limite espera cerca de 3 s (espera entre tentativas).
- Rodar: `npm test`.
- `server.js` não tem teste unitário (conecta ao stdio ao ser importado). Valide que sobe e expõe as ferramentas (Git Bash):

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}' '{"jsonrpc":"2.0","method":"notifications/initialized"}' '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | PLANE_API_KEY=x PLANE_BASE_URL=https://x PLANE_WORKSPACE=x timeout 5 node mcp-tarefas-projetos/server.js
```

  A resposta com `"id":2` lista as 8 ferramentas.

## Cobertura e linters

Sem medição de cobertura e sem linter configurados. Checagem mínima: `node --check mcp-tarefas-projetos/server.js`.

## Critério de pronto

- `npm test` passa e o `tools/list` acima responde.
- Ferramenta nova ou alterada: tabela "O que faz" do `README.md` e `architecture/trd.md` atualizados.
- Mudança de status: `architecture/fluxos.md` atualizado.
- Versão nova: `version` igual em `.claude-plugin/plugin.json`, `package.json`, `server.js` (`McpServer`) e `package-lock.json`, e entrada no `CHANGELOG.md`.
- Mudou `SKILL.md`: copiar para `~/.claude/skills/tarefas-projetos/`.
