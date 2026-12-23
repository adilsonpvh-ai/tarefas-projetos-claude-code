# Onboarding

**O que é:** servidor MCP que transforma um cofre do Obsidian (uma pasta por projeto, um arquivo `.md` por card) numa fila de execução para o Claude Code, o Codex e o Antigravity. A skill compartilhada `tarefas-projetos` orienta a aprovação, execução, criação e conferência de cards.

**Para quem:** quem acompanha correções de sistemas em cards no Obsidian e trabalha no Claude Code, no Codex local ou no Antigravity.

**Stack:** Node.js 18+ (ESM), `@modelcontextprotocol/sdk` (transporte stdio), `zod` (schemas das ferramentas), leitura e gravação de arquivos `.md` do cofre com `node:fs`, sem rede e sem API. Testes com `node:test`.

**Como rodar:** veja [setup.md](setup.md). Os outros documentos estão no [INDEX](../INDEX.md).
