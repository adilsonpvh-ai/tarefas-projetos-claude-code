---
name: tarefas-projetos
description: Fila de tarefas dos projetos no Notion, direto no Claude Code. Use quando o usuário pedir a próxima tarefa, pedir para criar tarefa ou prompt de correção, conferir se um TAR-N foi feito, ou ver a tela rodando e comparar com o desenho aprovado.
---

# Tarefas de projetos

Usa as ferramentas do MCP `tarefas-projetos` (`listar_projetos`, `listar_tarefas`, `proxima_tarefa`, `ler_tarefa`, `iniciar_tarefa`, `criar_tarefa`, `conferir_tarefa`, `fechar_tarefa`). Se elas não estiverem disponíveis, avise e pare: não use outro caminho para gravar no Notion.

Responda em português. O projeto é o do repositório aberto; se o nome não for óbvio, chame `listar_projetos` e pergunte.

## Regras que valem sempre

- Um card = uma etapa. O título leva o código da etapa: `<código> · <tarefa>`.
- Nunca altere card "Concluída" ou "Arquivada" sem pedido explícito do usuário.
- Só cite arquivo, linha, skill ou comando que você confirmou neste repositório.
- Commit: `TAR-N descrição` ao começar e `fecha TAR-N` ao terminar.
- Não escreva OK se os testes não rodaram.

## 1. Próxima tarefa

1. `proxima_tarefa(projeto)`. Se vier `proxima: null`, mostre as bloqueadas e o que cada uma espera, e pare.
2. Mostre ao usuário TAR-N, nome e dependências em duas linhas e chame `iniciar_tarefa`.
3. Execute o prompt do card exatamente como está (ele já traz escopo, parada, critérios e validação). Se o usuário tiver a skill `etapa-com-revisao-codex`, siga-a para executar.
4. Ao terminar, faça a seção 3 (conferir) antes de dizer que acabou.

## 2. Criar tarefa

1. Contexto dirigido, nunca o repositório inteiro. Nesta ordem, parando quando já souber onde mexer:
   a. `AGENTS.md`/`CLAUDE.md` do repositório.
   b. Se existir `docs/INDEX.md` (padrão da skill `padrao-docs`): leia-o e só os docs que ele aponta para a área pedida (arquitetura, regras, fluxos, `operations/erros.md`). Divergência entre doc e código vira achado do card.
   c. Se existir `graphify-out/graph.json`: se houver commits depois da última geração, rode `graphify update .` (sem LLM, só o que mudou). Depois localize com `graphify query "<pergunta sobre a área>" --budget 1500`, `graphify explain "<símbolo>"` ou `graphify path "<A>" "<B>"`, e abra só os trechos apontados (leitura por faixa de linhas).
   d. Sem grafo: se a skill `graphify` estiver instalada, gere uma vez com `/graphify .` e siga o passo c; as próximas análises reaproveitam o grafo. Sem ela, use Grep/Glob direcionados à área.
   Leia o bloco inteiro de cada achado e quem o chama, e nada além disso.
2. Divida em etapas pequenas (no máximo 8 arquivos em "Pode alterar" por etapa). Pedido visual sem desenho aprovado: mostre a proposta e espere o ok antes de criar o card.
3. Escreva o prompt de cada etapa no esqueleto abaixo e chame `criar_tarefa`, na ordem de dependência. Use o texto `TAR-N` em COMMITS e AVISO NO CHAT: a ferramenta troca pelo número real. Em "Depende de", use o TAR-N real dos cards anteriores. Achado visual: tire as capturas (seção 4) e envie os caminhos em `prints`.
   **Revisão pelo Codex (opcional).** Opção do plugin `revisao_codex` = `${user_config.revisao_codex}`.
   - `true`: antes de cada `criar_tarefa`, chame o agente `codex:codex-rescue` (do codex-plugin-cc) com o pedido: "Somente leitura, sem editar arquivos e sem `--write`: revise este card de tarefa. Aponte evidência fraca, escopo grande ou vago, critérios de aceite não verificáveis, validação que não prova o resultado e riscos. Responda em lista curta." e cole o rascunho (nome, onde, problema, prompt, critérios, validação). Aplique os ajustes pertinentes e envie em `revisao_codex` o parecer resumido e o que foi ajustado ou recusado, com o motivo. Nunca invente o parecer.
   - Se o agente não existir ou falhar: pare e avise. Para usar, instale com `/plugin marketplace add openai/codex-plugin-cc`, `/plugin install codex@openai-codex` e `/codex:setup` (exige conta ChatGPT ou chave da OpenAI); ou desative a opção em `/plugin` > tarefas-projetos > configurar.
   - `false` ou vazio: não chame o Codex e não envie `revisao_codex`.
