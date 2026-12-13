# Segurança

## Modelo de ameaças

| Ameaça | Mitigação | Onde |
|---|---|---|
| Vazamento do token do Notion | Token só em variável de ambiente, vinda do `userConfig` sensível do plugin (keychain); nunca em arquivo, log ou mensagem de erro | `plugin.json`, `notion.js` (`call`) |
| Print com caminho de rede (`\\host`) fazendo o Windows enviar credencial NTLM | Só aceita caminho local absoluto, recusado antes de tocar no disco | `notion.js` (`uploadImage`) |
| Arquivo qualquer enviado como print | Extensão de imagem, arquivo comum (sem atalho), até 20 MB e assinatura de imagem conferida | `notion.js` (`uploadImage`, `isImageData`) |
| Card pela metade quando um print é inválido | Prints são enviados antes de criar o card | `notion.js` (`createTask`) |
| Instrução maliciosa dentro do prompt de um card | Não mitigado no código: o prompt é executado pelo Claude como está. Só a integração dona do token escreve na base | — |
| Comando arbitrário via git | `execFile` com argumentos em lista, sem shell | `server.js` (`conferir_tarefa`) |

## Auth

Integração interna do Notion com permissão de ler, atualizar e inserir conteúdo, conectada só à página das bases. O alcance do MCP é o alcance dessa integração.

## Segredos

| Segredo | Onde está configurado |
|---|---|
| `NOTION_TOKEN` (plugin) | Keychain do sistema, via `/plugin` > tarefas-projetos > configurar |
| `NOTION_TOKEN` (cópia de uso, se rodada à parte) | Variável de ambiente da sessão que a inicia |

Rotação:
1. Emitir: https://www.notion.so/profile/integrations > integração > gerar novo segredo.
2. Atualizar todos os locais: `/plugin` > tarefas-projetos > configurar > Token do Notion; e a variável da cópia de uso, se houver.
3. Reimplantar: `/reload-plugins`.
4. Verificar: pedir "lista os projetos" (`listar_projetos` responde sem erro 401).
5. Revogar o segredo antigo, se o Notion não o tiver invalidado ao gerar o novo.

## Dependências

- Diretas: `@modelcontextprotocol/sdk` ^1.32.2 e `zod` ^4.6.7, só do registro npm (regra do `CLAUDE.md`).
- Scanner: `npm audit`, que roda junto com o `npm ci`.
- Política de atualização e licenças aceitas: não definidas.

## Dados pessoais

- Prints podem mostrar dados pessoais da tela analisada: vão para o Notion, anexados ao card.
- `NOTION_RESPONSAVEL_ID` grava um usuário do Notion em "Responsável".
- Com a revisão pelo Codex ligada, o rascunho do card (que pode citar dados do sistema) vai à OpenAI pelo codex-plugin-cc.
- O MCP não guarda nada localmente e não tem telemetria; só fala com `api.notion.com` (`network.hosts` do `plugin.json`).

## Auditorias

| Data | Ferramenta | Achados abertos (link para tarefas) |
|---|---|---|
| 2026-12-12 | `npm audit` (via `npm ci` na cópia de uso) | 0 |
