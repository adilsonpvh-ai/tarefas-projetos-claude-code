# Changelog

## Em desenvolvimento

## 5.0.1 · 2026-12-27

- **A skill segue as regras da pasta de análise:** diagnóstico `SIGLA-00` por comentários datados, etiquetas `Área:`, `Esp:` e `Prompt:`, fila por `Onda NN` e número, sem criar estado e sem apagar nada. O prompt ganha a seção "Regras gerais".

## 5.0.0 · 2026-12-27

- **Os cards passam a ficar no Plane.** A skill lê, cria, confere e fecha cards no workspace `projetos-ia` pelo MCP do Plane (`plane-projetos-ia`), configurado no cliente. ADR 0007.
- **O plugin não leva mais o MCP do Obsidian** nem pede cofre ou chave. Saem as 16 ferramentas; o código continua no repositório.
- **A troca automática de modelo e nível para de acontecer:** use `/model` e `/effort`.
- **As travas viram texto da skill:** o ok antes de executar e o fechamento só com commit não são mais impostos por código.
- **Sem migração:** cards que só existem no cofre continuam lá.

## 4.16.0 · 2026-12-26

- **A skill se instala e se atualiza sozinha no Claude Code.** Um hook `SessionStart` do plugin copia `skill/tarefas-projetos/` para `~/.claude/skills/` quando algo muda (ADR 0006). Edições feitas direto nessa pasta são sobrescritas.
- **A skill é carregada sem ser chamada.** Descrição reescrita com os pedidos do dia a dia e, nas instruções do servidor MCP, a ordem de carregar a skill antes das ferramentas. Em 3 pedidos num cofre descartável, passou de 1 para 3 de 3.
- **Skill mais curta.** O esqueleto do prompt, o Plane e a verificação de tela foram para `references/` e só são lidos quando usados.
- **IA recomendada atualizada** para Sonnet 5.6.

## 4.15.1 · 2026-12-26

- **Partes para o Orca conferidas antes de ir para o Plane.** O bloco JSON do card, que pode ser editado à mão, agora é validado (agente, onda e partes) e os valores entram escapados no HTML. Card inválido não é enviado e o motivo aparece na resposta.

## 4.15.0 · 2026-12-26

- **Cópia opcional no Plane, para o Orca.** Com chave, URL e workspace preenchidos, projeto e cards vão para o Plane (card dividido em partes vira sub-itens com agente, onda, branch, arquivos permitidos e restrições do orquestrador), a ferramenta nova `enviar_plane` manda os cards já abertos e o status volta do Plane. Sem a chave, nada muda. ADR 0005.
- **`git.exe` da pasta do repositório não é mais executado.** No Windows, o servidor MCP e os hooks do Segundo Cérebro procuravam o `git` na pasta atual antes do `PATH`; um repositório com um `git.exe` próprio rodava esse arquivo ao abrir a sessão. Agora só vale o git do `PATH`. TPM-19.

## 4.14.0 · 2026-12-23

