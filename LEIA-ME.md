# Tarefas de projetos no Claude Code

Duas peças:

- `mcp-tarefas-projetos/`: servidor MCP (Node 18+) que lê e grava os cards da base "Tarefas de projetos" do Notion.
- `skill/tarefas-projetos/`: skill com as regras (próxima tarefa, criar, conferir, ver a tela).

## 1. Criar o acesso ao Notion (uma vez)

1. Abra https://www.notion.so/profile/integrations e crie uma integração interna no seu espaço de trabalho, com permissão de ler, atualizar e inserir conteúdo.
2. Copie o segredo da integração (começa com `ntn_` ou `secret_`).
3. No Notion, abra a página "Prompt para projetos" > menu "..." > Conexões > adicione a integração. Isso libera as duas bases que ficam dentro dela.

## 2. Instalar como plugin (recomendado)

O repositório é um marketplace do Claude Code com o plugin `tarefas-projetos` (MCP + skill). No Claude Code:

1. `/plugin marketplace add adilsonpvh-ai/tarefas-projetos-claude-code`
2. `/plugin install tarefas-projetos@adilsonpvh-ai`
3. Na janela de configuração, cole o token do Notion (fica no keychain do sistema). Os IDs de responsável e da base de projetos são opcionais.
4. Reinicie o Claude Code e confira em `/plugin` e `/mcp`.

Repositório privado: o Claude Code usa as credenciais do git (`gh auth login` basta). Para atualização automática em segundo plano, defina `GITHUB_TOKEN` no ambiente.

## 3. Instalação manual (alternativa)

Clone o repositório num lugar fixo e registre o MCP (troque o segredo):

    claude mcp add --scope user --env NOTION_TOKEN=SEU_SEGREDO --transport stdio tarefas-projetos -- node C:/caminho/tarefas-projetos-claude-code/mcp-tarefas-projetos/dist/server.js

Opcional, antes de `--transport`: `--env NOTION_RESPONSAVEL_ID=<id>` e `--env NOTION_PROJECTS_DB=<id>`. Copie `skill/tarefas-projetos` para `~/.claude/skills/tarefas-projetos`. Não use junto com o plugin: duplica o MCP e a skill.

## 4. Usar

Dentro do Claude Code, no repositório do sistema:

- "qual a próxima tarefa do Pagamentos IAAMO?"
- "confere o TAR-216"
- "abre a Visão Geral, tira captura e compara com o desenho"
- "cria a tarefa para corrigir X"

## Ferramentas do MCP

`listar_projetos`, `listar_tarefas`, `proxima_tarefa`, `ler_tarefa`, `iniciar_tarefa`, `criar_tarefa`, `conferir_tarefa`, `fechar_tarefa`.

`conferir_tarefa` só lê o git (`git log`, `git show`, `git status`). Nenhuma ferramenta edita código.

## Desenvolvimento

Em `mcp-tarefas-projetos/`: `npm ci`, `npm test`, e `npm run build` para gerar `dist/server.js` (arquivo único, sem `node_modules`, usado pelo plugin). Sempre rode o build e commite o `dist/` depois de mudar o código.

Testa a escolha da próxima tarefa, a leitura de dependências e a montagem do card com o Notion simulado.
