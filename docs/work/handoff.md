# Handoff

> Atualizado em 2026-12-27

## Estado
- Versão 5.0.0 na `main`: cards no Plane pela skill, MCP do Obsidian fora do plugin ([ADR 0007](../architecture/adr/0007-cards-no-plane-pela-skill.md)).
- Clientes (cópia de uso, plugin, Codex e Antigravity): conferir se estão na 5.0.0.
- Passou: 97 testes `node:test`, `claude plugin test .` (7), `claude plugin validate .` (com avisos) e 4 pedidos com um Plane falso (skill carregada, nenhuma gravação).

## Próximo passo
1. Usar a fila real num projeto e conferir o fluxo depois do ok.

## Não testado
- Fluxo depois do ok (criar, mover, comentar e fechar card) e o formato contra o Plane real.
- Acionamento da skill junto das outras skills do usuário.

## Pendências fora do escopo
- O Segundo Cérebro ainda lê cards concluídos do cofre, não do Plane.
- O `CLAUDE.md` da pasta acima do repositório ainda manda criar cards no Obsidian.
- `docs_check.py`: `runbooks/release.md` sem "Testado em" nem "NÃO TESTADO".
