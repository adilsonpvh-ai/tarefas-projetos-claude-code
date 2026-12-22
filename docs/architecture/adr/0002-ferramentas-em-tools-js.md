# 0002 · Ferramentas MCP em tools.js, fora do server.js
Status: Aceito
Data: 2026-12-21
Escopo: mcp-tarefas-projetos

## Contexto
O `server.js` conectava no stdio ao ser importado, então nenhum teste conseguia chamar as ferramentas. As regras de `fechar_tarefa`, `criar_tarefa`, `conferir_tarefa` e das dependências ficavam sem teste automatizado.

## Decisão
Os handlers e schemas passam para `mcp-tarefas-projetos/tools.js` (`export const ferramentas`, cada uma `{ description, shape, fn }`), sem mudar comportamento. O `server.js` só registra cada uma no SDK, com o tratamento de erro, e conecta no stdio.

## Alternativas descartadas
- Proteger o `connect` por "arquivo principal" e testar handlers internos do SDK: frágil e cobre menos.
- Não testar o `server.js`: as regras de status ficariam sem rede de proteção.

## Consequências
- Ferramenta nova entra em `tools.js` e ganha teste em `test.mjs` com o `fetch` simulado.
- O caminho de execução (`node mcp-tarefas-projetos/server.js`) não muda.
