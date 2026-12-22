# tarefas-projetos — fila de tarefas do Obsidian dentro do Claude Code

Plugin para o Claude Code que transforma um cofre do [Obsidian](https://obsidian.md) numa fila de execução: o Claude pega a próxima tarefa liberada, executa o prompt do card, confere o resultado no git e fecha o card. Também cria cards novos com prompt completo, critérios de aceite e validação. Cada projeto cria o card com as suas próprias opções e o seu contexto.

Cada sistema analisado é uma **pasta** do cofre, com o nome do projeto; cada etapa é uma **nota** `SIGLA-NN - Título.md` dentro dela (ex.: `Meu Sistema/APP-12 - Corrigir login.md`); `SIGLA-00 - Diagnóstico.md` é o diagnóstico do projeto. O card muda de subpasta com o status (`A fazer/`, `Em andamento/`, `Concluída/`, `Arquivada/`, criadas com o projeto e mantidas sozinhas); a raiz fica só com `_projeto.md` e o `SIGLA-00`. O identificador do card é a sigla do projeto mais o número (`SIGLA-NN`, dois dígitos), por projeto — não existe numeração global.

## O que faz

| Ferramenta | Para quê |
| --- | --- |
| `listar_projetos` | Lista os projetos do cofre, com nome e sigla. |
| `listar_tarefas` | Mostra os cards de um projeto, com o ID, status e dependências. |
| `projeto_do_repositorio` | Descobre o projeto do cofre do repositório aberto (sigla `Obsidian: SIGLA` no CLAUDE.md, linha Origem do projeto ou nome igual ao da pasta), para o card abrir só no projeto dele. Recusa se não achar ou se houver mais de um. |
| `sugerir_projeto` | Deriva nome, sigla, origem e stack do repositório, sem gravar; o Claude mostra em uma linha e só cria o projeto após o seu ok. |
| `criar_projeto` | Cria a pasta do projeto de um sistema novo, com a nota `_projeto.md` (nome, sigla, Origem, Stack, Ferramenta de destino), depois do ok do usuário. Recusa nome ou sigla que já existem. |
| `mudar_status_projeto` | Muda o status do sistema no `_projeto.md` (Em análise, Prompts entregues, Em correção, Concluído). |
| `gravar_diagnostico` | Grava o diagnóstico (resumo, cobertura, tabela) na nota `SIGLA-00 - Diagnóstico.md` do projeto; reanálise acrescenta uma seção datada. |
| `opcoes_projeto` | Mostra o que o projeto aceita num card novo (Área, Especialista e Tipo de prompt, os do padrão mais os que os cards dele já usam) e a descrição do projeto (Origem, Stack, Ferramenta de destino). |
| `proxima_tarefa` | Retoma primeiro um card "Em andamento" (interrompido ou PARCIAL); senão, devolve a próxima tarefa "A fazer" com todas as dependências concluídas. Não muda o status. De card "A fazer" traz só `antes_de_executar.apresentar` (ficha com modelo, nível, problema, escopo e critérios); o prompt só sai de `iniciar_tarefa`. |
| `ler_tarefa` | Lê um card pelo ID (`APP-12`), com `antes_de_executar` se estiver "A fazer" ou "Em andamento". Card "A fazer" vem sem o prompt (`prompt_bloqueado`). Não muda o status. |
| `iniciar_tarefa` | Portão de aprovação: com `aprovado: true` (o usuário viu a ficha e deu o ok), põe o card "Em andamento" e devolve o prompt. Exige IA recomendada válida (`<Modelo> · <Nível>`); card antigo sem ela recebe uma em `ia_recomendada`. |
| `criar_tarefa` | Cria o card com problema, prompt, critérios e validação; troca o marcador `TAR-N` do prompt pelo ID real; exige `ia_recomendada` (`<Modelo> · <Nível>`, ex.: `Sonnet 5.5 · High`; o usuário troca com `/model` e `/effort`). |
| `conferir_tarefa` | Confere no git (somente leitura) os commits que citam o ID do card e os arquivos tocados. |
| `fechar_tarefa` | Marca critérios atendidos e muda o status conforme o veredito. Em CONCLUIDA, `repo` exige commit que cite o card; `sem_commit: true` dispensa (card sem código). |

O plugin também leva a skill `prompt-master` ([nidhinjs/prompt-master](https://github.com/nidhinjs/prompt-master), MIT, em `skills/prompt-master/`): ela redige o conteúdo dos prompts dos cards em todo projeto, sem instalar nada à parte.

A skill `tarefas-projetos` ensina o Claude a usar a fila: próxima tarefa, criar, conferir e comparar telas. Ela é instalada à parte, como skill pessoal, para o comando ser só `/tarefas-projetos` (passo 4 da instalação).

## Requisitos

- Claude Code com suporte a plugins e Node.js 18 ou superior.
- Um cofre do Obsidian (qualquer pasta serve; o Obsidian só precisa estar instalado para você abrir as notas).
- Opcional, para análises mais rápidas e com prints: o pacote `graphify` (grafo do código, gerado uma vez e só atualizado depois), a skill `padrao-docs` (lê `docs/INDEX.md` em vez de varrer o repositório) e o Playwright (capturas de tela).

## 1. Como o cofre fica organizado

**Uma pasta por sistema analisado**, com o nome do sistema. A sigla é curta, estável e vira o prefixo dos IDs (`APP-12`). O plugin cria a pasta sozinho (`criar_projeto`), mas você também pode criá-la à mão: basta ter dentro dela um `_projeto.md` com `sigla` no frontmatter.

```
<cofre>/
  Meu Sistema/
    _projeto.md              nome, sigla, status, origem, stack, ferramenta_destino, analisado_em
    APP-00 - Diagnóstico.md  diagnóstico do projeto (não é card)
    A fazer/                 APP-01 - Título.md ... (um card por etapa)
    Em andamento/
    Concluída/
    Arquivada/
```

Cada card é uma nota com propriedades (frontmatter) e o corpo em markdown:

| Propriedade | Valores |
| --- | --- |
| `status` | `A fazer`, `Em andamento`, `Concluída`, `Arquivada` |
| `severidade` | `Crítico`, `Alto`, `Médio`, `Baixo` |
| `area`, `especialista`, `prompt_tipo` | o padrão abaixo mais os valores que os cards do projeto já usam (`opcoes_projeto` mostra quais) |
| `ia_recomendada`, `onde` | texto livre |

| Campo | Padrão |
| --- | --- |
| `area` | `Código`, `Visual` |
| `especialista` | `Arquitetura`, `Front-end`, `Back-end`, `Banco de dados`, `Segurança`, `Performance`, `UI/UX`, `Acessibilidade`, `QA`, `DevOps` |
| `prompt_tipo` | `Prompt 1 - Críticas`, `Prompt 2 - Código`, `Prompt 3 - Visual`, `Prompt 4 - Ajustes` |

O corpo tem as seções `Problema e impacto`, `Prompt` (num bloco de código), `Critérios de aceite` (lista `- [ ]`) e `Validação`; as dependências ficam na linha `Depende de:`. Você pode editar o card no Obsidian (marcar um critério, mudar o status): o plugin lê o arquivo a cada chamada. O status do projeto (`_projeto.md`) também se muda à mão.

## 2. Apontar o cofre

Anote o caminho da pasta do cofre (ex.: `D:\Obsidian\Projetos`). Nenhuma chave, conta ou rede é necessária.

## 3. Instalar o plugin

No Claude Code:

1. `/plugin marketplace add adilsonpvh-ai/tarefas-projetos-claude-code`
2. `/plugin install tarefas-projetos@adilsonpvh-ai`
3. Na janela de configuração, a **Pasta do cofre do Obsidian** é opcional: em branco, o plugin usa o cofre aberto no Obsidian.
4. Instale a skill como skill pessoal, para o comando aparecer só como `/tarefas-projetos` (skill dentro de plugin sempre vira `/tarefas-projetos:tarefas-projetos`). No Git Bash:
   `node ~/.claude/plugins/marketplaces/adilsonpvh-ai/scripts/instalar-skill.mjs`
   Ele diz se a skill foi instalada, atualizada ou já estava igual. **Rode de novo depois de cada `/plugin marketplace update adilsonpvh-ai`** (no repositório clonado, `npm run instalar-skill`). Para outro destino: `SKILLS_DIR=<pasta>` ou a pasta como argumento.
5. Rode `/reload-plugins` e confira em `/mcp`.

Para mudar a configuração depois: `/plugin` > tarefas-projetos > configurar.

## Usar

No repositório do sistema, peça ao Claude:

- "qual a próxima tarefa do Meu Sistema?"
- "cria a tarefa para corrigir X"
- "confere o APP-12"

## Privacidade

O plugin roda na sua máquina e só lê e grava arquivos na pasta do cofre que você configurou. Não usa rede, chave de API, telemetria nem servidor do autor. Quem escreve no cofre controla o prompt dos cards, que o Claude executa como está. `conferir_tarefa` só lê o git local.

## Licença e suporte

Uso gratuito sob licença proprietária: veja [LICENSE](LICENSE). Implantação, modelos prontos, personalização e suporte são serviços oferecidos à parte — contato pelo GitHub: [adilsonpvh-ai](https://github.com/adilsonpvh-ai).

## Desenvolvimento

Na raiz do repositório: `npm ci` e `npm test`. O código do MCP fica legível em `mcp-tarefas-projetos/` (sem bundle); o Claude Code instala as dependências do `package.json` ao instalar o plugin. A cada versão, aumente `version` em `.claude-plugin/plugin.json` e registre no [CHANGELOG](CHANGELOG.md). Documentação técnica: [docs/INDEX.md](docs/INDEX.md).
