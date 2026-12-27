# Publicar e reverter versão do plugin
> EXECUÇÃO HUMANA · Ambiente: GitHub (marketplace `adilsonpvh-ai`) e máquina do usuário · Risco: altera
> Publicação registrada em 2026-12-12 na v2.2.0. A reversão da skill foi testada em destino descartável. A reversão do plugin publicado segue pendente. Veja a [matriz de clientes](../quality.md#matriz-de-clientes).
Quando usar: versão nova pronta no `main` local, ou versão publicada com defeito.

## Pré-requisitos
- Push no repositório `adilsonpvh-ai/tarefas-projetos-claude-code` (credencial do git da máquina).
- Critério de pronto de `operations/quality.md` cumprido.

## Destino: marketplace GitHub (plugin do Claude Code)

### Pré-checagens (Git Bash, na raiz do repo)
1. Para uma versão nova, atualize `version` em `.claude-plugin/plugin.json` e `package.json` e rode `npm install --package-lock-only`. Confira a consistência com o comando abaixo. O servidor lê a versão de `package.json` por `versao.js`.
2. Rode `npm ci` e `npm test`. Confirme o código de saída zero e registre os totais reais de testes aprovados e falhas na validação da versão. A suíte inclui o teste de descoberta e chamada por stdio.
3. Registre a versão em `CHANGELOG.md` e rode as checagens manuais do Claude Code da [matriz de clientes](../quality.md#matriz-de-clientes).

```bash
node --input-type=module -e '
import { readFileSync } from "node:fs";
import { VERSAO } from "./mcp-tarefas-projetos/versao.js";
const ler = (arquivo) => JSON.parse(readFileSync(arquivo, "utf8"));
const lock = ler("package-lock.json");
const versoes = [ler(".claude-plugin/plugin.json").version, VERSAO, lock.version, lock.packages[""]?.version];
if (!VERSAO || versoes.some((versao) => versao !== VERSAO)) throw new Error("Versões divergentes: " + versoes.join(", "));
console.log(VERSAO);
'
```

### Publicar
1. `git commit` com a mensagem terminando em `(vX.Y.Z)`.
2. Rode `git push origin main`. A última tag no histórico local é `v2.2.0`. A retomada de tags de release está pendente de decisão.
3. No Claude Code, rode `/plugin marketplace update adilsonpvh-ai`, abra `/plugin` > tarefas-projetos > atualizar e rode `/reload-plugins`.
4. Atualize a cópia local da skill seguindo os comandos abaixo.

### Verificar
- `/mcp` mostra `tarefas-projetos` conectado.
- Pedir "lista os projetos": `listar_projetos` responde sem erro.
- O menu `/` mostra `/tarefas-projetos` e não mostra `/tarefas-projetos:tarefas-projetos`.

## Atualizar os clones e a skill

Na raiz de cada clone usado pelo cliente, rode `git pull --ff-only` e `npm ci`, instale a skill com o comando da tabela e recarregue o cliente. Para instalação limpa e registro do MCP, siga o [README](../../../README.md).

| Cliente | Comando na raiz do clone |
|---|---|
| Claude Code | `npm run instalar-skill` |
| Codex | `npm run instalar-skill -- --codex` |
| Antigravity | `npm run instalar-skill -- --antigravity` |

## Rollback
O marketplace instala o que está no `main`: não há como apontar para uma versão antiga.
1. `git revert <commit da versão>` (sem reescrever histórico, sem `push --force`).
2. Aumente `version` de novo (ex.: 2.2.1): o número publicado não é reutilizado, para o Claude Code oferecer a atualização.
3. Siga "Publicar" a partir do passo 1.

Para ensaiar a reversão do Codex ou do Antigravity, use um clone e um cofre descartáveis. Rode `git switch --detach <commit-validado>` e `npm ci`, instale a skill daquele commit com o comando do cliente apontando `SKILLS_DIR` para um destino temporário e configure o cliente de teste para o clone restaurado. Repita os casos da [matriz](../quality.md#matriz-de-clientes). Para voltar à revisão mais recente no clone descartável, use `git switch -`, reinstale as dependências e rode o instalador correspondente.

### O que NÃO é revertido
- Arquivos criados ou alterados no cofre pela versão com defeito (cards novos, status, critérios marcados, notas "O que falta"): confira no Obsidian ou no git do cofre, se houver.
- A skill pessoal já copiada: no Claude Code o hook a recopia na próxima sessão com o plugin revertido (versões anteriores à 4.16.0 não têm o hook: copie à mão). Nos outros clientes, copie de novo.
- A cópia de uso, até o próximo `git pull`.
