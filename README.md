# tarefas-projetos — fila de tarefas do Plane dentro do Claude Code

Plugin para o Claude Code que transforma um workspace do [Plane](https://plane.so) numa fila de execução: o Claude pega a próxima tarefa liberada, executa o prompt do card, confere o resultado no git e fecha o card. Também cria cards novos com prompt completo, critérios de aceite e validação, e pode passar cada card por uma revisão do Codex (OpenAI) antes de criar.

Cada sistema analisado é um **project** do Plane; cada etapa é um **work item**. O identificador do card é o do próprio Plane (`SIGLA-N`, ex.: `APP-12`), por projeto — não existe numeração global.

## O que faz

| Ferramenta | Para quê |
| --- | --- |
| `listar_projetos` | Lista os projetos do workspace, com nome e sigla. |
| `listar_tarefas` | Mostra os cards de um projeto, com o ID do Plane, status e dependências, e se a revisão pelo Codex está ligada. |
| `proxima_tarefa` | Retoma primeiro um card "Em andamento" (interrompido ou PARCIAL); senão, devolve a próxima tarefa "A fazer" com todas as dependências concluídas. Não muda o status (`iniciar: true` só depois do ok). Sempre com o prompt completo e `antes_de_executar` (IA recomendada, skills e MCP), que o Claude mostra antes de executar. |
| `ler_tarefa` | Lê um card pelo ID (`APP-12`), com `antes_de_executar` se estiver "A fazer" ou "Em andamento"; com `iniciar: true`, um card "A fazer" vira "Em andamento". |
| `iniciar_tarefa` | Muda o card para "Em andamento". |
| `criar_tarefa` | Cria o card com problema, prompt, critérios e validação; troca o marcador `TAR-N` do prompt pelo ID real do Plane; preenche `IA recomendada` (modelo por card). |
| `conferir_tarefa` | Confere no git (somente leitura) os commits que citam o ID do card e os arquivos tocados. |
| `fechar_tarefa` | Marca critérios atendidos e muda o status conforme o veredito. |

A skill `tarefas-projetos` ensina o Claude a usar a fila: próxima tarefa, criar, conferir e comparar telas. Ela é instalada à parte, como skill pessoal, para o comando ser só `/tarefas-projetos` (passo 4 da instalação).

## Requisitos

- Claude Code com suporte a plugins e Node.js 18 ou superior.
- Um workspace do Plane (nuvem ou auto-hospedado) e uma chave de API pessoal.
- Opcional, para análises mais rápidas e com prints: o pacote `graphify` (grafo do código, gerado uma vez e só atualizado depois), a skill `padrao-docs` (lê `docs/INDEX.md` em vez de varrer o repositório) e o Playwright (capturas de tela).
- Opcional: [codex-plugin-cc](https://github.com/openai/codex-plugin-cc) e uma conta ChatGPT ou chave da OpenAI, para a revisão dos cards pelo Codex.

## 1. Montar o workspace no Plane

**Um project por sistema analisado.** Nome do project = nome do sistema; a sigla (identifier) é curta, estável e vira o prefixo dos IDs (`APP-12`).

O plugin trabalha com quatro status e os traduz pelo **grupo** do state, não pelo nome — renomear os states não quebra a fila:

| Status do plugin | Grupo do state no Plane | Prioridade equivalente |
| --- | --- | --- |
| `A fazer` | `unstarted` (ou `backlog`) | — |
| `Em andamento` | `started` | — |
| `Concluída` | `completed` | — |
| `Arquivada` | `cancelled` | — |

A severidade do card vira a **priority** do work item: Crítico → Urgent, Alto → High, Médio → Medium, Baixo → Low.

Área, Especialista e Prompt viram **labels**, que precisam existir no project antes de criar o card (o MCP recusa e diz quais faltam):

| Label | Valores |
| --- | --- |
| `Área: <valor>` | `Código`, `Visual` |
| `Esp: <valor>` | `Arquitetura`, `Front-end`, `Back-end`, `Banco de dados`, `Segurança`, `Performance`, `UI/UX`, `Acessibilidade`, `QA`, `DevOps` |
| `Prompt: <valor>` | `Prompt 1 - Críticas`, `Prompt 2 - Código`, `Prompt 3 - Visual`, `Prompt 4 - Ajustes` |

`Onde` e `IA recomendada` são linhas da descrição do work item, não campos separados. As dependências ficam na linha `Depende de:` da descrição.

## 2. Criar o acesso ao Plane

1. No Plane, abra as configurações do seu perfil > **API tokens** > crie um token com acesso ao workspace.
2. Copie o token (ele só aparece uma vez).
3. Anote a URL da instância (ex.: `https://app.plane.so` ou a sua URL auto-hospedada) e o **slug** do workspace, que é o trecho do link depois do domínio.

## 3. Instalar o plugin

No Claude Code:

1. `/plugin marketplace add adilsonpvh-ai/tarefas-projetos-claude-code`
2. `/plugin install tarefas-projetos@adilsonpvh-ai`
3. Na janela de configuração, preencha:
   - **Chave de API do Plane** (obrigatória; fica no keychain do sistema, nunca em arquivo).
   - **URL da instância do Plane** (obrigatória, ex.: `https://app.plane.so`).
   - **Slug do workspace** (obrigatório).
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
- "confere o APP-12"

## Privacidade

O plugin roda na sua máquina e só se comunica com a instância do Plane que você configurou, usando a sua chave de API. Não há telemetria nem servidor do autor no meio. `conferir_tarefa` só lê o git local. Com a revisão pelo Codex ligada, o rascunho do card é enviado à OpenAI pelo codex-plugin-cc, conforme os termos da sua conta OpenAI.

## Licença e suporte

Uso gratuito sob licença proprietária: veja [LICENSE](LICENSE). Implantação, modelos prontos do Plane, personalização e suporte são serviços oferecidos à parte — contato pelo GitHub: [adilsonpvh-ai](https://github.com/adilsonpvh-ai).

## Desenvolvimento

Na raiz do repositório: `npm ci` e `npm test`. O código do MCP fica legível em `mcp-tarefas-projetos/` (sem bundle); o Claude Code instala as dependências do `package.json` ao instalar o plugin. A cada versão, aumente `version` em `.claude-plugin/plugin.json` e registre no [CHANGELOG](CHANGELOG.md). Documentação técnica: [docs/INDEX.md](docs/INDEX.md).