4. No fim, mostre a tabela `Ordem | TAR-N | Etapa | Depende de | Status` com os links.

### Esqueleto do prompt

```
# ETAPA [código] · [tarefa]
Depende de: [TAR-N | nenhuma]

# PAPEL
Especialista sênior em [stack/área].

# CONTEXTO
Sistema: [nome] — [o que faz]. Stack: [...].
Versão: commit [hash]. Se algo mudou, localize pelo conteúdo.
Preservar: [o que já funciona].

# OBJETIVO
[Resultado esperado em 1–2 frases.]

# ANTES DE EDITAR (ordem fixa)
1. Leia [instruções de agentes] e siga; se contradisserem este prompt, pare e avise.
2. Abra só o citado em TAREFAS e chamadas diretas.
3. Escreva o plano em até 5 linhas e siga direto para a edição.

# SKILLS DO SISTEMA
- Use `[nome]` ([caminho]): [para quê].
(Se nenhuma: "Nenhuma skill específica para esta etapa.")

# TAREFAS (na ordem)
1. `[arquivo:linha ou tela/elemento]` — Problema: [...]. Correção: [...].

# ESCOPO E PARADA
Pode alterar: [lista fechada].
Não toque: [lista].
Menor mudança que cumpre os critérios. Não refatore nem adicione dependência fora da tarefa.
Pare e pergunte se: referência não existir; precisar editar fora da lista; exigir mudança de banco ou nova dependência; quebrar teste existente; mesma falha persistir após 2 tentativas.

# CRITÉRIOS DE ACEITE
- [ ] [condição verificável por comando ou na tela]

# VALIDAÇÃO
[Comandos.] Não desative testes nem silencie erros para passar.

# COMMITS
Cite o card na mensagem do commit: `TAR-N descrição` ao começar e `fecha TAR-N` ao terminar.

# AVISO NO CHAT
Sua última mensagem neste chat deve começar com uma destas linhas:
- `TAR-N OK`: todos os critérios de aceite cumpridos e os testes rodaram e passaram.
- `TAR-N COM PENDÊNCIA`: algo ficou sem fazer, um teste falhou ou não pôde ser rodado.
Em seguida, em até 6 linhas: o que foi feito, quais testes rodaram e o resultado, e o que falta.

# ENTREGA
Liste `arquivo:linha` alterados, o que mudou e por quê, skills usadas e pendências.
```

## 3. Conferir

1. `conferir_tarefa(tar, repo)` com o caminho absoluto do repositório.
2. Sem commits: veredito NAO_CONCLUIDA, sem olhar mais nada.
3. Com commits: verifique cada critério no código ou rodando o comando de validação do card. Critério visual só conta com a tela vista (seção 4).
4. Mostre a tabela `Critério | Atende? | Evidência` e chame `fechar_tarefa`:
   - todos com evidência → `CONCLUIDA`;
   - parte → `PARCIAL`, com `criterios_atendidos` e `o_que_falta`;
   - nada → `NAO_CONCLUIDA`, com `o_que_falta`.
   Na dúvida, PARCIAL.
5. Se ficou PARCIAL e o que falta é claro, ofereça criar o card complementar (seção 2) só com o que falta.

## 4. Ver a tela rodando

1. Descubra como o projeto sobe para teste, nesta ordem: instruções de agentes, `package.json` (scripts `dev`, `e2e`, servidor de mock), `playwright.config.*`. Prefira o servidor de mock dos testes e2e, que não precisa de banco nem de login real.
2. Suba o servidor em segundo plano e tire as capturas com o Playwright (o do próprio projeto, o MCP do Playwright com `browser_take_screenshot` e `fullPage`, ou a skill `playwright-skill`), em 1440 px e 390 px de largura, página inteira. Salve em uma pasta temporária fora do repositório e guarde os caminhos absolutos.
3. Abra as capturas e a referência aprovada (procure em `docs/referencias/` e no card) e compare bloco a bloco: ordem, espaços, tamanhos de letra, cores, textos cortados ou sobrepostos, rolagem lateral.
4. Mostre as capturas ao usuário e liste as diferenças. Não corrija nada nesta etapa: diferença vira card (seção 2), com os caminhos das capturas do problema em `prints` do `criar_tarefa` (o MCP anexa as imagens ao card em "Evidência visual"), ou entra no `o_que_falta` do card conferido.
5. Encerre o servidor que você subiu.
