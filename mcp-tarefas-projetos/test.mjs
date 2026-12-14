import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickNext, orientacao } from './queue.js';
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
    { numero: 216, tar: 'TAR-216', nome: '39 · DB2', status: 'A fazer' },
    { numero: 218, tar: 'TAR-218', nome: '41 · RC1', status: 'A fazer' },
    { numero: 219, tar: 'TAR-219', nome: '42 · RC2', status: 'A fazer' },
  ];
  const deps = { 216: [214, 219], 218: [] };
  const r = pickNext(tasks, (t) => deps[t.numero] || []);
  assert.equal(r.next.tar, 'TAR-218');
  assert.equal(r.retomada, false);
  assert.deepEqual(r.blocked, [{ tar: 'TAR-216', nome: '39 · DB2', espera: ['TAR-219'] }]);
});

test('pickNext retoma card "Em andamento" antes de abrir um novo', () => {
  const tasks = [
    { numero: 1, tar: 'TAR-1', nome: '01 · A', status: 'A fazer' },
    { numero: 3, tar: 'TAR-3', nome: '03 · C', status: 'Em andamento' },
    { numero: 2, tar: 'TAR-2', nome: '02 · B', status: 'Em andamento' },
  ];
  const r = pickNext(tasks, () => []);
  assert.equal(r.next.tar, 'TAR-2');
  assert.equal(r.retomada, true);
  const livre = pickNext(tasks.filter((t) => t.status === 'A fazer'), () => []);
  assert.equal(livre.next.tar, 'TAR-1');
  assert.equal(livre.retomada, false);
});

test('orientacao monta a linha da IA recomendada e lista skills e MCP do prompt', () => {
  const prompt = '# OBJETIVO\nx\n\n# SKILLS E MCP (use se estiverem disponíveis)\n- Skill `frontend-design`: layout, na tarefa 1.\n- MCP Playwright: validação.\nSe algum não estiver disponível, siga sem ele.\n\n# TAREFAS (na ordem)\n- não é skill';
  const o = orientacao({ tar: 'TAR-9', nome: 'E2 · tela de login', ia_recomendada: 'Sonnet 5.5 · High' }, prompt);
  assert.equal(o.linha, 'TAR-9 (E2, tela de login): IA recomendada Sonnet 5.5 · High. Troque com /model sonnet e /effort high e me peça para começar.');
  assert.deepEqual(o.skills_e_mcp, ['Skill `frontend-design`: layout, na tarefa 1.', 'MCP Playwright: validação.']);
  const sem = orientacao({ tar: 'TAR-1', nome: 'Sem código', ia_recomendada: null }, '');
  assert.match(sem.linha, /^TAR-1 \(Sem código\): card sem "IA recomendada"/);
  assert.deepEqual(sem.skills_e_mcp, []);
});

// Resposta falsa do Notion; retry-after 0 para o teste não esperar.
const resp = (status, json = {}) => ({ ok: status < 400, status, headers: new Headers({ 'retry-after': '0' }), text: async () => JSON.stringify(json) });

test('call repete 429 em qualquer método e 5xx só em leitura', async () => {
  process.env.NOTION_TOKEN = 'x';
  process.env.NOTION_TASKS_DB = 'db1';
  let n = 0;
  notion.setFetch(async () => (++n === 1 ? resp(429, { message: 'lento' }) : resp(200, { id: 'pg1' })));
  assert.equal((await notion.getPage('pg1')).id, 'pg1');
  assert.equal(n, 2, '429 repetido');

  n = 0;
  notion.setFetch(async () => (++n < 3 ? resp(503) : resp(200, { id: 'pg1' })));
  assert.equal((await notion.getPage('pg1')).id, 'pg1');
  assert.equal(n, 3, 'GET com 503 repetido');

  n = 0;
  notion.setFetch(async () => { n++; return resp(503, { message: 'fora' }); });
  await assert.rejects(notion.getPage('pg1'), /Notion 503/);
  assert.equal(n, 3, 'desiste após 3 tentativas');

  n = 0;
  notion.setFetch(async (url) => { n++; return url.endsWith('/databases/db1') ? resp(200, { properties: { Status: { type: 'select' } } }) : resp(502, { message: 'gw' }); });
  await assert.rejects(notion.setStatus('pg1', 'A fazer'), /Notion 502/);
  assert.equal(n, 2, 'escrita com 5xx não é repetida (pode ter sido gravada)');

  n = 0;
  notion.setFetch(async () => { n++; throw new DOMException('timeout', 'TimeoutError'); });
  await assert.rejects(notion.getPage('pg1'), /não respondeu/);
  assert.equal(n, 3, 'timeout em leitura é repetido');
});