- **Validação da distribuição.** A suíte do CI sobe o MCP por stdio, descobre as ferramentas e consulta uma fila vazia em cofre temporário. A documentação registra a validação por cliente e os passos de atualização e reversão. TPM-18.
- **Falha no meio não estraga o cofre.** Cada nota é gravada de uma vez (temporário e troca), a mudança de status move antes de gravar e desfaz o movimento se a gravação falhar, e um arquivo preso no Windows é tentado de novo. `criar_tarefa` passa a atualizar o progresso e tira o projeto de "Concluído" quando há card pendente; se o resumo falhar, o card fica e `mudar_status_projeto` recalcula o andamento. TPM-17.
- **Gravar exige saber de qual projeto é.** Marcadores `Obsidian:` diferentes em `CLAUDE.md`, `AGENTS.md` e `GEMINI.md` recusam ler e gravar. Sessão sem projeto próprio passa a gravar só no projeto escolhido pela ferramenta nova `selecionar_projeto` (`confirmado: true`), e `iniciar_tarefa` exige sessão vinculada ao projeto do card. TPM-16.
- **Concluída só com evidência no git.** `fechar_tarefa` com CONCLUIDA agora exige `repo` e um commit alcançável do HEAD com `fecha SIGLA-N`, ou `sem_commit: true`; antes, sem `repo` fechava com aviso, e commit de outra branch ou simples menção ao ID bastava. `conferir_tarefa` passa a listar só os commits do HEAD. TPM-15.
- **Dependências valem também no início pelo ID.** `iniciar_tarefa` recusa card que a fila não liberaria, sem alterar a nota, e diz o que está pendente, o que não existe e onde há ciclo; `proxima_tarefa` usa a mesma regra e mostra o mesmo em `bloqueadas`. Retomada de card "Em andamento" não muda. TPM-14.
- **Consultas não mexem no cofre.** Listar, ler, consultar a próxima tarefa e calcular o progresso não movem mais notas nem criam pastas; só a transição de status move o card. Nota fora da pasta do status continua visível e pode ser arrastada à mão. Substitui a organização automática da 4.6.0. TPM-13.
- **Propriedades do Obsidian preservadas.** Iniciar ou fechar card e mudar o status do projeto trocam só as linhas das propriedades do MCP: `tags` em lista, campos próprios e comentários não somem mais. Propriedade do MCP em formato ambíguo é recusada, com arquivo e chave, antes de gravar. TPM-12.
- **ID de card exclusivo entre processos.** `criar_tarefa` reserva o número em `<projeto>/.reservas/` antes de gravar o card: criações simultâneas não repetem ID, e criação interrompida só deixa um número pulado. Número de card apagado à mão não é reaproveitado. ID que já está em dois arquivos é recusado, com os nomes deles, antes de qualquer alteração. TPM-11.
- O Codex local usa o MCP existente por repositório, com a mesma skill e recomendações de modelo e esforço da família GPT. O README descreve a descoberta com `find-skills` e a instalação a partir de um clone autorizado.
- Suporte ao Antigravity: `parseIA` e `orientacao` aceitam modelos Gemini (`Gemini 4 Hydrogen/Carbon/Neon`, `Gemini 2.5 Pro`, etc.), `Orchestrator (Neon)/(Carbon)` e `ia_recomendada` multi-cliente (`Sonnet 5.5 · High | GPT-6.2 Sol · High | Gemini 4 Neon · High`), filtrando a exibição automaticamente para mostrar somente a recomendação do cliente em uso (via handshake MCP `clientInfo` ou `TAREFAS_CLIENTE`, com equivalência automática em cards antigos de um único cliente); `projeto_do_repositorio` e o escopo da sessão leem `Obsidian: SIGLA` também em `GEMINI.md`, `scripts/instalar-skill.mjs` ganha `--antigravity` (`~/.agents/skills/tarefas-projetos/`, mesmo destino do Skills CLI), a skill cobre o fluxo Planner → Executor do Orchestrator e o README documenta `mcp_config.json`, `find-skills` e `npx skills ... -a antigravity`.

## 4.13.0 · 2026-12-23
- **Modelo e nível automáticos no Claude Code.** Um mod do plugin aplica a IA recomendada do card quando a pessoa responde "ok" e solta ao fechar; `/model` e `/effort` vencem.
- O esqueleto de prompt da skill perdeu os parênteses nos títulos, que o `criar_tarefa` recusava.

## 4.11.0 · 2026-12-22
- **`fechar_tarefa` mantém o projeto em dia.** A cada fechamento (qualquer veredito) o servidor atualiza o `_projeto.md` (status: "Em correção" com o primeiro card Em andamento ou Concluída, "Concluído" quando todos estão Concluída ou Arquivada; mais `progresso: "X de Y"` e `atualizado_em`) e reescreve o bloco `## Andamento` do `SIGLA-00 - Diagnóstico.md` (placar e tabela ID | Etapa | Status), sem tocar no resto da nota. Falha ao atualizar não desfaz o fechamento do card: a resposta traz um aviso.
- `proxima_tarefa` e `projeto_do_repositorio` devolvem `progresso`.
- Testes: 46. Fecha TPM-09.

## 4.10.1 · 2026-12-22
- A skill, as instruções do servidor e o README passam a mandar usar `repo` em `fechar_tarefa` CONCLUIDA e explicam `sem_commit`. Só texto. Fecha TPM-08.

