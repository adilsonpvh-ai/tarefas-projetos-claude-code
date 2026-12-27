# Esqueleto do prompt, IA recomendada e skills

Use esta referência ao criar card (seção 2 da skill).

## Esqueleto do prompt

`TAR-N` é só o ID do próprio card (COMMITS e AVISO NO CHAT): depois de criar o item, troque todo `TAR-N` pelo ID que o Plane devolveu. Em "Depende de" use o ID real da etapa anterior (ex.: `APP-11`), nunca `TAR-N`.

```
# ETAPA [código] · [tarefa]
Depende de: [SIGLA-N da etapa anterior | nenhuma]
# PAPEL
Especialista sênior em [stack/área].
# CONTEXTO
Sistema: [nome] — [o que faz]. Stack: [...].
Versão: commit [hash]. Se algo mudou, localize pelo conteúdo.
Preservar: [o que já funciona].
# OBJETIVO
[Resultado esperado em 1–2 frases.]
# ANTES DE EDITAR
1. Leia [instruções de agentes] e siga; se contradisserem este prompt, pare e avise.
2. Abra só o citado em TAREFAS e chamadas diretas.
3. Escreva o plano em até 5 linhas e siga direto para a edição.
# SKILLS E MCP
- Skill `[nome]` ([caminho, se for do projeto]): [para quê], na tarefa [N].
- MCP [nome]: [para quê], na tarefa [N] ou na validação.
Se algum não estiver disponível, siga sem ele e avise no final.
(Se nenhum: "Nenhuma skill ou MCP específico para esta etapa.")
# TAREFAS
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
# REGRAS GERAIS
Sem commit nem push sem pedido. Nunca leia `.env`. Use dados fictícios. Pare após 2 falhas iguais.
# COMMITS
Só commite se o usuário pedir. Então cite o card: `TAR-N descrição` e `fecha TAR-N` no commit final. Sem pedido, não commite.
# AVISO NO CHAT
Sua última mensagem neste chat deve começar com uma destas linhas:
- `TAR-N OK`: todos os critérios de aceite cumpridos e os testes rodaram e passaram.
- `TAR-N COM PENDÊNCIA`: algo ficou sem fazer, um teste falhou ou não pôde ser rodado.
Em seguida, em até 6 linhas: o que foi feito, quais testes rodaram e o resultado, e o que falta.
# ENTREGA
Liste `arquivo:linha` alterados, o que mudou e por quê, skills usadas e pendências.
```

## Formato do card no Plane (`description_html`)

```html
<p><strong>IA recomendada:</strong> [Modelo · Nível]</p>
<p><strong>Onde:</strong> [arquivo ou tela]</p>
<p><strong>Depende de:</strong> [IDs ou nenhuma]</p>
<p><strong>Problema:</strong> [problema, impacto e evidência]</p>
<pre><code>[prompt no esqueleto acima, com &lt; &gt; &amp; escapados]</code></pre>
<h3>Critérios de aceite</h3>
<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>[critério]</p></li></ul>
```

Não deixe linha em branco dentro do `<pre>`: ao salvar o card pela interface, o editor do Plane corta o bloco na primeira.

## Redação do conteúdo

Cada seção é redigida com a skill `prompt-master` (ver seção 2 da skill). Ela só entra no conteúdo: o esqueleto, a ordem das seções e o marcador `TAR-N` são fixos. O aviso "COM PENDÊNCIA" e o "Pare e pergunte" existem para o executor não seguir em frente com lacuna escondida.

## IA recomendada

Formato `<Modelo> · <Nível>`, um cliente ou os três separados por ` | `, nesta ordem: Claude, Codex, Antigravity. Níveis: Low, Medium, High, XHigh ou Max.

- Ajuste mecânico em um arquivo: `Haiku 5.5 · Low | GPT-6.2 Mini · Low | Gemini 4 Hydrogen · Low`
- Correção comum em poucos arquivos: `Sonnet 5.6 · Medium | GPT-6.2 Sol · Medium | Gemini 4 Carbon · Medium`
- Vários arquivos ou lógica de negócio: `Sonnet 5.6 · High | GPT-6.2 Sol · High | Gemini 4 Carbon · High`
- Segurança, banco, migração ou severidade Crítico: `Opus 5.6 · High | GPT-6.2 Sol · High | Gemini 4 Neon · High`
- Refatoração ampla ou bug complexo sem causa conhecida: `Opus 5.6 · Max | GPT-6.2 Sol · XHigh | Gemini 4 Neon · XHigh`

Na dúvida entre níveis, suba se a severidade for Alto ou Crítico e o modelo oferecer o nível. Na ficha, mostre só a IA recomendada do cliente atual.

## Skills e MCP no prompt

Indique só o que resolve uma tarefa concreta da etapa, sempre como opcional, dizendo para quê e em qual tarefa. Primeiro as skills do próprio projeto (`.agents/skills/` no Codex e no Antigravity, ou `.claude/skills/` no Claude Code, além das citadas no `AGENTS.md`, `GEMINI.md` ou `CLAUDE.md`). Depois, pelo achado:

| Achado | Skill | MCP |
|---|---|---|
| Visual genérico, sem hierarquia ou inconsistente | `frontend-design` | Figma, shadcn |
| Layout diferente do design | `frontend-design` | Figma ("o frame [link] é a fonte da verdade") |
| Gráficos ou dashboards confusos | `dataviz` | — |
| Bug em fluxo de tela | — | Playwright (percorrer o fluxo depois da correção), Chrome DevTools |
| Página lenta, erro de console ou de rede | — | Chrome DevTools (console, rede, trace) |
| Uso errado ou antigo de biblioteca | — | Context7 ("consulte a documentação atual de [biblioteca] antes de alterar") |
| Banco, permissões, consultas | — | Supabase (projeto de desenvolvimento, somente leitura) ou o do banco usado |
| Erros em produção | — | Sentry |
| Sistema gera ou lê docx, pdf, xlsx ou pptx | `docx`, `pdf`, `xlsx`, `pptx` | — |
| Trabalho com issues ou PR | — | GitHub |

O prompt roda em outra ferramenta (Lovable, Cursor): ela pode não ter a skill ou o MCP. Nesse caso, escreva a orientação como instrução dentro do prompt e avise o usuário do que ele precisa instalar ou conectar.
