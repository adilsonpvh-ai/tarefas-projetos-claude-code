# Onboarding

**O que é:** servidor MCP que transforma um workspace do Plane (um project por sistema) numa fila de execução para o Claude Code: próxima tarefa liberada, criação de cards com prompt pronto, conferência no git e fechamento do card. Vem acompanhado da skill `tarefas-projetos`, que ensina o Claude a usar a fila.

**Para quem:** quem usa o Claude Code e acompanha correções de sistemas em cards do Plane.

**Stack:** Node.js 18+ (ESM), `@modelcontextprotocol/sdk` (transporte stdio), `zod` (schemas das ferramentas), API REST do Plane chamada com `fetch`, sem biblioteca. Testes com `node:test`.

**Como rodar:** veja [setup.md](setup.md). Os outros documentos estão no [INDEX](../INDEX.md).
