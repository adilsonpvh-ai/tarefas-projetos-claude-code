# Changelog

## 2.4.1 · 2026-12-16
- A skill `tarefas-projetos` passa a usar a `prompt-master` (quando instalada) para redigir o prompt de cada etapa antes do `criar_tarefa`. O esqueleto de 9 seções continua obrigatório; sem a skill, nada muda.

## 2.4.0 · 2026-12-14
- Antes de executar qualquer card, o Claude mostra a IA recomendada (`/model` e `/effort`) e as skills e MCP do card, e espera o ok. Antes ele iniciava direto.
- `proxima_tarefa` não marca mais "Em andamento" por padrão (`iniciar` passou a ser `false`). O card só começa com `iniciar_tarefa` depois do ok.
- `proxima_tarefa` e `ler_tarefa` devolvem `antes_de_executar` (`linha` + `skills_e_mcp`).
- O servidor MCP envia `instructions` com essa regra: vale em toda sessão com o plugin instalado, mesmo sem a skill carregada.

## 2.3.0 · 2026-12-12
- `proxima_tarefa` retoma primeiro um card "Em andamento" (interrompido ou PARCIAL), com `retomada: true`; antes ele saía da fila e nunca voltava.
- Chamadas ao Notion com tempo limite de 30 s e até 3 tentativas: 429 em qualquer chamada; 5xx e falha de rede só em leitura, para não duplicar gravação.
- `criar_tarefa`: se a gravação do corpo falhar, o card incompleto vai para a lixeira do Notion em vez de ficar vazio na fila. Base sem a propriedade `ID` agora dá erro em vez de gravar "TAR-null".
- `fechar_tarefa` valida tudo antes de gravar: PARCIAL exige `criterios_atendidos` e recusa número de critério inexistente. Grava critérios e status antes da nota "O que falta", para repetir a chamada não duplicar a nota.

## 2.2.0 · 2026-12-12
- `proxima_tarefa` já marca a tarefa como "Em andamento" (`iniciar: false` só para ver a fila); `ler_tarefa` ganhou `iniciar`.
- A skill confere e fecha o card ao terminar, sem pedir confirmação.
- A skill sai do plugin e é instalada como skill pessoal: o comando passa a ser só `/tarefas-projetos` (ver README, passo 4 da instalação).
- `listar_tarefas` informa se a revisão pelo Codex está ligada (`revisao_codex`).

## 2.1.3 · 2026-12-12
- Prints aceitam só caminho local absoluto (caminho de rede é recusado).

## 2.1.2 · 2026-12-12
- Preenche "IA recomendada" nos cards e valida os prints antes de enviar.

## 2.1.0 · 2026-12-12
- Anexa prints ao card em "Evidência visual"; a análise usa graphify e `docs/INDEX.md`.

## 2.0.1 · 2026-12-12
- Sem bundle: o Claude Code instala as dependências do `package.json` ao instalar o plugin.

## 2.0.0 · 2026-12-12
- Plugin preparado para distribuição pelo marketplace, com o token do Notion no keychain.

## 1.0.0 · 2026-12-12
- MCP e skill da fila de tarefas do Notion.
