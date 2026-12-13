# Tarefas de projetos no Claude Code

Duas peças:

- `mcp-tarefas-projetos/`: servidor MCP (Node 18+) que lê e grava os cards da base "Tarefas de projetos" do Notion.
- `skill/tarefas-projetos/`: skill com as regras (próxima tarefa, criar, conferir, ver a tela).

## 1. Criar o acesso ao Notion (uma vez)

1. Abra https://www.notion.so/profile/integrations e crie uma integração interna no seu espaço de trabalho, com permissão de ler, atualizar e inserir conteúdo.
2. Copie o segredo da integração (começa com `ntn_` ou `secret_`).
3. No Notion, abra a página "Prompt para projetos" > menu "..." > Conexões > adicione a integração. Isso libera as duas bases que ficam dentro dela.

## 2. Instalar o MCP (modo global)

Copie a pasta `mcp-tarefas-projetos` para um lugar fixo, por exemplo `C:\Users\adils\mcp-tarefas-projetos`, e nela rode:

    npm install

Depois registre no Claude Code para todos os projetos (troque o caminho e o segredo):

    claude mcp add --scope user --env NOTION_TOKEN=SEU_SEGREDO --transport stdio tarefas-projetos -- node C:\Users\adils\mcp-tarefas-projetos\server.js

Opcional, na mesma linha, antes de `--transport`:

- `--env NOTION_RESPONSAVEL_ID=<id do usuário no Notion>` para preencher "Responsável" nos cards novos.
- `--env NOTION_PROJECTS_DB=<id da base Projetos analisados>` para listar projetos mais rápido.

Confira com `claude mcp list`.

## 3. Instalar a skill (modo global)

Copie a pasta `skill/tarefas-projetos` para `C:\Users\adils\.claude\skills\tarefas-projetos`.

## 4. Usar

Dentro do Claude Code, no repositório do sistema:

- "qual a próxima tarefa do Pagamentos IAAMO?"
- "confere o TAR-216"
- "abre a Visão Geral, tira captura e compara com o desenho"
- "cria a tarefa para corrigir X"

## Ferramentas do MCP

`listar_projetos`, `listar_tarefas`, `proxima_tarefa`, `ler_tarefa`, `iniciar_tarefa`, `criar_tarefa`, `conferir_tarefa`, `fechar_tarefa`.

`conferir_tarefa` só lê o git (`git log`, `git show`, `git status`). Nenhuma ferramenta edita código.

## Teste

    npm test

Testa a escolha da próxima tarefa, a leitura de dependências e a montagem do card com o Notion simulado.
