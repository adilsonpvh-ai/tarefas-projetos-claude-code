import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    const entrega = '<!-- segundo-cerebro {"titulo":"MCP stdio","resultado":"Teste de stdio aprovado","decisao":"Usar cofre fictício","topicos":"stdio Obsidian","padrao":"token=valor-secreto"} -->';
    assert.deepEqual(hook('claude', 'Stop', origem, { last_assistant_message: entrega }), {});
    assert.deepEqual(hook('claude', 'Stop', origem, { last_assistant_message: entrega }), {});
    const pasta = join(cofre, 'Segundo Cérebro', 'Projetos', 'PROD');
    const notas = readdirSync(pasta).filter((n) => n.startsWith('Registro-'));
    assert.equal(notas.length, 1);
    assert.doesNotMatch(readFileSync(join(pasta, notas[0]), 'utf8'), /valor-secreto/);
    const proxima = hook('codex', 'UserPromptSubmit', destino, { prompt: 'testar stdio em projeto novo' }).hookSpecificOutput.additionalContext;
    assert.match(proxima, /docs\/INDEX\.md/);
    assert.match(proxima, /Usar cofre fictício/);
    const historico = hook('codex', 'UserPromptSubmit', destino, { prompt: 'sincronização assíncrona' }).hookSpecificOutput.additionalContext;
    assert.match(historico, /Produto A · índice histórico README.md/);
    assert.equal(hook('codex', 'Stop', destino, { last_assistant_message: 'Entrega pronta' }).decision, 'block');
    assert.equal(hook('codex', 'Stop', destino, { last_assistant_message: 'Entrega pronta', stop_hook_active: true }).decision, undefined);
    assert.equal(existsSync(join(cofre, 'Segundo Cérebro', 'Início.md')), true);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});
