import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickNext } from './queue.js';
import * as notion from './notion.js';

test('parseDeps e parseTar', () => {
  assert.deepEqual(notion.parseDeps('Depende de: TAR-214 e TAR-215. Não muda o banco.\n# x\nDepende de: TAR-214 (barra)'), [214, 215]);
  assert.deepEqual(notion.parseDeps('Depende de: nenhuma'), []);
  assert.equal(notion.parseTar('tar-216'), 216);
  assert.throws(() => notion.parseTar('abc'));
});

test('pickNext respeita dependências e a ordem do nome', () => {
  const tasks = [
    { numero: 214, tar: 'TAR-214', nome: '37 · TB1', status: 'Concluída' },
    { numero: 215, tar: 'TAR-215', nome: '38 · DB1', status: 'Em andamento' },
    { numero: 216, tar: 'TAR-216', nome: '39 · DB2', status: 'A fazer' },
    { numero: 218, tar: 'TAR-218', nome: '41 · RC1', status: 'A fazer' },
  ];
  const deps = { 216: [214, 215], 218: [] };
  const r = pickNext(tasks, (t) => deps[t.numero] || []);
  assert.equal(r.next.tar, 'TAR-218');
  assert.deepEqual(r.blocked, [{ tar: 'TAR-216', nome: '39 · DB2', espera: ['TAR-215'] }]);
});

test('tasksDb exige NOTION_TASKS_DB (sem ID fixo de workspace)', () => {
  delete process.env.NOTION_TASKS_DB;
  assert.throws(() => notion.tasksDb(), /NOTION_TASKS_DB/);
  process.env.NOTION_TASKS_DB = 'db1';
  assert.equal(notion.tasksDb(), 'db1');
});

test('buildBlocks grava a revisão do Codex só quando enviada', () => {
  const base = { problema: 'p', prompt: 'x', criterios: ['c'], validacao: 'v' };
  const heads = (bs) => bs.filter((b) => b.type === 'heading_2').map((b) => b.heading_2.rich_text[0].text.content);
  assert.ok(!heads(notion.buildBlocks(base)).includes('Revisão Codex'));
  assert.ok(!heads(notion.buildBlocks({ ...base, revisao_codex: '  ' })).includes('Revisão Codex'));
  const bs = notion.buildBlocks({ ...base, revisao_codex: 'ok\n\najustei critério 2' });
  assert.equal(heads(bs).at(-1), 'Revisão Codex');
  assert.equal(bs.at(-1).paragraph.rich_text[0].text.content, 'ajustei critério 2');
});

test('createTask troca TAR-N pelo número real e divide texto longo', async () => {
  process.env.NOTION_TOKEN = 'x';
  process.env.NOTION_TASKS_DB = 'db1';
  const calls = [];
  notion.setFetch(async (url, opt) => {
    calls.push({ url, method: opt.method, body: opt.body && JSON.parse(opt.body) });
    const json = url.endsWith('/databases/db1') ? { properties: { Status: { type: 'select' }, Severidade: {}, 'Área': {}, Especialista: {}, Prompt: {} } }
      : opt.method === 'POST' ? { id: 'pg1' }
      : url.endsWith('/pages/pg1') ? { id: 'pg1', url: 'u', properties: { ID: { type: 'unique_id', unique_id: { number: 300 } } } } : {};
    return { ok: true, status: 200, text: async () => JSON.stringify(json) };
  });
  const r = await notion.createTask({ projectId: 'p', nome: 'X · y', severidade: 'Médio', area: 'Código', especialista: 'QA', prompt_tipo: 'Prompt 2 - Código', onde: 'a.js',
    corpo: { problema: 'p', prompt: 'fecha TAR-N ' + 'a'.repeat(5000), criterios: ['c1 TAR-N'], validacao: 'v' } });
  assert.equal(r.tar, 'TAR-300');
  const patch = calls.find((c) => c.method === 'PATCH');
  const code = patch.body.children.find((b) => b.type === 'code').code.rich_text;
  assert.ok(code.length >= 3 && code.every((x) => x.text.content.length <= 2000));
  assert.ok(code[0].text.content.startsWith('fecha TAR-300'));
  assert.equal(patch.body.children.find((b) => b.type === 'to_do').to_do.rich_text[0].text.content, 'c1 TAR-300');
  assert.deepEqual(calls.find((c) => c.method === 'POST').body.properties.Status, { select: { name: 'A fazer' } });
});