## 4.10.0 · 2026-12-22
- **`fechar_tarefa` CONCLUIDA confere o git.** Novo parâmetro `repo`: com ele, recuso fechar como Concluída se nenhum commit citar o ID do card (sem gravar nada). `sem_commit: true` dispensa a checagem quando o card não gera código. Sem `repo`, fecha como antes e devolve um aviso. PARCIAL e NAO_CONCLUIDA não mudam.
- **Mover o card de pasta não sobrescreve.** Se já existe um arquivo com o mesmo nome na pasta de destino, `reescreve` recusa antes de gravar e o card fica como estava.
- **`criar_tarefa` mais estrita.** As 9 seções do esqueleto têm de ser títulos em início de linha (citar "# PAPEL" no meio do texto não vale) e `depende_de` com ID inexistente no próprio projeto é recusado; dependência de outro projeto vira `aviso_dependencia`.
- Testes: 44. Fecha TPM-06.

## 4.9.0 · 2026-12-22
- **Escopo por repositório falha fechado.** Se o projeto da sessão não puder ser determinado (repo que casa com mais de um projeto, sigla do `Obsidian:` do CLAUDE.md que não existe no cofre, erro de leitura), as ferramentas recusam com "Não consegui determinar o projeto desta sessão"; antes isso virava "sem escopo" e liberava qualquer projeto.
- **Decisão:** sessão sem projeto próprio (pasta de análise de vários sistemas, sistema novo) continua permitida, porque é o fluxo de análise a partir de uma pasta comum; em troca, `listar_tarefas`, `proxima_tarefa`, `ler_tarefa`, `opcoes_projeto`, `criar_tarefa` e `gravar_diagnostico` devolvem `aviso_escopo`. `iniciar_tarefa` e `fechar_tarefa` (resposta em texto) não levam o aviso.
- `conferir_tarefa` recusa um `repo` que não seja o da sessão, quando a sessão tem projeto.
- `projeto_do_repositorio` informa `pasta_da_sessao` e de onde ela vem (`CLAUDE_PROJECT_DIR` ou cwd do servidor).
- Testes: 2 projetos em todas as ferramentas de card, falha fechada e aviso; os testes não dependem mais do `CLAUDE.md` do repositório. Fecha TPM-05.

## 4.8.0 · 2026-12-22
- Novo `scripts/instalar-skill.mjs` (`npm run instalar-skill`): instala ou atualiza a skill `tarefas-projetos` em `~/.claude/skills`, comparando o conteúdo (CRLF e LF contam como iguais) e dizendo se instalou, atualizou ou já estava igual. Destino trocável por argumento ou `SKILLS_DIR`. O README manda rodá-lo a cada atualização do plugin. Fecha TPM-04.

## 4.7.1 · 2026-12-22
- Limpeza de textos: sem referência à skill `ia-recomendada-tarefas` nem a "work item"; as instruções do servidor citam `sugerir_projeto`; README e `quality.md` refletem o layout atual (pastas por status) e os 37 testes. Fecha TPM-03.

## 4.7.0 · 2026-12-22
- O plugin passa a levar a skill `prompt-master` (nidhinjs/prompt-master, MIT, v1.8.2, com a LICENSE) em `skills/prompt-master/`: quem instala o plugin a recebe automaticamente, em todo projeto, sem instalar nada à parte. A redação dos prompts dos cards usa essa skill (regra na skill `tarefas-projetos` e nas instruções do servidor).

## 4.6.2 · 2026-12-22
- A redação do prompt dos cards passa a usar a skill `prompt-master` (no lugar de `prompt-engineer`), em todo projeto que usa o plugin: a regra está na skill `tarefas-projetos` e nas instruções do servidor. A skill redige o conteúdo; o esqueleto de 9 seções e o marcador `TAR-N` continuam mandando, e a ferramenta de destino é a do projeto (sem perguntar).

## 4.6.1 · 2026-12-22
- `conferir_tarefa` reconhece "fecha SIGLA-NN" também no corpo da mensagem do commit (antes só no assunto). Fecha TPM-02.

