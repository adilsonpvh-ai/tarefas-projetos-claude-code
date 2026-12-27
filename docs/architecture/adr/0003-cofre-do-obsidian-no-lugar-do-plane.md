# 0003 · Trocar o Plane pelo cofre do Obsidian
Status: Substituído por 0007
Data: 2026-12-22
Escopo: global

## Contexto
Até a v3.4.0 os cards ficavam num workspace do Plane, acessado pela API REST (`plane.js`): chave de API no keychain, URL da instância, retentativa, tempo limite, states e labels a criar, e um `description_html` que o editor do Plane reescrevia ao salvar (prompt cortado na linha em branco, listas sem checkbox). Boa parte do código e das armadilhas existia só para conviver com isso. O usuário quer os projetos no Obsidian, uma pasta por projeto.

## Decisão
Usamos um cofre do Obsidian como backend, no lugar do Plane. `plane.js` sai e entra `mcp-tarefas-projetos/obsidian.js`, que lê e grava arquivos `.md` com `node:fs`, sem rede.
- Cada projeto é uma pasta com o nome do sistema, com `_projeto.md` (frontmatter: nome, sigla, status, origem, stack, ferramenta_destino, analisado_em) e um `SIGLA-N.md` por card (frontmatter e corpo markdown; formato em `architecture/trd.md`).
- A única configuração é `OBSIDIAN_VAULT` (`userConfig` `obsidian_vault`, tipo `directory`).
- As 11 ferramentas (e, na 4.1.0, mais duas: `mudar_status_projeto` e `gravar_diagnostico`), a fila (`queue.js`), o ID `SIGLA-N`, os 4 status e o escopo por repositório não mudam. O marcador do repositório passa de `Plane: SIGLA` para `Obsidian: SIGLA`.
- Versão 4.0.0 (muda a configuração e o formato de armazenamento).

## Alternativas descartadas
- Manter o Plane: continua exigindo chave, rede e um HTML que o editor reescreve; não atende o pedido de ter tudo no Obsidian.
- Migrar os cards do Plane para o cofre: descartado pelo usuário; o cofre começa vazio e o Plane fica só como histórico, como já foi feito com o Notion.
- Usar a API de plugin do Obsidian (Local REST API): exigiria o Obsidian aberto e um plugin; ler e gravar os arquivos direto funciona com o Obsidian fechado.

## Consequências
- Sem migração: cards antigos do Plane não aparecem no cofre.
- Sem rede e sem chave: some a classe de risco de credencial; o risco passa a ser caminho (o cofre é o escopo; `nomeDePasta` sanitiza o nome da pasta) e o fato de o prompt do card ser executado como está (quem escreve no cofre controla o prompt).
- Perde a UI de board/Kanban do Plane; ganha arquivos legíveis, editáveis à mão e versionáveis com git.
- Edição simultânea do mesmo card (duas sessões, ou o Obsidian aberto) não tem trava: vale a última gravação. Card novo não sobrescreve outro (`wx`, número = maior existente + 1).
- O status do projeto (`_projeto.md`) não tem ferramenta: edita-se à mão.
- Somem states, labels, priority, HTML do editor, fixtures do Plane, corte do prompt na linha em branco, tempo limite e retentativa. Área, Especialista e Tipo de prompt viram texto livre (padrão mais o que o projeto já usa).
- Fica obrigatório: testes usam um cofre temporário (`OBSIDIAN_VAULT` em `mkdtemp`), nunca o cofre real.
