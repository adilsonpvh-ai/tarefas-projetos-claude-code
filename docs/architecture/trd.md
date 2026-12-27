# Requisitos técnicos e contratos

> Contratos do MCP legado, fora do plugin desde a 5.0.0 (ADR 0007). O plugin não tem contrato próprio: a skill usa o MCP do Plane, no formato de `skill/tarefas-projetos/references/esqueleto-prompt.md`.

## Limites com número (do código)

| Limite | Valor | Onde |
|---|---|---|
| Prints por card | não suportado; `criar_tarefa` não tem o parâmetro `prints` (anexe à mão no Obsidian) | `tools.js` (`criar_tarefa`) |
| Prompt do card | mínimo 200 caracteres e as 9 seções do esqueleto | `tools.js` (`criar_tarefa`) |
| Corpo do card | um arquivo `SIGLA-NN - Título.md`, gravado de uma vez | `obsidian.js` (`buildBody`, `criaNota`, `gravaNota`) |
| Número do card | maior número entre os cards e as reservas + 1, reservado de forma exclusiva em `.reservas/<número>`; reserva de criação interrompida deixa o número pulado | `obsidian.js` (`reservaNumero`) |
| Sigla do projeto | 2 a 12 letras ou números maiúsculos, começando por letra | `obsidian.js` (`createProject`) |
| Saída do git lida | até 4 MB | `tools.js` (`conferir_tarefa`) |

Não há requisito de latência ou volume definido. Só o Plane usa rede: 10 s por chamada, sem repetição em falha de rede; resposta 429 é repetida até 2 vezes, esperando o `retry-after` (teto de 60 s). No cofre, a única retentativa é a de renomear arquivo preso por outro programa (`EPERM`, `EACCES`, `EBUSY`): até 5 tentativas, 750 ms de espera somada (`renomeia` em `obsidian.js`).

## Contratos de fronteira

| Contrato | Direção | Outro lado | Auth | Schema (onde está) | Versão e compatibilidade | Idempotência e retentativa |
|---|---|---|---|---|---|---|
| Ferramentas MCP (stdio) | entrada | Claude Code, Codex ou Antigravity | processo local | schemas `zod` em `tools.js` | segue `version` do `package.json` | leituras idempotentes; `criar_tarefa` recusa nome já existente no projeto (comparação normalizada); sem retentativa |
| Cofre do Obsidian | saída | pasta `OBSIDIAN_VAULT` (arquivos `.md`) | permissão do sistema de arquivos | layout e frontmatter abaixo | formato próprio, sem versão | mudar status é idempotente; criar card não é, mas reserva o número com `wx` antes de gravar, então processos simultâneos no mesmo cofre local não repetem ID; dois arquivos com o mesmo ID são recusados em toda leitura ou gravação pelo ID |
| Plane (opcional) | saída e entrada (só status) | API REST `/api/v1` da instância (`work-items`) | `X-API-Key` | `plane.js`; itens achados por `external_source`/`external_id` | instância self-hosted sem relações nem PQL | envio cria só o que falta; falha vira `aviso_plane` |
| git | saída | repositório local informado em `repo` | — | `git log --grep`, `git show --name-only`, `git status --short` | qualquer git com essas opções | somente leitura |
| Configuração | entrada | Claude Code, Codex ou Antigravity | — | `userConfig.obsidian_vault`, `plane_api_key`, `plane_base_url` e `plane_workspace` (os três últimos opcionais; viram `PLANE_API_KEY`, `PLANE_BASE_URL` e `PLANE_WORKSPACE`) no plugin, `mcp_servers.tarefas-projetos` no `.codex/config.toml` (Codex) ou `mcpServers.tarefas-projetos` no `mcp_config.json` (Antigravity) | — | — |

## Formato dos arquivos no cofre

```
<cofre>/<Nome do projeto>/_projeto.md
<cofre>/<Nome do projeto>/SIGLA-NN - Título.md   (SIGLA-00 - Diagnóstico.md = diagnóstico do projeto)
  A fazer|Em andamento|Concluída|Arquivada/SIGLA-NN - Título.md   (as 4 pastas nascem com o projeto; o card muda de pasta só quando o MCP muda o status)
  .reservas/<número>   (arquivo vazio, um por número já entregue; não apagar: é o que impede repetir ID)
```

Cada projeto é uma pasta com o nome do sistema; `\ / : * ? " < > |` no nome viram `-` (`nomeDePasta`). Pasta sem `_projeto.md` com `sigla` não é projeto.

**Nota fora da pasta do status** (status mudado à mão no Obsidian, ou card de versão antiga na raiz): o MCP acha o card na raiz e nas 4 subpastas, usa o status do frontmatter e nenhuma consulta move ou reescreve nada. Para corrigir, arraste a nota no Obsidian para a pasta do status; a próxima transição feita pelo MCP (`iniciar_tarefa`, `fechar_tarefa`) também a move.

**`_projeto.md`:** frontmatter com `nome`, `sigla`, `status` (`Em análise`, `Prompts entregues`, `Em correção`, `Concluído`), `origem`, `stack`, `ferramenta_destino`, `analisado_em`. `criar_tarefa` e `fechar_tarefa` acertam `status`, `progresso` e `atualizado_em` pelos cards; `mudar_status_projeto` grava o status escolhido (regras em `fluxos.md`).