## 4.6.0 · 2026-12-22
- As 4 pastas de status (`A fazer`, `Em andamento`, `Concluída`, `Arquivada`) nascem junto com o projeto (`criar_projeto`) e são recriadas se faltarem.
- Qualquer leitura de cards (`listar_tarefas`, `proxima_tarefa`, `ler_tarefa`...) deixa cada card na pasta do seu status, sozinha: card antigo solto na raiz, ou movido ou editado à mão, é arrumado. O status do frontmatter manda; nunca sobrescreve arquivo existente.

## 4.5.1 · 2026-12-22
- `nomeDePasta` não devolve mais nome reservado do Windows (CON, PRN, AUX, NUL, COM1-9, LPT1-9, com ou sem extensão): ganha o sufixo " (projeto)". Fecha TPM-01.

## 4.5.0 · 2026-12-22
- Pastas por status, automáticas em todos os projetos: o card muda de pasta quando o status muda (`Em andamento/`, `Concluída/`, `Arquivada/`); "A fazer" fica na raiz do projeto. A pasta é criada na primeira vez que um card chega nela.
- Busca por ID, listagem, fila e numeração varrem a raiz e as 3 subpastas. O status do frontmatter continua sendo a fonte da verdade: card movido à mão para outra pasta mantém o status do arquivo.
- Cofre antigo (cards soltos na raiz) continua válido; o card se move na próxima mudança de status.

## 4.4.0 · 2026-12-22
- O cofre deixa de ser obrigatório na configuração: sem `OBSIDIAN_VAULT` (ou com valor que não existe), o servidor usa o cofre aberto no Obsidian, lido do `obsidian.json` do app. Um nome sem caminho (ex.: `IAAmO`) é procurado entre os cofres do Obsidian.
- `obsidian_vault` do plugin passa a opcional.

## 4.3.0 · 2026-12-22
- Nova `sugerir_projeto`: deriva nome, sigla, origem e stack do repositório (package.json, remoto git, pasta) sem gravar; o Claude confirma nome e sigla com você em uma linha antes de `criar_projeto`.

## 4.2.0 · 2026-12-22
- Nome dos arquivos: `SIGLA-NN - Título.md` (número com dois dígitos, a partir de `SIGLA-01`). O ID continua `SIGLA-NN`; `SIGLA-1` e `SIGLA-01` apontam o mesmo card.
- `criar_projeto` cria também `SIGLA-00 - Diagnóstico.md`, a nota de diagnóstico do projeto (não é card). `gravar_diagnostico` grava nela.
- Cofre antigo com `SIGLA-N.md` continua sendo lido; cards novos usam o nome novo.

## 4.1.0 · 2026-12-22
- Novas `mudar_status_projeto` (status do sistema no `_projeto.md`) e `gravar_diagnostico` (nota `Diagnóstico.md`, com seção datada a cada reanálise): o fluxo de análise grava só pelo MCP, sem editar o cofre à mão.
- `listProjects` ignora projeto com sigla fora de 2 a 12 letras ou números maiúsculos (a sigla vira nome de arquivo).

## 4.0.0 · 2026-12-22
- **Mudança de base: o plugin passa a gravar no cofre do Obsidian, não no Plane.** `plane.js` saiu, `obsidian.js` entrou: sem API, sem rede, sem chave. As 11 ferramentas, a fila (`pickNext`), o ID `SIGLA-N` e o escopo por repositório continuam.
- Cada sistema é uma **pasta** do cofre com o nome do projeto, com `_projeto.md` (sigla, status, origem, stack, ferramenta de destino) e um `SIGLA-N.md` por card (propriedades no frontmatter; prompt em bloco de código; critérios como lista `- [ ]`).
- Configuração: `OBSIDIAN_VAULT` é opcional (sem ele vale o cofre aberto no Obsidian) (pasta do cofre). Saem `PLANE_API_KEY`, `PLANE_BASE_URL`, `PLANE_WORKSPACE` e o keychain. Reconfigure o plugin em `/plugin` > tarefas-projetos.
- O marcador do repositório passa a ser `Obsidian: SIGLA` no CLAUDE.md (antes `Plane: SIGLA`).
- Cards do Plane **não foram migrados**: o cofre começa vazio.
- Área, Especialista e Tipo de prompt: o padrão mais os valores que os cards do projeto já usam; valor novo é aceito (sem labels, sem recusa).
- Some o corte do prompt na linha em branco (era do editor do Plane): o prompt volta inteiro.

