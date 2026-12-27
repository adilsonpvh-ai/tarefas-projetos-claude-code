# 0004 · Trocar modelo e esforço pelo card com um mod no plugin
Status: Aceito (sem efeito no plugin desde o ADR 0007, que tirou o MCP)
Data: 2026-12-23
Escopo: global

## Contexto
O card traz a IA recomendada (`<Modelo> · <Nível>`), mas quem instala o plugin precisava rodar `/model` e `/effort` à mão. O MCP não muda modelo nem esforço; um mod (hook em módulo, Claude Code 2.1.287 ou superior) muda, a cada requisição.

## Decisão
Usamos um mod em `hooks/register.ts`: ler o card guarda a rota; a mensagem seguinte da pessoa a aplica desde o primeiro passo do turno; `iniciar_tarefa` (ou `conferir_tarefa`, na retomada) a mantém até `fechar_tarefa` ou `/clear`. `/model` ou `/effort` da pessoa soltam a rota daquele card. Subagentes não são tocados. O portão de aprovação não muda.

A rota entra na mensagem da pessoa, e não em `iniciar_tarefa`, porque em teste a mudança de esforço no meio do turno foi ignorada.

## Alternativas descartadas
- Instalar um roteador de terceiros (AutoMode) junto: escolhe por classificador próprio, não pelo card, e nos testes sobrepôs a escolha.
- Executar o card em subagente com `model` e `effort`: não muda a sessão da pessoa, que era o pedido.
- Ler o texto da resposta para reconhecer o "ok": frágil, e obrigaria o mod a ler as mensagens.

## Consequências
- A resposta ao pedido de aprovação roda no modelo do card mesmo quando é "não"; volta ao normal na mensagem seguinte.
- Trocar de modelo no meio da sessão regrava o cache do prompt (custo).
- Outro mod que troque o modelo pode sobrepor a rota; o mod avisa uma vez quando a família do modelo não confere (diferença só de esforço não é detectada).
- Verificado só no Claude Code 2.1.357. Em versão sem mods, o comportamento não foi testado.
- Teste: `claude plugin test .` (não roda no CI, que não tem o Claude Code).
