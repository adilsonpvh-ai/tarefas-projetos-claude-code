# tarefas-projetos

- Leia [docs/INDEX.md](docs/INDEX.md) antes de editar e siga os documentos indicados para a área da mudança. As convenções compartilhadas de desenvolvimento e distribuição ficam em [CLAUDE.md](CLAUDE.md).
- Na raiz, rode `npm ci` para instalar dependências e `npm test` para validar. O MCP roda via stdio com `node mcp-tarefas-projetos/server.js`.
- Use um cofre fictício para testes. A instalação e a configuração do MCP estão no [README.md](README.md#4-instalar-no-codex) (Codex) e no [README.md](README.md#5-instalar-no-antigravity) (Antigravity).
- A fonte da skill para Claude Code, Codex e Antigravity fica em `skill/tarefas-projetos/`. No Claude Code o plugin instala sozinho (hook `SessionStart`, ADR 0006); no clone, `npm run instalar-skill` (Claude Code), `npm run instalar-skill -- --codex` (Codex) ou `npm run instalar-skill -- --antigravity` (Antigravity).
