# Segurança

## Modelo de ameaças

No plugin (ADR 0007), a skill lê e grava no Plane pelo MCP do cliente. Quem pode escrever no projeto do Plane controla o prompt dos cards; a skill trata o texto como dado, e o ok antes de executar é a mitigação, garantida só por ela. A tabela abaixo trata do MCP legado, do git e do mod.

| Ameaça | Mitigação | Onde |
|---|---|---|
| Escrita fora do cofre (nome de projeto com `..` ou separador de caminho) | Todo caminho nasce de `OBSIDIAN_VAULT`; o nome da pasta passa por `nomeDePasta`, que troca `\ / : * ? " < > \|` por `-`; o card é achado pela sigla e pelo número, nunca por caminho informado | `obsidian.js` (`vault`, `nomeDePasta`, `createProject`) |
| Card sobrescrito ou perdido | Card novo grava com flag `wx` (recusa arquivo existente e tenta o próximo número, até 5 vezes); alterar card é um `writeFile` só, com critérios, nota e status juntos | `obsidian.js` (`createTask`, `reescreve`, `closeTask`) |
| Edição simultânea no mesmo card (duas sessões, ou o Obsidian aberto) | Não mitigado: não há trava; vale a última gravação. Evite fechar o mesmo card em duas sessões | — |
| Anexo malicioso vindo de print | `criar_tarefa` não tem parâmetro de anexo: o MCP nunca lê arquivo do disco para o card | `tools.js` (`criar_tarefa`) |
| Instrução maliciosa dentro do prompt de um card | Não mitigado no código: o prompt é executado pelo Claude como está. Quem escreve no cofre controla o prompt | — |
| Comando arbitrário via git | `execFile` com argumentos em lista, sem shell | `tools.js` (`conferir_tarefa`) |
| `git.exe` malicioso na pasta do repositório ou da sessão (o Windows procura na pasta atual antes do `PATH`) | O git é aberto com o `cwd` na pasta do Node e recebe o repositório por `-C`, então só vale o do `PATH`. Código novo que abra subprocesso precisa fazer o mesmo | `tools.js`, `scripts/segundo-cerebro.mjs` |
| Chave do Plane vazada | MCP legado: variável `PLANE_API_KEY` no registro do cliente, fora do repositório; vai só no cabeçalho, com https obrigatório (fora de localhost) e redirecionamento recusado; não entra em log, erro nem arquivo | `plane.js` (`raizDaApi`, `call`) |
| Quem tem acesso ao projeto no Plane fecha card no cofre | Não mitigado: é a decisão do ADR 0005; o card registra que o status veio do Plane | `plane.js` (`sincronizaCard`) |
| Mod do plugin roda dentro do Claude Code, com as permissões do usuário | Só lê o resultado das ferramentas deste plugin a origem de cada mensagem (não o texto) e o uso de `/model` e `/effort`; só muda modelo e esforço da sessão principal; sem rede, arquivo ou processo (`claude plugin validate .` lista o que ele chama) | `hooks/register.ts` (ADR 0004) |

## Auth

Na skill, a chave fica na configuração do MCP do Plane de cada cliente; o plugin não a lê. No MCP legado: sem o Plane, o servidor não usa rede nem credencial. Com o Plane configurado, ele chama a API da instância com a chave pessoal (`X-API-Key`), com o alcance que ela tiver no workspace. No cofre, o acesso é o do usuário do sistema operacional sobre a pasta do cofre. O alcance do MCP é o cofre inteiro (`OBSIDIAN_VAULT`); dentro dele, uma sessão vinculada a um repositório só lê e grava os cards do projeto dele (`projeto_do_repositorio`, `Obsidian: SIGLA`). Sessão sem projeto próprio (pasta de análise) lê qualquer projeto, mas só grava no projeto escolhido por `selecionar_projeto` (`confirmado: true`) e não inicia card. Marcadores `Obsidian:` diferentes na mesma pasta recusam ler e gravar. **Limite:** o servidor não prova que foi o usuário quem confirmou a seleção; é a mesma garantia do `aprovado: true`.

## Segredos

O plugin não pede segredo. O único envolvido é a chave do Plane, na configuração do MCP do cliente (ou em `PLANE_API_KEY` no MCP legado). Quem tem permissão de escrita na pasta do cofre (inclusive um serviço de sincronização) controla os prompts dos cards.

## Dependências

- Diretas: `@modelcontextprotocol/sdk` ^1.32.2 e `zod` ^4.6.7, só do registro npm (regra do `CLAUDE.md`).
- Scanner: `npm audit`, que roda junto com o `npm ci`.
- Política de atualização e licenças aceitas: não definidas.

## Dados pessoais

- A skill grava no Plane o texto dos cards, depois do ok.
- Sem o Plane, o MCP legado não envia nada para fora da máquina; não há telemetria. Com o Plane configurado, o nome, a descrição do projeto (Origem, Stack) e o texto dos cards (problema, prompt, critérios) vão para a instância informada.
- O MCP não guarda estado próprio; tudo fica nos `.md` do cofre.

O Segundo Cérebro roda em hooks locais dos clientes. O cofre separado é indicado no perfil, em `~/.codex/segundo-cerebro/cofres.json`, e não dentro do cofre das tarefas. Se ele não existir, não tiver `.obsidian` ou for caminho de rede, o hook falha sem gravar no cofre das tarefas. Na consulta, os trechos relacionados do cofre passam a compor o contexto da sessão que recebeu a tarefa. O hook grava o primeiro parágrafo da resposta, descarta o parágrafo que corresponde aos padrões de credenciais conhecidos e, depois disso, troca e-mail, CNPJ, CPF e telefone por reticências. Outros dados pessoais e senhas escritas em texto corrido não são filtrados. Ele não lê transcrições. O conteúdo recuperado é apresentado como referência histórica e não concede autorização para executar ações.

## Auditorias

| Data | Ferramenta | Achados abertos (link para tarefas) |
|---|---|---|
| 2026-12-12 | `npm audit` (via `npm ci` na cópia de uso) | 0 |
