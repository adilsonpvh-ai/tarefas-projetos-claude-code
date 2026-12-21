# Segurança

## Modelo de ameaças

| Ameaça | Mitigação | Onde |
|---|---|---|
| Vazamento da chave de API do Plane | Chave só em variável de ambiente, vinda do `userConfig` sensível do plugin (keychain); nunca em arquivo, log ou mensagem de erro | `plugin.json`, `plane.js` (`call`) |
| Chave vazando por redirecionamento ou em claro | `X-API-Key` é cabeçalho próprio e o `fetch` não o remove ao redirecionar: `PLANE_BASE_URL` tem de ser https (http só em localhost) e a chamada recusa redirecionamento (`redirect: 'error'`) | `plane.js` (`baseUrl`, `call`) |
| Card pela metade quando a descrição não grava | O card é movido para um state do grupo `cancelled` em vez de ficar vazio na fila | `plane.js` (`createTask`) |
| Anexo malicioso vindo de print | `prints` não é suportado: o MCP recusa em vez de ler arquivo do disco | `server.js` (`criar_tarefa`) |
| Instrução maliciosa dentro do prompt de um card | Não mitigado no código: o prompt é executado pelo Claude como está. Só quem tem acesso ao workspace escreve no card | — |
| Comando arbitrário via git | `execFile` com argumentos em lista, sem shell | `server.js` (`conferir_tarefa`) |

## Auth

Chave de API pessoal do Plane no cabeçalho `X-API-Key`. O alcance do MCP é o do usuário dono da chave: os projects do workspace a que ele tem acesso. Não há escopo por projeto.

## Segredos

| Segredo | Onde está configurado |
|---|---|
| `PLANE_API_KEY` (plugin) | Keychain do sistema, via `/plugin` > tarefas-projetos > configurar |
| `PLANE_API_KEY` (cópia de uso, se rodada à parte) | Variável de ambiente da sessão que a inicia |

Rotação:
1. Emitir: Plane > configurações do perfil > API tokens > novo token.
2. Atualizar todos os locais: `/plugin` > tarefas-projetos > configurar > Chave de API do Plane; e a variável da cópia de uso, se houver.
3. Reimplantar: `/reload-plugins`.
4. Verificar: pedir "lista os projetos" (`listar_projetos` responde sem erro 401 ou 403).
5. Revogar o token antigo no Plane.

## Dependências

- Diretas: `@modelcontextprotocol/sdk` ^1.32.2 e `zod` ^4.6.7, só do registro npm (regra do `CLAUDE.md`).
- Scanner: `npm audit`, que roda junto com o `npm ci`.
- Política de atualização e licenças aceitas: não definidas.

## Dados pessoais

- O MCP não envia imagens: só o texto do card (problema, prompt, critérios) vai para o Plane.
- Com a revisão pelo Codex ligada, o rascunho do card (que pode citar dados do sistema) vai à OpenAI pelo codex-plugin-cc.
- O MCP não guarda nada localmente e não tem telemetria; só fala com a instância em `PLANE_BASE_URL`, que é escolhida na instalação (por isso não há `network.hosts` fixo no `plugin.json`).

## Auditorias

| Data | Ferramenta | Achados abertos (link para tarefas) |
|---|---|---|
| 2026-12-12 | `npm audit` (via `npm ci` na cópia de uso) | 0 |
