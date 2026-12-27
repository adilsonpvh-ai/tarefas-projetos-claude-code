# tarefas-projetos — fila de cards do Plane no Claude Code, no Codex e no Antigravity

Skill para trabalhar com cards `SIGLA-N` no [Plane](https://plane.so): pegar a próxima tarefa, pedir o ok antes de executar, criar cards com prompt pronto, conferir no código e no git e fechar. A skill fala com o Plane pelo MCP do Plane; o plugin não traz servidor próprio.

Desde a 5.0.0 os cards ficam no Plane ([ADR 0007](docs/architecture/adr/0007-cards-no-plane-pela-skill.md)). O MCP do cofre do Obsidian continua no repositório, fora do plugin ([MCP legado](#mcp-legado-do-obsidian-fora-do-plugin)).

## O que faz

| Você pede | A skill |
| --- | --- |
| "qual é a próxima tarefa?" | Lê a fila do projeto do repositório, mostra a ficha (o que fazer, escopo, risco, IA recomendada) e espera o ok. |
| "faz o FA-16" | Depois do ok, move para In Progress, executa, confere, fecha e mostra o próximo sem iniciar. |
| "cria os cards dessa análise" | Mostra a tabela e os prompts, e grava só as etapas confirmadas. |
| "o FA-2 tá concluído?" | Confere cada critério com evidência e pergunta antes de gravar. |
| "a tela tá diferente do desenho" | Compara a tela com o desenho aprovado e propõe os cards. |

O ok antes de gravar e o fechamento só com evidência são instruções da skill: nenhum código os impõe.

O plugin também leva a skill `prompt-master` ([nidhinjs/prompt-master](https://github.com/nidhinjs/prompt-master), MIT, em `skills/prompt-master/`): ela redige o conteúdo dos prompts dos cards.

## Requisitos

- Claude Code com suporte a plugins, Codex local (CLI, IDE ou app desktop) ou Antigravity. Node.js 18 ou superior.
- Uma instância do Plane e o [MCP do Plane](https://github.com/makeplane/plane-mcp-server) configurado no cliente com o nome `plane-projetos-ia`.
- A skill está presa ao workspace `projetos-ia` de `https://plane.iaamo.org/`. Para outro, mude `skill/tarefas-projetos/SKILL.md`.
- Opcional: `graphify` (grafo do código), `padrao-docs` e Playwright (capturas de tela).

## 1. Instalar no Claude Code

1. Configure o MCP do Plane com o nome `plane-projetos-ia` e confira em `/mcp`.
2. `/plugin marketplace add adilsonpvh-ai/tarefas-projetos-claude-code`
3. `/plugin install tarefas-projetos@adilsonpvh-ai`
4. A skill se instala sozinha: na primeira sessão aberta depois de instalar ou atualizar o plugin, um hook a copia para `~/.claude/skills/tarefas-projetos/`. Se `/tarefas-projetos` não aparecer, abra outra sessão. Para forçar à mão (Git Bash):
   `node ~/.claude/plugins/marketplaces/adilsonpvh-ai/scripts/instalar-skill.mjs`
   Ele diz se a skill foi instalada, atualizada ou já estava igual. Edições feitas direto na pasta instalada são sobrescritas: mude em `skill/tarefas-projetos/`. Para outro destino: `SKILLS_DIR=<pasta>`.
5. Rode `/reload-plugins`.

## 2. Instalar no Codex

1. Clone o repositório e, na raiz, rode `npm run instalar-skill -- --codex` (grava em `~/.agents/skills/tarefas-projetos/`). Depois de atualizar o clone, rode de novo.
2. Configure o MCP do Plane no Codex com o nome `plane-projetos-ia`.
3. Abra uma sessão no repositório do sistema e peça `$tarefas-projetos qual é a próxima tarefa?`.

## 3. Instalar no Antigravity

1. Clone o repositório e, na raiz, rode `npm run instalar-skill -- --antigravity` (mesmo destino do Codex).
2. Configure o MCP do Plane em `~/.gemini/config/mcp_config.json` com o nome `plane-projetos-ia`.
3. Abra uma sessão no repositório do sistema e peça "qual é a próxima tarefa?".

## Usar

No repositório do sistema:

- "qual a próxima tarefa?"
- "cria a tarefa para corrigir X"
- "confere o FA-16"

Cada card traz uma linha `IA recomendada:`. Se ela diferir da sessão, a ficha escreve `/model` e `/effort` para você rodar.

Para executar a fila com vários agentes no Orca, use o comando `/puxar-plane` (não vem no plugin).

## Segundo Cérebro

Lê siglas e cards concluídos do cofre do Obsidian: o que for feito no Plane não entra nele.

Por padrão, o Segundo Cérebro usa o mesmo cofre das tarefas; a memória pode ficar em outro. Ele consulta o índice do repositório e os aprendizados de outros projetos quando recebe uma solicitação, e registra o resumo da entrega ao concluir. A busca também inclui os títulos dos cards concluídos do plugin. De outro projeto, só entra o que tem pelo menos duas palavras em comum com a solicitação (preferências globais entram sempre).

Para configurar o cofre e os hooks pessoais do Codex e do Claude Code, informe o caminho do seu cofre:

```powershell
node scripts/segundo-cerebro.mjs instalar 'D:\cofre_projetos'
```

Para guardar a memória em outro cofre, informe também o perfil e o segundo cofre (que já deve ter sido aberto no Obsidian):

```powershell
node scripts/segundo-cerebro.mjs instalar 'D:\cofre_projetos' $HOME 'D:\Obsidian\Projetos_IA'
```

O caminho fica no seu perfil, em `~/.codex/segundo-cerebro/cofres.json`, e o comando dos hooks não muda. O instalador não move memórias já gravadas: mova a pasta `Segundo Cérebro` para o novo cofre antes. Com dois cofres, informe a pasta do cofre das tarefas na configuração do plugin; em branco, o MCP usa o cofre aberto.

1. Abra uma nova sessão nos dois clientes. No Codex, use `/hooks` para revisar e confiar nos handlers `UserPromptSubmit` e `Stop` do Segundo Cérebro. O Codex exige essa aprovação inicial.
2. No Obsidian, abra `Segundo Cérebro/Início.md`. No grafo, os grupos têm cores para projetos, entregas, decisões, padrões, preferências e stack.

O primeiro uso em uma pasta de projeto cria o índice correspondente. Projetos já cadastrados no cofre aparecem desde a instalação. Para antecipar o índice de outro repositório, rode `node scripts/segundo-cerebro.mjs indexar <cofre> <projeto>`. O registro é o primeiro parágrafo da própria resposta, sem e-mail, CNPJ, CPF nem telefone; respostas com menos de 300 caracteres não são registradas, e nada é pedido ao modelo. Ele não lê transcrições anteriores. A busca usa títulos, tópicos e resumos no cofre, e referências de `docs/INDEX.md` ou do README dos repositórios indexados.

O instalador mantém as outras configurações e guarda os arquivos anteriores com o sufixo `.antes-segundo-cerebro.bak`. Para desativar a automação, remova os handlers com o caminho `segundo-cerebro/scripts/segundo-cerebro.mjs` de `~/.codex/hooks.json` e `~/.claude/settings.json`.

## Privacidade

O plugin não tem servidor, telemetria nem configuração. Pelo MCP do Plane que você configurou, a skill lê os cards e grava o texto deles na sua instância, depois do seu ok. Os hooks do Segundo Cérebro, se instalados, são locais.

## Licença e suporte

Uso gratuito sob licença proprietária: veja [LICENSE](LICENSE). Implantação, modelos prontos, personalização e suporte são serviços oferecidos à parte — contato pelo GitHub: [adilsonpvh-ai](https://github.com/adilsonpvh-ai).

## MCP legado do Obsidian (fora do plugin)

`mcp-tarefas-projetos/` é o servidor anterior à 5.0.0, que usa um cofre do Obsidian como fila. Para usá-lo, rode `npm ci` no clone e registre o servidor à mão no cliente: comando `node`, argumento `<clone>/mcp-tarefas-projetos/server.js`, `cwd` na raiz do sistema e a variável `OBSIDIAN_VAULT` com a pasta do cofre. Formato dos arquivos e ferramentas em [trd.md](docs/architecture/trd.md); regras em [rules.md](docs/product/rules.md).

## Desenvolvimento

Na raiz do repositório: `npm ci` e `npm test`. O código do MCP fica legível em `mcp-tarefas-projetos/` (sem bundle); o Claude Code instala as dependências do `package.json` ao instalar o plugin. A cada versão, aumente `version` em `.claude-plugin/plugin.json` e registre no [CHANGELOG](CHANGELOG.md). Documentação técnica: [docs/INDEX.md](docs/INDEX.md).