**Gravação atômica:** cada nota é escrita num temporário na mesma pasta (`<nota>.<8 hex>.tmp`) e só então publicada: `rename` ao regravar, `link` ao criar. Em sistema de arquivos sem hard link, a criação grava direto no destino com `wx` e apaga o que ficar pela metade; nesse caso, encerrar o processo no meio pode deixar um card incompleto.

**`SIGLA-NN - Título.md` (card):** frontmatter com `nome`, `status` (um dos 4 de `fluxos.md`), `severidade`, `area`, `especialista`, `prompt_tipo`, `ia_recomendada` (um cliente ou os três separados por ` | `; o MCP devolve e apresenta somente a recomendação do cliente atual da sessão, com equivalência automática em cards antigos), `onde`. Corpo, nesta ordem:

1. `# <nome>`
2. `## Problema e impacto`
3. linha `Depende de: ...` (IDs `SIGLA-N` ou `nenhuma`)
4. `## Prompt`, com o prompt num bloco cercado; a cerca é de crases em número maior que qualquer sequência de crases do prompt (`cercaPara`)
5. `## Critérios de aceite`, lista `- [ ]` / `- [x]`
6. `## Validação`
7. `## Partes para o Orca`, só com `agente`, `onda` ou `partes` em `criar_tarefa`: um bloco cercado `json`, que fica fora do texto lido (dependências, ficha)
8. `## O que falta (AAAA-MM-DD)`, acrescentado por `fechar_tarefa` nos vereditos PARCIAL e NAO_CONCLUIDA
9. `## Status vindo do Plane (AAAA-MM-DD)`, acrescentado quando o status do card vem do Plane

Com o Plane, o frontmatter ganha `plane_status` (`status do pai|status efetivo` vistos lá) e `plane_partes` (IDs dos sub-itens já enviados, para não recriar o que foi apagado lá).

**Frontmatter:** o código grava cada valor em JSON (`chave: "valor"`), que é YAML válido e vira propriedade no Obsidian. Valor escrito à mão sem aspas (`status: A fazer`) também é lido (`fmLe`). Ao atualizar uma nota, só mudam as linhas das chaves gravadas na operação (`status` e `ia_recomendada` no card; `status`, `progresso` e `atualizado_em` no `_projeto.md`); `tags`, campos próprios, comentários e fim de linha ficam como estavam (`fmTroca`). Se uma dessas chaves estiver em várias linhas, repetida, com o nome entre aspas ou com comentário na linha, a gravação é recusada citando arquivo e chave, sem alterar a nota.

**Como cada leitor lê:**

| Leitor | Faz | Aceita |
|---|---|---|
| `lePrompt` | devolve o bloco cercado da seção "Prompt", inteiro | prompt com linhas em branco, crases e `##` por dentro |
| `parseCriterios` / `trocaCriterios` | procuram a lista na seção "Critérios de aceite" | `- [ ]`, `- [x]` e `- [X]`, com `-` ou `*` |
| `shapeTask` | lê o frontmatter do card | valores com ou sem aspas |
| `parseDeps` | lê os IDs da linha "Depende de" | `Depende de: APP-1 e APP-2` |

Card sem lista de critérios legível: `fechar_tarefa` recusa CONCLUIDA.

**Evidência no git:** `fechar_tarefa` com CONCLUIDA exige o `repo` da sessão e um commit alcançável do HEAD com `fecha SIGLA-N` no assunto ou no corpo; recusa antes de gravar. Commit só em outra branch ou menção ao ID não bastam. `sem_commit: true` dispensa (card sem código, com confirmação do usuário). `conferir_tarefa` lista o mesmo conjunto de commits (`commitsQueCitam`). A referência no git não substitui a conferência de cada critério.

## Ferramentas MCP

| Ferramenta | Grava no cofre? |
|---|---|
| `listar_projetos`, `listar_tarefas`, `projeto_do_repositorio`, `opcoes_projeto`, `conferir_tarefa` | não |
| `proxima_tarefa`, `ler_tarefa` | não (card "A fazer" sai sem o prompt); com o Plane, `listar_tarefas`, `proxima_tarefa` e `ler_tarefa` podem gravar o status vindo de lá |
| `enviar_plane` | só `plane_status`, no projeto da sessão; sem `confirmado: true` não envia nem grava |
| `selecionar_projeto` | não; guarda a escolha na memória do processo do servidor (uma por sessão do cliente); exige `confirmado: true` |
| `iniciar_tarefa` | sim, status no frontmatter do card (e `ia_recomendada`, se o card não tinha); exige `aprovado: true` e devolve o prompt |
| `criar_projeto` | sim, pasta nova e `_projeto.md` |
| `criar_tarefa` | sim, `SIGLA-NN - Título.md` novo, a reserva do número em `.reservas/` e o andamento no `_projeto.md` e no `SIGLA-00` |
| `fechar_tarefa` | sim, critérios marcados, nota "O que falta" e status, numa escrita só; depois o andamento no `_projeto.md` e no `SIGLA-00` |
| `gravar_diagnostico` | sim, seção datada no `SIGLA-00` |
| `mudar_status_projeto` | sim, `status`, `progresso` e `atualizado_em` no `_projeto.md` e o andamento no `SIGLA-00` (projeto sem card: só o `status`) |

Em sessão sem projeto próprio, `criar_tarefa`, `gravar_diagnostico`, `mudar_status_projeto` e `fechar_tarefa` só gravam no projeto selecionado, e `iniciar_tarefa` é recusado (exige sessão vinculada). `criar_projeto` continua permitido e não seleciona o projeto criado.

As transições de status estão em `fluxos.md`.
