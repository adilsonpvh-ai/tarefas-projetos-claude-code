# tarefas-projetos — fila de tarefas do Notion dentro do Claude Code

Plugin para o Claude Code que transforma uma base do Notion numa fila de execução: o Claude pega a próxima tarefa liberada, executa o prompt do card, confere o resultado no git e fecha o card. Também cria cards novos com prompt completo, critérios de aceite e validação, e pode passar cada card por uma revisão do Codex (OpenAI) antes de criar.

## O que faz

| Ferramenta | Para quê |
| --- | --- |
| `listar_projetos` | Lista os projetos da base. |
| `listar_tarefas` | Mostra os cards de um projeto, com TAR-N, status e dependências, e se a revisão pelo Codex está ligada. |
| `proxima_tarefa` | Retoma primeiro um card "Em andamento" (interrompido ou PARCIAL); senão, devolve a próxima tarefa "A fazer" com todas as dependências concluídas. Não muda o status (`iniciar: true` só depois do ok). Sempre com o prompt completo e `antes_de_executar` (IA recomendada, skills e MCP), que o Claude mostra antes de executar. |
| `ler_tarefa` | Lê um card pelo TAR-N, com `antes_de_executar` se estiver "A fazer" ou "Em andamento"; com `iniciar: true`, um card "A fazer" vira "Em andamento". |
| `iniciar_tarefa` | Muda o card para "Em andamento". |
| `criar_tarefa` | Cria o card com problema, prompt, critérios e validação; troca `TAR-N` pelo número real e anexa capturas de tela (`prints`) em "Evidência visual"; preenche `IA recomendada` (modelo por card). |
| `conferir_tarefa` | Confere no git (somente leitura) os commits que citam o TAR-N e os arquivos tocados. |
| `fechar_tarefa` | Marca critérios atendidos e muda o status conforme o veredito. |

A skill `tarefas-projetos` ensina o Claude a usar a fila: próxima tarefa, criar, conferir e comparar telas. Ela é instalada à parte, como skill pessoal, para o comando ser só `/tarefas-projetos` (passo 4 da instalação).

## Requisitos

