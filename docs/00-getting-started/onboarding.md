# Onboarding

**O que é:** servidor MCP que transforma a base "Tarefas de projetos" do Notion numa fila de execução para o Claude Code: próxima tarefa liberada, criação de cards com prompt pronto, conferência no git e fechamento do card. Vem acompanhado da skill `tarefas-projetos`, que ensina o Claude a usar a fila.

**Para quem:** quem usa o Claude Code e acompanha correções de sistemas em cards do Notion.

**Stack:** Node.js 18+ (ESM), `@modelcontextprotocol/sdk` (transporte stdio), `zod` (schemas das ferramentas), API REST do Notion chamada com `fetch`, sem biblioteca. Testes com `node:test`.

**Como rodar:** veja [setup.md](setup.md). Os outros documentos estão no [INDEX](../INDEX.md).