test('createTask manda para a lixeira o card cujo corpo não foi gravado', async () => {
  process.env.NOTION_TOKEN = 'x';
  process.env.NOTION_TASKS_DB = 'db1';
  const base = { projectId: 'p', nome: 'X · y', onde: 'a.js', corpo: { problema: 'p', prompt: 'x', criterios: ['c'], validacao: 'v' } };
  for (const caso of ['corpo falha', 'sem ID']) {
    const calls = [];
    notion.setFetch(async (url, opt) => {
      const body = opt.body && JSON.parse(opt.body);
      calls.push({ url, method: opt.method, body });
      if (url.endsWith('/databases/db1')) return resp(200, { properties: { Status: { type: 'select' } } });
      if (url.endsWith('/pages') && opt.method === 'POST') return resp(200, { id: 'pg1', url: 'u1' });
      if (url.endsWith('/pages/pg1') && opt.method === 'GET') return resp(200, { id: 'pg1', url: 'u1', properties: caso === 'sem ID' ? {} : { ID: { type: 'unique_id', unique_id: { number: 9 } } } });
      if (url.endsWith('/blocks/pg1/children')) return resp(400, { message: 'corpo inválido' });
      return resp(200, {});
    });
    await assert.rejects(notion.createTask(base), /lixeira/, caso);
    const arquivo = calls.find((c) => c.url.endsWith('/pages/pg1') && c.method === 'PATCH');
    assert.deepEqual(arquivo?.body, { archived: true }, caso);
  }
});