## 3.4.0 · 2026-12-22
- **Fiel ao projeto do repositório:** a sessão herda o projeto do repositório aberto (raiz do git, `Plane: SIGLA`, Origem). Com ele resolvido, `listar_tarefas`, `proxima_tarefa`, `opcoes_projeto`, `criar_tarefa`, `ler_tarefa`, `iniciar_tarefa`, `conferir_tarefa` e `fechar_tarefa` recusam projeto ou `SIGLA-N` de outro sistema, antes de buscar qualquer card. Pasta sem projeto não é bloqueada (sistema novo segue por `criar_projeto`).

## 3.3.0 · 2026-12-22
- **Card que aparecia vazio:** o prompt não é mais gravado com linha em branco (o editor do Plane cortava o bloco nela) e a leitura reconstrói o prompt e os critérios de cards já salvos no editor. A lista de critérios usa a forma nativa de marcar do Plane.
- `criar_projeto` cria os states A fazer, Em andamento, Concluída, Arquivada e Cancelada que faltarem (`states_criados`); `stateFor` tenta criá-los antes de falhar; o status Arquivada usa o state Arquivada.
- `fechar_tarefa` recusa CONCLUIDA em card sem critérios legíveis e recusa card já Concluída sem `reabrir`. `criar_tarefa` recusa nome repetido; o parâmetro `prints` saiu.
- `conferir_tarefa` casa o ID do card sem confundir com outro sistema; dependências de outro projeto aparecem em `dependencias_ignoradas`.
- Casamento de projeto pelo repositório mais exato, recarga do cache de projetos, resposta não JSON do Plane vira erro claro.
- Versão única (`package.json`) mostrada nas instruções do servidor; link do card sem barra dupla.
- Ferramentas movidas para `tools.js` (ADR 0002); skill ajustada (TAR-N, conferir sem commit, fluxo de PARCIAL).

## 3.2.0 · 2026-12-21
- Novo `criar_projeto`: sistema novo ganha o seu próprio projeto no Plane (nome, sigla, descrição com Status, Origem, Stack e Ferramenta de destino). A skill propõe, espera o ok do usuário e cria; recusa nome ou sigla repetidos.
- A skill grava o card no projeto do repositório ou no que o usuário nomear no pedido; sistema sem projeto vira projeto novo, nunca cai em outro.
- As opções de Área, Especialista e Prompt passam a ser o padrão **mais** as labels do projeto (antes, as labels do projeto restringiam o padrão).

## 3.1.0 · 2026-12-21
- **Revisão pelo Codex removida.** Saíram o campo `revisao_codex`, a opção do plugin, a variável `TAREFAS_REVISAO_CODEX` e a seção "Revisão Codex" do card.
- Novo `opcoes_projeto`: devolve a descrição do projeto no Plane e os valores de Área, Especialista e Tipo de prompt que ele aceita (as labels dele). `criar_tarefa` deixa de usar listas fixas e recusa valor que o projeto não tem; projeto sem labels usa o padrão antigo.
- Novo `projeto_do_repositorio`: cada repositório abre card só no seu projeto do Plane (sigla `Plane: SIGLA` no CLAUDE.md, linha Origem do projeto ou nome igual ao da pasta). Sem projeto achado, recusa em vez de cair em outro.
- A skill chama `opcoes_projeto` antes de criar cards e monta CONTEXTO e ferramenta de destino a partir da descrição do projeto.

