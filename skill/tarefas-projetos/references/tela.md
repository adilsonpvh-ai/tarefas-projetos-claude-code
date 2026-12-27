# Ver a tela rodando

Use esta referência quando o pedido for comparar a tela com o desenho aprovado, ou quando um critério do card for visual.

1. Descubra como o projeto sobe para teste, nesta ordem: instruções de agentes, `package.json` (scripts `dev`, `e2e`, servidor de mock), `playwright.config.*`. Prefira o servidor de mock dos testes e2e, que não precisa de banco nem de login real.
2. Suba o servidor em segundo plano e tire as capturas com o Playwright (o do próprio projeto, o MCP do Playwright com `browser_take_screenshot` e `fullPage`, ou a skill `playwright-skill`), em 1440 px e 390 px de largura, página inteira. Salve em uma pasta temporária fora do repositório e guarde os caminhos absolutos.
3. Abra as capturas e a referência aprovada (procure em `docs/referencias/` e no card) e compare bloco a bloco: ordem, espaços, tamanhos de letra, cores, textos cortados ou sobrepostos, rolagem lateral.
4. Mostre as capturas ao usuário e liste as diferenças. Não corrija nada nesta etapa. Diferença vira card (seção 2 da skill), com os caminhos absolutos das capturas na linha "Onde" e a diferença descrita no prompt; ou entra no `o_que_falta` do card conferido. O MCP não anexa imagens: se o usuário quiser a evidência visual no card, ele a arrasta para a nota no Obsidian.
5. Encerre o servidor que você subiu.
