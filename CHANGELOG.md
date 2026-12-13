# Changelog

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