## 3.0.0 · 2026-12-21
- **Mudança de base: o plugin passa a gravar no Plane, não no Notion.** A camada de API foi reescrita (`notion.js` saiu, `plane.js` entrou); as 8 ferramentas, a fila (`pickNext`) e as travas de status continuam iguais.
- Cada sistema é um **project** do Plane e cada etapa um **work item**. O identificador deixa de ser global (`TAR-N`) e passa a ser o do Plane, por projeto: `SIGLA-N` (ex.: `APP-12`).
- Status lido pelo **grupo** do state (`unstarted`/`backlog`, `started`, `completed`, `cancelled`), não pelo nome: renomear os states do project não quebra a fila.
- Severidade vira **priority** (Crítico → Urgent, Alto → High, Médio → Medium, Baixo → Low). Área, Especialista e Prompt viram **labels** (`Área:`, `Esp:`, `Prompt:`), que precisam existir no project — o `criar_tarefa` recusa e diz quais faltam.
- Configuração nova: `PLANE_API_KEY`, `PLANE_BASE_URL` e `PLANE_WORKSPACE` no lugar de `NOTION_TOKEN` e `NOTION_TASKS_DB`. Reconfigure o plugin em `/plugin` > tarefas-projetos > configurar.
- `prints` (anexar capturas ao card) não é suportado: o `criar_tarefa` recusa em vez de criar o card sem a evidência.
- `fechar_tarefa` grava critérios e status numa escrita só, em vez de uma chamada por bloco.
- O caminho `/work-items/` cai para `/issues/` em instâncias mais antigas do Plane.

## 2.4.1 · 2026-12-16
- A skill `tarefas-projetos` passa a usar a `prompt-master` (quando instalada) para redigir o prompt de cada etapa antes do `criar_tarefa`. O esqueleto de 9 seções continua obrigatório; sem a skill, nada muda.

## 2.4.0 · 2026-12-14
- Antes de executar qualquer card, o Claude mostra a IA recomendada (`/model` e `/effort`) e as skills e MCP do card, e espera o ok. Antes ele iniciava direto.
- `proxima_tarefa` não marca mais "Em andamento" por padrão (`iniciar` passou a ser `false`). O card só começa com `iniciar_tarefa` depois do ok.
- `proxima_tarefa` e `ler_tarefa` devolvem `antes_de_executar` (`linha` + `skills_e_mcp`).
- O servidor MCP envia `instructions` com essa regra: vale em toda sessão com o plugin instalado, mesmo sem a skill carregada.

## 2.3.0 · 2026-12-12
- `proxima_tarefa` retoma primeiro um card "Em andamento" (interrompido ou PARCIAL), com `retomada: true`; antes ele saía da fila e nunca voltava.
- Chamadas ao Notion com tempo limite de 30 s e até 3 tentativas: 429 em qualquer chamada; 5xx e falha de rede só em leitura, para não duplicar gravação.
- `criar_tarefa`: se a gravação do corpo falhar, o card incompleto vai para a lixeira do Notion em vez de ficar vazio na fila. Base sem a propriedade `ID` agora dá erro em vez de gravar "TAR-null".
- `fechar_tarefa` valida tudo antes de gravar: PARCIAL exige `criterios_atendidos` e recusa número de critério inexistente. Grava critérios e status antes da nota "O que falta", para repetir a chamada não duplicar a nota.

## 2.2.0 · 2026-12-12
- `proxima_tarefa` já marca a tarefa como "Em andamento" (`iniciar: false` só para ver a fila); `ler_tarefa` ganhou `iniciar`.
- A skill confere e fecha o card ao terminar, sem pedir confirmação.
- A skill sai do plugin e é instalada como skill pessoal: o comando passa a ser só `/tarefas-projetos` (ver README, passo 4 da instalação).
- `listar_tarefas` informa se a revisão pelo Codex está ligada (`revisao_codex`).

## 2.1.3 · 2026-12-12
- Prints aceitam só caminho local absoluto (caminho de rede é recusado).

## 2.1.2 · 2026-12-12
- Preenche "IA recomendada" nos cards e valida os prints antes de enviar.

## 2.1.0 · 2026-12-12
- Anexa prints ao card em "Evidência visual"; a análise usa graphify e `docs/INDEX.md`.

## 2.0.1 · 2026-12-12
- Sem bundle: o Claude Code instala as dependências do `package.json` ao instalar o plugin.

## 2.0.0 · 2026-12-12
- Plugin preparado para distribuição pelo marketplace, com o token do Notion no keychain.

## 1.0.0 · 2026-12-12
- MCP e skill da fila de tarefas do Notion.
