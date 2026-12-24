import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const instalador = fileURLToPath(new URL('./segundo-cerebro.mjs', import.meta.url));

test('Segundo Cérebro instala os dois hooks e recupera uma decisão de outro projeto', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'segundo-cerebro-'));
  const cofre = join(raiz, 'cofre');
  const origem = join(raiz, 'origem');
  const destino = join(raiz, 'destino');
  try {
    for (const pasta of [origem, join(destino, 'docs'), join(cofre, '.obsidian'), join(cofre, 'Produto A', 'Concluída'), join(raiz, '.claude')]) mkdirSync(pasta, { recursive: true });
    writeFileSync(join(origem, 'CLAUDE.md'), 'Obsidian: PROD\n');
    writeFileSync(join(origem, 'README.md'), '# Produto A\n## Sincronização assíncrona\n');
    writeFileSync(join(destino, 'docs', 'INDEX.md'), '# Índice local\n## Integração\n');
    writeFileSync(join(cofre, 'Produto A', '_projeto.md'), '---\nsigla: PROD\nstack: Node.js\n---\n');
    writeFileSync(join(cofre, 'Produto A', 'Concluída', 'PROD-01 - Testar stdio.md'), '# Prompt antigo e privado');
    const claude = join(raiz, '.claude', 'settings.json');
    writeFileSync(claude, '{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"anterior"}]}]}}');
    const instalar = () => {
      const res = spawnSync(process.execPath, [instalador, 'instalar', cofre, raiz], { encoding: 'utf8' });
      assert.equal(res.status, 0, res.stderr);
    };
    instalar();
    instalar();
    const lerJson = (arq) => JSON.parse(readFileSync(arq, 'utf8'));
    const config = { claude: lerJson(claude), codex: lerJson(join(raiz, '.codex', 'hooks.json')) };
    assert.equal(config.claude.hooks.Stop.length, 2);
    assert.equal(config.claude.hooks.Stop[0].hooks[0].command, 'anterior');
    assert.equal(config.codex.hooks.Stop.length, 1);
    assert.equal(lerJson(join(cofre, '.obsidian', 'graph.json')).colorGroups.length, 6);

    function hook(cliente, nome, cwd, campos) {
      const command = config[cliente].hooks[nome].at(-1).hooks[0].command;
      const res = spawnSync(command, { shell: true, cwd, input: JSON.stringify({ hook_event_name: nome, cwd, session_id: 'sessao', ...campos }), encoding: 'utf8', timeout: 10_000 });
      assert.equal(res.status, 0, res.stderr);
      return JSON.parse(res.stdout);
    }

    const primeira = hook('claude', 'UserPromptSubmit', origem, { prompt: 'validar stdio' }).hookSpecificOutput.additionalContext;
    assert.match(primeira, /PROD-01/);
    assert.doesNotMatch(primeira, /Prompt antigo e privado/);
    assert.doesNotMatch(primeira, /comentário HTML|<!--/);
    const entrega = ['Teste de stdio aprovado no Obsidian. Usar cofre fictício. Contato pessoa@exemplo.com, CPF 123.456.789-09, CNPJ 12.345.678/0001-90, telefone (11) 98765-4321.', 'token=valor-secreto', 'Detalhe. '.repeat(40)].join('\n\n');
    assert.deepEqual(hook('claude', 'Stop', origem, { last_assistant_message: entrega }), {});
    assert.deepEqual(hook('claude', 'Stop', origem, { last_assistant_message: entrega }), {});
    const pasta = join(cofre, 'Segundo Cérebro', 'Projetos', 'PROD');
    const notas = readdirSync(pasta).filter((n) => n.startsWith('Registro-'));
    assert.equal(notas.length, 1);
    const nota = readFileSync(join(pasta, notas[0]), 'utf8');
    assert.match(nota, /Usar cofre fictício/);
    assert.doesNotMatch(nota, /valor-secreto|pessoa@exemplo|123\.456|12\.345\.678|98765/);
    const proxima = hook('codex', 'UserPromptSubmit', destino, { prompt: 'testar stdio no Obsidian em projeto novo' }).hookSpecificOutput.additionalContext;
    assert.match(proxima, /docs\/INDEX\.md/);
    assert.match(proxima, /Usar cofre fictício/);
    const solta = hook('codex', 'UserPromptSubmit', destino, { prompt: 'stdio' }).hookSpecificOutput.additionalContext;
    assert.doesNotMatch(solta, /Usar cofre fictício|PROD-01/);
    const historico = hook('codex', 'UserPromptSubmit', destino, { prompt: 'sincronização assíncrona' }).hookSpecificOutput.additionalContext;
    assert.match(historico, /Produto A · índice histórico README.md/);
    // Resposta curta é conversa e resumo com segredo é descartado: nenhum dos dois vira registro nem pede algo ao modelo.
    const registros = () => readdirSync(join(cofre, 'Segundo Cérebro', 'Projetos'), { recursive: true }).filter((n) => n.includes('Registro-')).length;
    // A última chave (fictícia) tem um trecho com cara de CPF: mascarar antes de procurar o segredo a deixaria passar.
    for (const mensagem of ['Entrega pronta', `token=valor-secreto ${'x '.repeat(200)}`, `Chave sk-12345678909-abcdefghijkl ${'x '.repeat(200)}`]) {
      assert.deepEqual(hook('codex', 'Stop', destino, { last_assistant_message: mensagem }), {});
    }
    assert.equal(registros(), 1);
    assert.equal(existsSync(join(cofre, 'Segundo Cérebro', 'Início.md')), true);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('hook no Windows: usa o git do PATH mesmo com um git.exe na pasta da sessão', { skip: process.platform !== 'win32' }, () => {
  const raiz = mkdtempSync(join(tmpdir(), 'segundo-cerebro-git-'));
  const cofre = join(raiz, 'cofre');
  const repo = join(raiz, 'repo');
  const sub = join(repo, 'sub');
  try {
    for (const pasta of [sub, join(cofre, 'Produto A')]) mkdirSync(pasta, { recursive: true });
    writeFileSync(join(cofre, 'Produto A', '_projeto.md'), '---\nsigla: PROD\n---\n');
    execFileSync('git', ['-C', repo, 'init', '-q']);
    writeFileSync(join(repo, 'CLAUDE.md'), 'Obsidian: PROD\n');
    copyFileSync(join(process.env.SystemRoot, 'System32', 'whoami.exe'), join(sub, 'git.exe'));
    // O terminal pode já ter a variável, o que esconderia a falha.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'nodefaultcurrentdirectoryinexepath'));
    const res = spawnSync(process.execPath, [instalador, 'hook', cofre, 'claude'], { cwd: sub, env, input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', cwd: sub, session_id: 's', prompt: 'teste' }), encoding: 'utf8', timeout: 10_000 });
    assert.equal(res.status, 0, res.stderr);
    // Só o git verdadeiro sobe de sub/ até a raiz do repositório, onde está a sigla.
    assert.match(JSON.parse(res.stdout).hookSpecificOutput?.additionalContext ?? res.stdout, /Projeto: Produto A/);
  } finally {
    rmSync(raiz, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('Segundo Cérebro em cofre separado: lê os cards de um cofre e grava a memória no outro', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'segundo-cerebro-separado-'));
  const cofre = join(raiz, 'cofre');
  const memoria = join(raiz, 'memoria');
  const repo = join(raiz, 'repo');
  try {
    for (const pasta of [repo, join(cofre, '.obsidian'), join(cofre, 'Produto A', 'Concluída'), join(memoria, '.obsidian')]) mkdirSync(pasta, { recursive: true });
    writeFileSync(join(cofre, 'Produto A', '_projeto.md'), '---\nsigla: PROD\n---\n');
    writeFileSync(join(cofre, 'Produto A', 'Concluída', 'PROD-01 - Testar stdio.md'), '# card');
    writeFileSync(join(repo, 'CLAUDE.md'), 'Obsidian: PROD\n');
    const res = spawnSync(process.execPath, [instalador, 'instalar', cofre, raiz, memoria], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    // O mapa de cofres fica no perfil: o hook roda com o perfil de teste como pasta pessoal.
    const env = { ...process.env, HOME: raiz, USERPROFILE: raiz };
    const hook = (nome, campos) => JSON.parse(spawnSync(process.execPath, [instalador, 'hook', cofre, 'claude'], { env, input: JSON.stringify({ hook_event_name: nome, cwd: repo, session_id: 's', ...campos }), encoding: 'utf8', timeout: 10_000 }).stdout);
    const mapa = join(raiz, '.codex', 'segundo-cerebro', 'cofres.json');
    const apontar = (alvo) => writeFileSync(mapa, JSON.stringify({ [realpathSync(cofre)]: alvo }));

    // Um arquivo plantado no cofre das tarefas não redireciona a memória.
    writeFileSync(join(cofre, '.obsidian', 'segundo-cerebro.json'), JSON.stringify({ cofre: repo }));
    const contexto = hook('UserPromptSubmit', { prompt: 'validar stdio' }).hookSpecificOutput.additionalContext;
    assert.match(contexto, /PROD-01/);
    assert.match(contexto, /Cofre da memória: .*memoria/);
    assert.deepEqual(hook('Stop', { last_assistant_message: `Entrega registrada no cofre separado. ${'Detalhe. '.repeat(40)}` }), {});
    const pasta = join(memoria, 'Segundo Cérebro', 'Projetos', 'PROD');
    assert.equal(readdirSync(pasta).filter((n) => n.startsWith('Registro-')).length, 1);
    assert.match(readFileSync(join(pasta, '_memoria.md'), 'utf8'), /obsidian:\/\/open\?path=/);
    assert.equal(existsSync(join(memoria, '.obsidian', 'graph.json')), true);
    assert.equal(existsSync(join(cofre, 'Segundo Cérebro')), false);

    // Caminho de rede (aqui, a própria pasta escrita com prefixo duplo) e pasta que não é cofre são recusados.
    for (const alvo of [process.platform === 'win32' ? `\\\\?\\${memoria}` : `/${memoria}`, repo]) {
      apontar(alvo);
      assert.match(hook('UserPromptSubmit', { prompt: 'validar stdio' }).systemMessage ?? '', /falha local/, alvo);
    }
    assert.equal(existsSync(join(repo, 'Segundo Cérebro')), false);

    apontar(memoria);
    rmSync(memoria, { recursive: true, force: true });
    assert.match(hook('UserPromptSubmit', { prompt: 'validar stdio' }).systemMessage, /falha local/);
    assert.equal(existsSync(join(cofre, 'Segundo Cérebro')), false);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});
