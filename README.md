# tarefas-projetos — fila de tarefas do Obsidian no Claude Code, no Codex e no Antigravity

Servidor MCP e skill para o Claude Code, o Codex e o Antigravity. A fila usa um cofre do [Obsidian](https://obsidian.md) para buscar a próxima tarefa liberada, aprovar a execução, conferir o resultado no git e fechar o card. Também cria cards com prompt completo, critérios de aceite e validação, usando as opções de cada projeto.

Cada sistema analisado é uma **pasta** do cofre, com o nome do projeto; cada etapa é uma **nota** `SIGLA-NN - Título.md` dentro dela (ex.: `Meu Sistema/APP-12 - Corrigir login.md`); `SIGLA-00 - Diagnóstico.md` é o diagnóstico do projeto. O card muda de subpasta com o status (`A fazer/`, `Em andamento/`, `Concluída/`, `Arquivada/`, criadas com o projeto; o card muda de pasta quando o MCP muda o status); a raiz fica só com `_projeto.md` e o `SIGLA-00`. O identificador do card é a sigla do projeto mais o número (`SIGLA-NN`, dois dígitos), por projeto — não existe numeração global.

## O que faz

| Ferramenta | Para quê |
| --- | --- |
| `listar_projetos` | Lista os projetos do cofre, com nome e sigla. |
| `listar_tarefas` | Mostra os cards de um projeto, com o ID, status e dependências. |
| `projeto_do_repositorio` | Descobre o projeto do cofre do repositório aberto (sigla `Obsidian: SIGLA` no `CLAUDE.md`, `AGENTS.md` ou `GEMINI.md`, linha Origem do projeto ou nome igual ao da pasta), para o card abrir só no projeto dele. Recusa se não achar ou se houver mais de um. |
| `sugerir_projeto` | Deriva nome, sigla, origem e stack do repositório, sem gravar; o Claude mostra em uma linha e só cria o projeto após o seu ok. |
| `criar_projeto` | Cria a pasta do projeto de um sistema novo, com a nota `_projeto.md` (nome, sigla, Origem, Stack, Ferramenta de destino), depois do ok do usuário. Recusa nome ou sigla que já existem. |
| `selecionar_projeto` | Só para sessão sem projeto próprio (pasta de análise): com `confirmado: true`, escolhe o único projeto em que ela pode gravar. |
| `mudar_status_projeto` | Muda o status do sistema no `_projeto.md` (Em análise, Prompts entregues, Em correção, Concluído). |
| `gravar_diagnostico` | Grava o diagnóstico (resumo, cobertura, tabela) na nota `SIGLA-00 - Diagnóstico.md` do projeto; reanálise acrescenta uma seção datada. |
| `opcoes_projeto` | Mostra o que o projeto aceita num card novo (Área, Especialista e Tipo de prompt, os do padrão mais os que os cards dele já usam) e a descrição do projeto (Origem, Stack, Ferramenta de destino). |
| `proxima_tarefa` | Retoma primeiro um card "Em andamento" (interrompido ou PARCIAL); senão, devolve a próxima tarefa "A fazer" com todas as dependências concluídas. Não muda o status. De card "A fazer" traz só `antes_de_executar.apresentar` (ficha com modelo, nível, problema, escopo e critérios); o prompt só sai de `iniciar_tarefa`, que também recusa, pelo ID, card com dependência pendente, inexistente ou em ciclo. |
| `ler_tarefa` | Lê um card pelo ID (`APP-12`), com `antes_de_executar` se estiver "A fazer" ou "Em andamento". Card "A fazer" vem sem o prompt (`prompt_bloqueado`). Não muda o status. |
| `iniciar_tarefa` | Portão de aprovação: com `aprovado: true` (o usuário viu a ficha e deu o ok), põe o card "Em andamento" e devolve o prompt. Só funciona em sessão vinculada ao projeto do card. Exige IA recomendada válida (`<Modelo> · <Nível>`); card antigo sem ela recebe uma em `ia_recomendada`. |
| `criar_tarefa` | Cria o card com problema, prompt, critérios e validação; troca o marcador `TAR-N` do prompt pelo ID real; exige `ia_recomendada` (`<Modelo> · <Nível>` para um cliente ou os três separados por ` \| `, ex.: `Sonnet 5.6 · High \| GPT-6.2 Sol · High \| Gemini 4 Neon · High`; na ficha, o servidor exibe somente a do cliente em uso). |
| `conferir_tarefa` | Confere no git (somente leitura) os commits da branch atual (HEAD) que citam o ID do card e os arquivos tocados. |
| `fechar_tarefa` | Marca critérios atendidos e muda o status conforme o veredito. CONCLUIDA exige `repo` e um commit alcançável do HEAD com `fecha SIGLA-N`; `sem_commit: true` dispensa (card sem código). |

O plugin também leva a skill `prompt-master` ([nidhinjs/prompt-master](https://github.com/nidhinjs/prompt-master), MIT, em `skills/prompt-master/`): ela redige o conteúdo dos prompts dos cards em todo projeto, sem instalar nada à parte.

A skill `tarefas-projetos` ensina o Claude a usar a fila: próxima tarefa, criar, conferir e comparar telas. No Claude Code o plugin a instala e atualiza sozinho como skill pessoal, para o comando ser só `/tarefas-projetos`; o Claude a carrega quando o pedido é sobre tarefa ou card, sem precisar chamá-la.

## Requisitos

- Claude Code com suporte a plugins, Codex local (CLI, IDE ou app desktop) ou Antigravity (CLI, IDE ou app desktop). Node.js 18 ou superior.
- Para a troca automática de modelo e nível: Claude Code 2.1.287 ou superior.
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

O status que vale é o da propriedade `status`. Se você mudar o status à mão no Obsidian, a nota continua visível com o status novo, mas fica na pasta antiga: arraste-a para a pasta do status (ou deixe que o próximo `iniciar_tarefa` ou `fechar_tarefa` a mova). Consultas não movem arquivos.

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

## 3. Instalar no Claude Code

No Claude Code:

1. `/plugin marketplace add adilsonpvh-ai/tarefas-projetos-claude-code`
2. `/plugin install tarefas-projetos@adilsonpvh-ai`
3. Na janela de configuração, a **Pasta do cofre do Obsidian** é opcional: em branco, o plugin usa o cofre aberto no Obsidian.
4. A skill se instala sozinha: na primeira sessão aberta depois de instalar ou atualizar o plugin, um hook a copia para `~/.claude/skills/tarefas-projetos/`. Se `/tarefas-projetos` não aparecer, abra outra sessão. Para forçar à mão (Git Bash):
   `node ~/.claude/plugins/marketplaces/adilsonpvh-ai/scripts/instalar-skill.mjs`
   Ele diz se a skill foi instalada, atualizada ou já estava igual. Edições feitas direto na pasta instalada são sobrescritas: mude em `skill/tarefas-projetos/`. Para outro destino: `SKILLS_DIR=<pasta>`.
5. Rode `/reload-plugins` e confira em `/mcp`.

Para mudar a configuração depois: `/plugin` > tarefas-projetos > configurar.

## 4. Instalar no Codex

1. Clone o repositório com `git clone https://github.com/adilsonpvh-ai/tarefas-projetos-claude-code.git`. Na raiz do clone, rode `npm ci` e `npm run instalar-skill -- --codex`. O instalador usa `~/.agents/skills/tarefas-projetos/`. Depois de atualizar o clone, rode os dois comandos novamente.
2. No repositório **onde você vai trabalhar**, adicione o bloco abaixo ao arquivo local `.codex/config.toml` de um projeto confiável. Use caminhos absolutos do seu ambiente e mantenha a configuração com caminhos locais fora dos commits.

   ```toml
   [mcp_servers.tarefas-projetos]
   command = "node"
   args = ["D:/Ferramentas/tarefas-projetos-claude-code/mcp-tarefas-projetos/server.js"]
   cwd = "D:/Projetos/Meu Sistema"

   [mcp_servers.tarefas-projetos.env]
   OBSIDIAN_VAULT = "D:/Obsidian/Projetos"
   ```

   `cwd` é a raiz do sistema que contém o projeto do cofre. Repita o bloco com o `cwd` correspondente em cada repositório que usar a fila. O caminho em `args` aponta sempre para o clone que tem o MCP. Veja a [documentação de MCP do Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).
3. Abra uma nova sessão no repositório do sistema. Confira `tarefas-projetos` em `/mcp` e peça `$tarefas-projetos qual é a próxima tarefa?`. Para redação de prompts, a skill também aproveita `prompt-master` quando disponível. Quem tiver o clone pode instalar essa dependência opcional com `npx skills add ./skills/prompt-master --skill prompt-master -a codex -g`.

### Descobrir com find-skills

Use `/find-skills` no Claude Code ou no Antigravity, ou `$find-skills` no Codex. Peça para procurar uma skill para gerenciar cards do Obsidian por repositório. Para instalar a ferramenta de busca via Skills CLI:

- **Antigravity:** `npx skills add vercel-labs/skills --skill find-skills -a antigravity -g`
- **Codex:** `npx skills add vercel-labs/skills --skill find-skills -a codex -g`
- **Claude Code:** `npx skills add vercel-labs/skills --skill find-skills -a claude-code -g`

Veja [find-skills no skills.sh](https://www.skills.sh/vercel-labs/skills/find-skills).

Se a busca por `tarefas-projetos` não retornar o pacote, instale a partir do clone. Na raiz dele, o Skills CLI também instala a skill diretamente:

- **Antigravity:** `npx skills add ./skill/tarefas-projetos --skill tarefas-projetos -a antigravity -g`
- **Codex:** `npx skills add ./skill/tarefas-projetos --skill tarefas-projetos -a codex -g`
- **Claude Code:** `npx skills add ./skill/tarefas-projetos --skill tarefas-projetos -a claude-code -g`

Faça a configuração do MCP do cliente em seguida (passo 4 no Codex ou passo 5 no Antigravity). O Skills CLI atual requer Node.js 22.20 ou superior. Veja a [documentação do Skills CLI](https://github.com/vercel-labs/skills).

## 5. Instalar no Antigravity

1. Clone este repositório privado com uma conta autorizada. Na raiz do clone, instale as dependências (`npm ci`; no Windows com inspeção HTTPS, `$env:NODE_OPTIONS='--use-system-ca'; npm ci`) e instale a skill:
   - Pelo instalador do repositório: `npm run instalar-skill -- --antigravity` (grava em `~/.agents/skills/tarefas-projetos/`, mesmo destino do Skills CLI e do Codex).
   - Ou pelo Skills CLI: `npx skills add ./skill/tarefas-projetos --skill tarefas-projetos -a antigravity -g`.
   Depois de atualizar o clone, rode `npm ci` e atualize a skill novamente.
2. Configure o servidor MCP em `~/.gemini/config/mcp_config.json` (global) ou num plugin do workspace em `.agents/plugins/tarefas-projetos/mcp_config.json` (com um `plugin.json` mínimo `{"name": "tarefas-projetos"}` na mesma pasta). Use caminhos absolutos do seu ambiente:

   ```json
   {
     "mcpServers": {
       "tarefas-projetos": {
         "command": "node",
         "args": ["D:/Ferramentas/tarefas-projetos-claude-code/mcp-tarefas-projetos/server.js"],
         "env": {
           "OBSIDIAN_VAULT": "D:/Obsidian/Projetos",
           "TAREFAS_CLIENTE": "antigravity"
         }
       }
     }
   }
   ```

   `OBSIDIAN_VAULT` pode ficar em branco se o cofre estiver aberto no Obsidian. `TAREFAS_CLIENTE` é opcional (o servidor tenta identificar o cliente pelo handshake MCP `initialize`, mas defini-lo como `"antigravity"` garante que a ficha exiba sempre apenas a recomendação Gemini). Em configuração global, o escopo da sessão depende da pasta de trabalho (`cwd`) em que o Antigravity inicia o servidor MCP; confirme `pasta_da_sessao` ao rodar `projeto_do_repositorio`. Sem vínculo com o repositório, `iniciar_tarefa` é recusado e as gravações exigem `selecionar_projeto`; para vincular, configure o servidor por workspace com `cwd` na raiz do repositório.
3. Opcional: para redação de prompts dos cards com `prompt-master`, instale a cópia empacotada no repositório com `npx skills add ./skills/prompt-master --skill prompt-master -a antigravity -g`.
4. Abra uma nova sessão no repositório do sistema e peça: "qual é a próxima tarefa?". Para vincular explicitamente o repositório ao projeto do cofre, adicione uma linha `Obsidian: SIGLA` ao `GEMINI.md` ou `AGENTS.md` da raiz do projeto. Quem usa o modo nativo `Orchestrator (Neon)` ou `Orchestrator (Carbon)` (Planner + Executor) pode manter a sessão nele em cards leves e médios sem precisar trocar o modelo em `/model`.

## Plane e Orca (opcional)

Para orquestrar os cards no Orca a partir de um Plane, preencha no `/plugin` a chave da API, a URL (https) e o slug do workspace. No Codex e no Antigravity, use as variáveis `PLANE_API_KEY`, `PLANE_BASE_URL` e `PLANE_WORKSPACE` na configuração do MCP. Sem os três, nada muda.

- Card novo vai para o Plane; dividido em partes, vira um sub-item por agente, com a onda no título.
- Peça "envie os cards abertos para o Plane": `enviar_plane` mostra a prévia e envia depois do seu ok.
- O status volta do Plane, e ele ganha. "Done" lá fecha o card no cofre sem `fecha SIGLA-N`.
- Fica em Todo só a primeira onda sem dependência pendente. Mova as próximas depois do merge.

## Usar

No repositório do sistema, peça ao Claude Code, ao Codex ou ao Antigravity:

- "qual a próxima tarefa do Meu Sistema?"
- "cria a tarefa para corrigir X"
- "confere o APP-12"

## Modelo e nível automáticos (Claude Code)

Cada card traz uma IA recomendada (ex.: `Sonnet 5.6 · High`). Quando o Claude mostra a ficha e você responde "ok", a sessão passa para esse modelo e esse nível e volta ao seu quando o card é fechado. Vale a família do modelo (Haiku, Sonnet, Opus, Fable), não o número da versão. Não há nada a configurar.

- `/model` ou `/effort` durante o card vence: a troca automática para até o card fechar.
- Se você responder outra coisa que não "ok", só essa resposta roda no modelo do card.
- Trocar de modelo no meio da sessão regrava o cache do prompt, o que tem custo.
- Outro roteador de modelos (ex.: AutoMode) pode passar por cima; o plugin avisa quando o modelo não confere.
- No Codex a troca continua manual; no Antigravity a troca por card também é manual em `/model`, ou você pode usar o modo nativo `Orchestrator (Neon)` / `Orchestrator (Carbon)` (Planner + Executor).

## Segundo Cérebro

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

O plugin roda na sua máquina e só lê e grava arquivos na pasta do cofre que você configurou. Não usa rede, chave de API, telemetria nem servidor do autor. Quem escreve no cofre controla o prompt dos cards, que o Claude executa como está. `conferir_tarefa` só lê o git local. No Claude Code, o mod do plugin lê o resultado das ferramentas dele e a origem de cada mensagem (não o texto) para trocar modelo e nível.

## Licença e suporte

Uso gratuito sob licença proprietária: veja [LICENSE](LICENSE). Implantação, modelos prontos, personalização e suporte são serviços oferecidos à parte — contato pelo GitHub: [adilsonpvh-ai](https://github.com/adilsonpvh-ai).

## Desenvolvimento

Na raiz do repositório: `npm ci` e `npm test`. O código do MCP fica legível em `mcp-tarefas-projetos/` (sem bundle); o Claude Code instala as dependências do `package.json` ao instalar o plugin. A cada versão, aumente `version` em `.claude-plugin/plugin.json` e registre no [CHANGELOG](CHANGELOG.md). Documentação técnica: [docs/INDEX.md](docs/INDEX.md).