test('closeTask valida antes de gravar e grava a nota por último', async () => {
  process.env.NOTION_TOKEN = 'x';
  process.env.NOTION_TASKS_DB = 'db1';
  const calls = [];
  notion.setFetch(async (url, opt) => {
    calls.push({ url, method: opt.method, body: opt.body && JSON.parse(opt.body) });
    return resp(200, url.endsWith('/databases/db1') ? { properties: { Status: { type: 'status' } } } : {});
  });
  const crit = [{ id: 'c1', feito: true }, { id: 'c2', feito: false }, { id: 'c3', feito: false }];
  await assert.rejects(notion.closeTask('pg1', crit, { veredito: 'PARCIAL', oQueFalta: 'x' }), /criterios_atendidos/);
  await assert.rejects(notion.closeTask('pg1', crit, { veredito: 'PARCIAL', atendidos: [2, 7], oQueFalta: 'x' }), /Critério 7 não existe/);
  await assert.rejects(notion.closeTask('pg1', crit, { veredito: 'NAO_CONCLUIDA' }), /o_que_falta/);
  assert.equal(calls.length, 0, 'nada gravado quando a entrada é inválida');

  assert.equal(await notion.closeTask('pg1', crit, { veredito: 'PARCIAL', atendidos: [1, 2], oQueFalta: 'falta c3' }), 'Em andamento');
  const writes = calls.filter((c) => c.method === 'PATCH');
  assert.deepEqual(writes.map((c) => c.url.split('/v1')[1]), ['/blocks/c2', '/pages/pg1', '/blocks/pg1/children']);
  assert.deepEqual(writes[1].body, { properties: { Status: { status: { name: 'Em andamento' } } } });

  calls.length = 0;
  assert.equal(await notion.closeTask('pg1', crit, { veredito: 'CONCLUIDA' }), 'Concluída');
  assert.deepEqual(calls.filter((c) => c.method === 'PATCH').map((c) => c.url.split('/v1')[1]), ['/blocks/c2', '/blocks/c3', '/pages/pg1']);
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

test('createTask envia os prints ao Notion e anexa como imagem', async () => {
  const { writeFile, mkdtemp } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const dir = await mkdtemp(join(tmpdir(), 'tp-'));
  const png = join(dir, 'tela.png');
  await writeFile(png, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]));
  const fake = join(dir, "fake.png");
  await writeFile(fake, "NOTION_TOKEN=segredo");
  process.env.NOTION_TOKEN = 'x';
  process.env.NOTION_TASKS_DB = 'db1';
  const calls = [];
  notion.setFetch(async (url, opt) => {
    calls.push({ url, method: opt.method, body: opt.body, headers: opt.headers });
    const json = url.endsWith('/databases/db1') ? { properties: { Status: { type: 'select' } } }
      : url.endsWith('/file_uploads') ? { id: 'up1' }
      : url.endsWith('/pages') ? { id: 'pg1' }
      : url.endsWith('/pages/pg1') ? { id: 'pg1', url: 'u', properties: { ID: { type: 'unique_id', unique_id: { number: 301 } } } } : {};
    return { ok: true, status: 200, text: async () => JSON.stringify(json) };
  });
  const corpo = { problema: 'p', prompt: 'x', criterios: ['c'], validacao: 'v', prints: [png] };
  await notion.createTask({ projectId: 'p', nome: 'V · tela', onde: 'home', corpo });
  const send = calls.find((c) => c.url.endsWith('/file_uploads/up1/send'));
  assert.ok(send.body instanceof FormData && !send.headers['Content-Type'], 'upload vai em multipart');
  const pageIdx = calls.findIndex((c) => c.url.endsWith('/pages') && c.method === 'POST');
  assert.ok(calls.indexOf(send) < pageIdx, 'upload acontece antes de criar o card');
  const img = calls.find((c) => c.method === 'PATCH').body && JSON.parse(calls.find((c) => c.method === 'PATCH').body).children.find((b) => b.type === 'image');
  assert.deepEqual(img.image.file_upload, { id: 'up1' });
  await assert.rejects(notion.createTask({ projectId: 'p', nome: 'V', onde: 'h', corpo: { ...corpo, prints: [join(dir, 'a.txt')] } }), /não é imagem/);
  await assert.rejects(notion.createTask({ projectId: 'p', nome: 'V', onde: 'h', corpo: { ...corpo, prints: [join(dir, 'nao.png')] } }), /não encontrado/);
  for (const bad of ['\\\\atacante\\share\\x.png', '//atacante/share/x.png', '\\\\?\\C:\\x.png', '\\??\\UNC\\atacante\\share\\x.png', '\\x.png', 'relativo/x.png']) {
    await assert.rejects(notion.uploadImage(bad), /caminho absoluto local/, bad);
  }
  await assert.rejects(notion.uploadImage(fake), /não é uma imagem válida/);
  assert.equal(calls.filter((c) => c.url.endsWith('/file_uploads')).length, 1, 'nenhum upload extra após os casos recusados');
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

test('IA recomendada: grava só opção existente e volta no shapeTask', async () => {
  process.env.NOTION_TOKEN = 'x';
  process.env.NOTION_TASKS_DB = 'db1';
  const calls = [];
  notion.setFetch(async (url, opt) => {
    calls.push({ url, method: opt.method, body: opt.body && JSON.parse(opt.body) });
    const json = url.endsWith('/databases/db1') ? { properties: { Status: { type: 'status' }, 'IA recomendada': { type: 'select', select: { options: [{ name: 'Sonnet 5.5 · Medium' }] } } } }
      : opt.method === 'POST' ? { id: 'pg1' }
      : url.endsWith('/pages/pg1') ? { id: 'pg1', url: 'u', properties: { ID: { type: 'unique_id', unique_id: { number: 7 } } } } : {};
    return { ok: true, status: 200, text: async () => JSON.stringify(json) };
  });
  const base = { projectId: 'p', nome: 'X · y', severidade: 'Médio', area: 'Código', especialista: 'QA', prompt_tipo: 'Prompt 2 - Código', onde: 'a.js',
    corpo: { problema: 'p', prompt: 'x', criterios: ['c'], validacao: 'v' } };
  await assert.rejects(notion.createTask({ ...base, ia_recomendada: 'GPT-9' }), /não é opção de "IA recomendada".*Sonnet 5\.5 · Medium/);
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0);
  await notion.createTask({ ...base, ia_recomendada: 'Sonnet 5.5 · Medium' });
  assert.deepEqual(calls.find((c) => c.method === 'POST').body.properties['IA recomendada'], { select: { name: 'Sonnet 5.5 · Medium' } });
  const t = notion.shapeTask({ id: 'pg1', url: 'u', properties: { 'IA recomendada': { type: 'select', select: { name: 'Opus 5.5 · High' } } } });
  assert.equal(t.ia_recomendada, 'Opus 5.5 · High');
});
