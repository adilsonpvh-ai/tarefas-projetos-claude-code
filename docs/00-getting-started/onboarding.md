# Onboarding

**O que é:** servidor MCP que transforma um cofre do Obsidian (uma pasta por projeto, um arquivo `.md` por card) numa fila de execução para o Claude Code: próxima tarefa liberada, criação de cards com prompt pronto, conferência no git e fechamento do card. Vem acompanhado da skill `tarefas-projetos`, que ensina o Claude a usar a fila.

**Para quem:** quem usa o Claude Code e acompanha correções de sistemas em cards no Obsidian.

**Stack:** Node.js 18+ (ESM), `@modelcontextprotocol/sdk` (transporte stdio), `zod` (schemas das ferramentas), leitura e gravação de arquivos `.md` do cofre com `node:fs`, sem rede e sem API. Testes com `node:test`.

**Como rodar:** veja [setup.md](setup.md). Os outros documentos estão no [INDEX](../INDEX.md).