- Claude Code com suporte a plugins e Node.js 18 ou superior.
- Uma conta Notion e uma integração interna (gratuita).
- Opcional, para análises mais rápidas e com prints: o pacote `graphify` (grafo do código, gerado uma vez e só atualizado depois), a skill `padrao-docs` (lê `docs/INDEX.md` em vez de varrer o repositório) e o Playwright (capturas de tela).
- Opcional: [codex-plugin-cc](https://github.com/openai/codex-plugin-cc) e uma conta ChatGPT ou chave da OpenAI, para a revisão dos cards pelo Codex.

## 1. Montar as bases no Notion

Crie uma página (ex.: "Tarefas de projetos") com duas bases. Os nomes das propriedades e dos status precisam ser exatamente estes.

**Base "Projetos"** (um item por sistema): só precisa de uma propriedade de título. `Status` é opcional.

**Base "Tarefas de projetos"**:

| Propriedade | Tipo | Obrigatória | Valores |
| --- | --- | --- | --- |
| `Nome da tarefa` | Título | sim | |
| `ID` | ID único | sim | o plugin mostra como `TAR-<número>` |
| `Status` | Status | sim | `A fazer`, `Em andamento`, `Concluída`, `Arquivada` |
| `Projeto` | Relação com a base Projetos | sim | |
| `Onde` | Texto | sim | |
| `Severidade` | Seleção | não | `Crítico`, `Alto`, `Médio`, `Baixo` |
| `Área` | Seleção | não | `Código`, `Visual` |
| `Especialista` | Seleção | não | `Arquitetura`, `Front-end`, `Back-end`, `Banco de dados`, `Segurança`, `Performance`, `UI/UX`, `Acessibilidade`, `QA`, `DevOps` |
| `Prompt` | Seleção | não | `Prompt 1 - Críticas`, `Prompt 2 - Código`, `Prompt 3 - Visual`, `Prompt 4 - Ajustes` |
| `Responsável` | Pessoa | não | |
| `IA recomendada` | Seleção | não | Modelo e esforço por card (ex.: `Sonnet 5.5 · Medium`); o `criar_tarefa` só aceita opções que já existem |

O ID de uma base são os 32 caracteres do link dela: `notion.so/<espaço>/`**`0123456789abcdef0123456789abcdef`**`?v=...`.

## 2. Criar o acesso ao Notion

1. Abra https://www.notion.so/profile/integrations > "Nova integração" > tipo interna, com permissão de ler, atualizar e inserir conteúdo.
2. Copie o "Segredo de integração interna" (começa com `ntn_`).
3. No Notion, abra a página das bases > menu "..." > Conexões > adicione a integração.

## 3. Instalar o plugin

No Claude Code:

1. `/plugin marketplace add adilsonpvh-ai/tarefas-projetos-claude-code`
2. `/plugin install tarefas-projetos@adilsonpvh-ai`
3. Na janela de configuração, preencha:
   - **Token do Notion** (obrigatório; fica no keychain do sistema, nunca em arquivo).
   - **ID da base Tarefas de projetos** (obrigatório).
   - ID da base Projetos e ID do responsável (opcionais).
   - **Revisar cards com o Codex** (opcional, desligado por padrão).
4. Instale a skill como skill pessoal, para o comando aparecer só como `/tarefas-projetos` (skill dentro de plugin sempre vira `/tarefas-projetos:tarefas-projetos`). No Git Bash:
   `mkdir -p ~/.claude/skills/tarefas-projetos && cp ~/.claude/plugins/marketplaces/adilsonpvh-ai/skill/tarefas-projetos/SKILL.md ~/.claude/skills/tarefas-projetos/`
   Repita o `cp` depois de cada `/plugin marketplace update adilsonpvh-ai`.
5. Rode `/reload-plugins` e confira em `/mcp`.

Para mudar a configuração depois: `/plugin` > tarefas-projetos > configurar.

## Revisão dos cards pelo Codex (opcional)

Com a opção ligada, antes de criar cada card o Claude envia o rascunho ao Codex em modo somente leitura, aplica os ajustes pertinentes e grava o parecer no card, na seção "Revisão Codex". O MCP recusa criar o card sem esse parecer enquanto a opção estiver ligada.

Para usar, instale o plugin da OpenAI e faça o login:

1. `/plugin marketplace add openai/codex-plugin-cc`
2. `/plugin install codex@openai-codex`
3. `/codex:setup`

O uso do Codex consome a sua conta ou chave da OpenAI.

## Usar

No repositório do sistema, peça ao Claude:

- "qual a próxima tarefa do Meu Sistema?"
- "cria a tarefa para corrigir X"
- "confere o TAR-216"

## Privacidade

O plugin roda na sua máquina e só se comunica com `api.notion.com`, usando o seu token. As capturas enviadas em `prints` vão para o seu Notion, anexadas ao card. Não há telemetria nem servidor do autor no meio. `conferir_tarefa` só lê o git local. Com a revisão pelo Codex ligada, o rascunho do card é enviado à OpenAI pelo codex-plugin-cc, conforme os termos da sua conta OpenAI.

## Licença e suporte

Uso gratuito sob licença proprietária: veja [LICENSE](LICENSE). Implantação, modelos prontos do Notion, personalização e suporte são serviços oferecidos à parte — contato pelo GitHub: [adilsonpvh-ai](https://github.com/adilsonpvh-ai).

## Desenvolvimento

Na raiz do repositório: `npm ci` e `npm test`. O código do MCP fica legível em `mcp-tarefas-projetos/` (sem bundle); o Claude Code instala as dependências do `package.json` ao instalar o plugin. A cada versão, aumente `version` em `.claude-plugin/plugin.json` e registre no [CHANGELOG](CHANGELOG.md). Documentação técnica: [docs/INDEX.md](docs/INDEX.md).
