import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pickNext, orientacao } from './queue.js';
import * as plane from './plane.js';
import { ferramentas } from './tools.js';
import { VERSAO } from './versao.js';

// Ambiente mínimo para o módulo montar a URL; nenhuma chamada real sai daqui.
function env() {
  process.env.PLANE_API_KEY = 'x';
  process.env.PLANE_BASE_URL = 'https://plane.exemplo.org';
  process.env.PLANE_WORKSPACE = 'ws';
}

test('parseDeps e parseTar leem o ID do Plane', () => {
  assert.deepEqual(plane.parseDeps('Depende de: APP-14 e APP-15. Não muda o banco.\n# x\nDepende de: APP-14 (barra)'), ['APP-14', 'APP-15']);
  assert.deepEqual(plane.parseDeps('Depende de: OUTRO-3'), ['OUTRO-3']);
  assert.deepEqual(plane.parseDeps('Depende de: nenhuma'), []);
  assert.deepEqual(plane.parseTar('app-216'), { sigla: 'APP', numero: 216 });
  assert.deepEqual(plane.parseTar('APP-7'), { sigla: 'APP', numero: 7 });
  assert.throws(() => plane.parseTar('abc'), /SIGLA-N/);
  assert.throws(() => plane.parseTar('216'), /SIGLA-N/);
});

test('pickNext respeita dependências e a ordem do nome', () => {
  const tasks = [
    { numero: 14, tar: 'APP-14', nome: '37 · TB1', status: 'Concluída' },
    { numero: 16, tar: 'APP-16', nome: '39 · DB2', status: 'A fazer' },
    { numero: 18, tar: 'APP-18', nome: '41 · RC1', status: 'A fazer' },
    { numero: 19, tar: 'APP-19', nome: '42 · RC2', status: 'A fazer' },
  ];
  const deps = { 'APP-16': ['APP-14', 'APP-19'], 'APP-18': [] };
  const r = pickNext(tasks, (t) => deps[t.tar] || []);
  assert.equal(r.next.tar, 'APP-18');
  assert.equal(r.retomada, false);
  assert.deepEqual(r.blocked, [{ tar: 'APP-16', nome: '39 · DB2', espera: ['APP-19'] }]);
});

test('pickNext segura card que depende de outro projeto, em vez de liberar', () => {
  const tasks = [{ numero: 1, tar: 'APP-1', nome: '01 · A', status: 'A fazer' }];
  const r = pickNext(tasks, () => ['OUTRO-9']);
  assert.equal(r.next, null);
  assert.deepEqual(r.blocked, [{ tar: 'APP-1', nome: '01 · A', espera: ['OUTRO-9'] }]);
});

test('pickNext retoma card "Em andamento" antes de abrir um novo', () => {
  const tasks = [
    { numero: 1, tar: 'APP-1', nome: '01 · A', status: 'A fazer' },
    { numero: 3, tar: 'APP-3', nome: '03 · C', status: 'Em andamento' },
    { numero: 2, tar: 'APP-2', nome: '02 · B', status: 'Em andamento' },
  ];
  const r = pickNext(tasks, () => []);
  assert.equal(r.next.tar, 'APP-2');
  assert.equal(r.retomada, true);
  const livre = pickNext(tasks.filter((t) => t.status === 'A fazer'), () => []);
  assert.equal(livre.next.tar, 'APP-1');
  assert.equal(livre.retomada, false);
});

test('orientacao monta a linha da IA recomendada e lista skills e MCP do prompt', () => {
  const prompt = '# OBJETIVO\nx\n\n# SKILLS E MCP (use se estiverem disponíveis)\n- Skill `frontend-design`: layout, na tarefa 1.\n- MCP Playwright: validação.\nSe algum não estiver disponível, siga sem ele.\n\n# TAREFAS (na ordem)\n- não é skill';
  const o = orientacao({ tar: 'APP-9', nome: 'E2 · tela de login', ia_recomendada: 'Sonnet 5.5 · High' }, prompt);
  assert.equal(o.linha, 'APP-9 (E2, tela de login): IA recomendada Sonnet 5.5 · High. Troque com /model sonnet e /effort high e me peça para começar.');
  assert.deepEqual(o.skills_e_mcp, ['Skill `frontend-design`: layout, na tarefa 1.', 'MCP Playwright: validação.']);
  const sem = orientacao({ tar: 'APP-1', nome: 'Sem código', ia_recomendada: null }, '');
  assert.match(sem.linha, /^APP-1 \(Sem código\): card sem "IA recomendada"/);
  assert.deepEqual(sem.skills_e_mcp, []);
});

// Resposta falsa do Plane; retry-after 0 para o teste não esperar.
const resp = (status, json = {}) => ({ ok: status < 400, status, headers: new Headers({ 'retry-after': '0' }), text: async () => JSON.stringify(json) });

test('call repete 429 em qualquer método e 5xx só em leitura', async () => {
  env();
  let n = 0;
  plane.setFetch(async () => (++n === 1 ? resp(429, { error: 'lento' }) : resp(200, { results: [] })));
  await plane.listProjects();
  assert.equal(n, 2, '429 repetido');

  plane.setFetch(async () => (++n < 3 ? resp(503) : resp(200, { results: [] })));
  n = 0;
  await plane.listProjects();
  assert.equal(n, 3, 'GET com 503 repetido até a 3ª');

  n = 0;
  plane.setFetch(async () => { n++; return resp(503, { error: 'fora' }); });
  await assert.rejects(plane.listProjects(), /Plane 503/);
  assert.equal(n, 3, 'desiste após 3 tentativas');

  n = 0;
  plane.setFetch(async () => { n++; throw new DOMException('timeout', 'TimeoutError'); });
  await assert.rejects(plane.listProjects(), /não respondeu/);
  assert.equal(n, 3, 'timeout em leitura é repetido');

  n = 0;
  plane.setFetch(async () => { n++; return resp(401, { error: 'token' }); });
  await assert.rejects(plane.listProjects(), /chave da API do Plane é válida/);
  assert.equal(n, 1, '401 não é repetido');
});

test('a escrita com 5xx não é repetida (pode ter sido gravada)', async () => {
  env();
  let n = 0;
  plane.setFetch(async (url, opt) => {
    n++;
    if (opt.method === 'GET') return resp(200, { results: url.includes('/states/') ? [{ id: 's1', group: 'started' }] : [{ id: 'p1', name: 'Sis', identifier: 'APP' }] });
    return resp(502, { error: 'gw' });
  });
  const task = plane.shapeTask({ id: 'i1', sequence_id: 3, name: 'X', state: { group: 'unstarted' } }, { id: 'p1', nome: 'Sis', sigla: 'APP' });
  await assert.rejects(plane.setStatus(task, 'Em andamento'), /Plane 502/);
  assert.equal(n, 2, '1 leitura (states) + 1 escrita sem repetição');
});

test('shapeTask traduz state, priority e labels, e esconde o item cru', () => {
  env();
  const t = plane.shapeTask({
    id: 'i1', sequence_id: 12, name: 'DB4 · acertar', priority: 'urgent',
    state: { group: 'started' },
    labels: [{ name: 'Área: Código' }, { name: 'Esp: QA' }, { name: 'Prompt: Prompt 2 - Código' }],
    description_html: '<p>IA recomendada: Opus 5.5 · High</p><p>Onde: a.js:10</p>',
  }, { id: 'p1', nome: 'Sistema', sigla: 'APP' });
  assert.equal(t.tar, 'APP-12');
  assert.equal(t.status, 'Em andamento');
  assert.equal(t.severidade, 'Crítico');
  assert.equal(t.area, 'Código');
  assert.equal(t.especialista, 'QA');
  assert.equal(t.prompt_tipo, 'Prompt 2 - Código');
  assert.equal(t.ia_recomendada, 'Opus 5.5 · High');
  assert.equal(t.onde, 'a.js:10');
  assert.equal(t.url, 'https://plane.exemplo.org/ws/projects/p1/issues/i1');
  assert.ok(!Object.keys(JSON.parse(JSON.stringify(t))).includes('item'), 'o work item cru não vaza na resposta');
  assert.equal(t.item.id, 'i1');
  // backlog também conta como "A fazer"
  assert.equal(plane.shapeTask({ sequence_id: 1, state: { group: 'backlog' } }, { sigla: 'APP' }).status, 'A fazer');
  assert.equal(plane.shapeTask({ sequence_id: 1, state: { group: 'cancelled' } }, { sigla: 'APP' }).status, 'Arquivada');
});

test('stateFor escolhe pelo grupo, prefere o default e recusa grupo ausente', async () => {
  env();
  plane.setFetch(async (url) => resp(200, url.includes('/states/')
    ? { results: [{ id: 'tri', group: 'unstarted', is_triage: true }, { id: 's1', group: 'unstarted' }, { id: 's2', group: 'unstarted', is_default: true }, { id: 's3', group: 'started' }] }
    : { results: [{ id: 'p1', name: 'Sis', identifier: 'APP' }] }));
  assert.equal((await plane.stateFor('p1', 'A fazer')).id, 's2', 'default vence');
  assert.equal((await plane.stateFor('p1', 'Em andamento')).id, 's3');
  await assert.rejects(plane.stateFor('p1', 'Concluída'), /nenhum state do grupo "completed"/);
  await assert.rejects(plane.stateFor('p1', 'Inventado'), /Status inválido/);
});

test('"A fazer" cai para backlog quando o projeto não tem unstarted', async () => {
  env();
  plane.setFetch(async (url) => resp(200, url.includes('/states/')
    ? { results: [{ id: 'b1', group: 'backlog' }, { id: 's3', group: 'started' }] }
    : { results: [] }));
  assert.equal((await plane.stateFor('p1', 'A fazer')).id, 'b1');
});

test('labelIds reaproveita a label do projeto e cria só a que falta', async () => {
  env();
  const criadas = [];
  plane.setFetch(async (url, opt) => {
    if (opt.method === 'POST') { criadas.push(url.match(/projects\/(\w+)\//)[1] + ' ' + JSON.parse(opt.body).name); return resp(201, { id: 'l3', name: JSON.parse(opt.body).name }); }
    return resp(200, url.includes('/labels/') ? { results: [{ id: 'l1', name: 'Área: Código' }, { id: 'l2', name: 'Esp: QA' }] } : { results: [] });
  });
  assert.deepEqual(await plane.labelIds('p1', { 'Área': 'Código', Esp: 'QA' }), ['l1', 'l2']);
  assert.deepEqual(criadas, []);
  assert.deepEqual(await plane.labelIds('p1', { Prompt: 'Prompt 2 - Código' }), ['l3']);
  assert.deepEqual(await plane.labelIds('p1', { Prompt: 'Prompt 2 - Código' }), ['l3']); // 2ª vez vem do cache
  assert.deepEqual(criadas, ['p1 Prompt: Prompt 2 - Código']);
});

test('labelIds com cache velho relê o projeto quando a criação conflita', async () => {
  env();
  let listagens = 0;
  plane.setFetch(async (url, opt) => {
    if (opt.method === 'POST') return resp(409, { error: 'já existe' });
    listagens++;
    return resp(200, { results: listagens === 1 ? [] : [{ id: 'l9', name: 'Esp: Back-end' }] });
  });
  assert.deepEqual(await plane.labelIds('p2', { Esp: 'Back-end' }), ['l9']);
});

test('critérios sobrevivem à ida e volta do HTML, inclusive na forma do editor', () => {
  const html = plane.criteriosHtml([{ texto: 'a < b & "c"', feito: true }, { texto: 'segundo', feito: false }]);
  assert.deepEqual(plane.parseCriterios(html), [{ texto: 'a < b & "c"', feito: true }, { texto: 'segundo', feito: false }]);
  // forma que o editor do Plane costuma devolver
  const doEditor = '<ul class="todo-list"><li class="todo-list-item"><label contenteditable="false"><input type="checkbox" checked><span></span></label><div class="todo-content"><p>feito</p></div></li>'
    + '<li class="todo-list-item"><label contenteditable="false"><input type="checkbox"><span></span></label><div class="todo-content"><p>aberto</p></div></li></ul>';
  assert.deepEqual(plane.parseCriterios(doEditor), [{ texto: 'feito', feito: true }, { texto: 'aberto', feito: false }]);
  // forma que o Plane grava depois de normalizar (sem a classe todo-list)
  const normalizado = '<ul class="not-prose pl-2 space-y-2" data-type="taskList"><li class="relative" data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>feito</p></div></li>'
    + '<li class="relative" data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>aberto</p></div></li></ul>';
  assert.deepEqual(plane.parseCriterios(normalizado), [{ texto: 'feito', feito: true }, { texto: 'aberto', feito: false }]);
  assert.deepEqual(plane.parseCriterios('<p>sem lista</p>'), []);
});

test('parseCriterios lê o taskList do editor (marcado e desmarcado) e só a seção "Critérios de aceite"', () => {
  const nativa = (marcado) => `<h2>Critérios de aceite</h2><ul data-type="taskList"><li data-checked="${marcado}" data-type="taskItem"><label><input type="checkbox"${marcado ? ' checked="checked"' : ''}><span></span></label><div><p> a </p></div></li>`
    + '<li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>b</p></div></li></ul>';
  assert.deepEqual(plane.parseCriterios(nativa(true)), [{ texto: 'a', feito: true }, { texto: 'b', feito: false }]);
  assert.deepEqual(plane.parseCriterios(nativa(false)).map((c) => c.feito), [false, false]);
  // card salvo no editor (TPM-11 real): vale a lista comum da seção; o taskList do prompt (marcado, antes dela) não entra
  assert.deepEqual(plane.parseCriterios(fixture('plane-tpm11-salvo-no-editor.html')),
    [{ texto: 'A descrição mostra todas as seções até a linha final FIM DO TESTE', feito: false }]);
});

test('criteriosHtml grava a forma nativa e trocaCriterios troca só a lista da seção, em qualquer das três formas', () => {
  const novos = [{ texto: 'x < y', feito: true }, { texto: 'z', feito: false }];
  assert.deepEqual(plane.parseCriterios(plane.criteriosHtml(novos)), novos);
  assert.match(plane.criteriosHtml(novos), /^<ul data-type="taskList"><li data-checked="true" data-type="taskItem">/);
  const real = fixture('plane-tpm11-salvo-no-editor.html'); // lista comum
  const trocado = plane.trocaCriterios(real, novos);
  assert.deepEqual(plane.parseCriterios(trocado), novos);
  assert.equal(plane.lePrompt(trocado), plane.lePrompt(real), 'o taskList do prompt não é tocado');
  const antigo = '<h2>Critérios de aceite</h2><ul class="todo-list"><li class="todo-list-item" data-checked="false"><input type="checkbox"><span>velho</span></li></ul><h2>Validação</h2><p>v</p>';
  const t2 = plane.trocaCriterios(antigo, novos);
  assert.deepEqual(plane.parseCriterios(t2), novos);
  assert.match(t2, /<h2>Validação<\/h2><p>v<\/p>$/);
  assert.equal(plane.trocaCriterios('<p>sem lista</p>', novos), '<p>sem lista</p>');
  // seção sem lista, com um taskList do prompt antes: nada a ler e nada a trocar (não pode corromper o prompt)
  const semLista = '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><div><p>do prompt</p></div></li></ul><h2>Critérios de aceite</h2><ol><li>um</li></ol><h2>Validação</h2>';
  assert.deepEqual(plane.parseCriterios(semLista), []);
  assert.equal(plane.trocaCriterios(semLista, novos), semLista);
});

test('closeTask recusa CONCLUIDA quando o card não tem critérios legíveis, sem gravar nada', async () => {
  env();
  const metodos = [];
  plane.setFetch(async (url, opt) => { metodos.push(opt.method); return resp(200, { results: [] }); });
  const task = plane.shapeTask({ id: 'i1', sequence_id: 3, name: 'X', state: { group: 'started' }, description_html: '<p>sem lista</p>' }, { id: 'p1', nome: 'S', sigla: 'APP' });
  await assert.rejects(plane.closeTask(task, [], { veredito: 'CONCLUIDA' }), /não tem critérios legíveis/);
  assert.deepEqual(metodos, []);
});

test('buildDescription grava o prompt em bloco de código', () => {
  const base = { problema: 'p', prompt: 'rode `x < y`', criterios: ['c'], validacao: 'v', onde: 'a.js', ia_recomendada: 'Sonnet 5.5 · Medium' };
  const html = plane.buildDescription(base);
  assert.equal(plane.lePrompt(html), 'rode `x < y`', 'o prompt volta sem escape');
  assert.equal(plane.campoDaDescricao(html, 'IA recomendada'), 'Sonnet 5.5 · Medium');
  assert.equal(plane.campoDaDescricao(html, 'Onde'), 'a.js');
  assert.match(plane.htmlParaTexto(html), /Depende de: nenhuma\./);
  assert.ok(!html.includes('Codex'));
});

test('opcoesDoProjeto soma as labels do projeto ao padrão; createTask recusa valor que não está em nenhum', async () => {
  env();
  const labels = [{ id: 'l1', name: 'Área: Backend' }, { id: 'l2', name: 'Esp: Dados' }];
  plane.setFetch(async (url) => resp(200, url.includes('/labels/') ? { results: labels } : { results: [{ id: 'p1', name: 'Sistema', identifier: 'APP' }] }));
  const o = await plane.opcoesDoProjeto('p1');
  assert.deepEqual(o.area, { prefixo: 'Área', valores: [...plane.OPCOES_PADRAO.area, 'Backend'], do_projeto: ['Backend'] });
  assert.deepEqual(o.especialista.valores.slice(-1), ['Dados']);
  assert.ok(o.especialista.valores.includes('QA'), 'o padrão continua valendo');
  assert.deepEqual(o.prompt_tipo, { prefixo: 'Prompt', valores: plane.OPCOES_PADRAO.prompt_tipo, do_projeto: [] });
  const corpo = { problema: 'p', prompt: 'x', criterios: ['c'], validacao: 'v' };
  await assert.rejects(
    plane.createTask({ projectId: 'p1', nome: 'X · y', severidade: 'Baixo', area: 'Mobile', especialista: 'Dados', prompt_tipo: 'Prompt 2 - Código', onde: 'a', corpo }),
    /Área "Mobile" não existe no projeto Sistema\. Opções: Código; Visual; Backend/);
});

test('createTask troca TAR-N pelo ID do Plane e cancela o card cujo corpo não foi gravado', async () => {
  env();
  const corpo = { problema: 'p', prompt: 'fecha TAR-N', criterios: ['c1 TAR-N'], validacao: 'v' };
  const base = { projectId: 'p1', nome: 'X · y', severidade: 'Médio', area: 'Código', especialista: 'QA', prompt_tipo: 'Prompt 2 - Código', onde: 'a.js', corpo };

  const chamadas = [];
  const fetchFake = (patchFalha) => async (url, opt) => {
    const body = opt.body && JSON.parse(opt.body);
    chamadas.push({ url, method: opt.method, body });
    if (opt.method === 'GET' && url.includes('/states/')) return resp(200, { results: [{ id: 'todo', group: 'unstarted' }, { id: 'cancel', group: 'cancelled' }] });
    if (opt.method === 'GET' && url.includes('/labels/')) return resp(200, { results: [{ id: 'l1', name: 'Área: Código' }, { id: 'l2', name: 'Esp: QA' }, { id: 'l3', name: 'Prompt: Prompt 2 - Código' }] });
    if (opt.method === 'GET') return resp(200, { results: [{ id: 'p1', name: 'Sistema', identifier: 'APP' }] });
    if (opt.method === 'POST') return resp(200, { id: 'i9', sequence_id: 12 });
    return patchFalha && body?.description_html?.includes('Problema') ? resp(400, { error: 'corpo inválido' }) : resp(200, {});
  };

  plane.setFetch(fetchFake(false));
  const r = await plane.createTask(base);
  assert.equal(r.tar, 'APP-12');
  assert.equal(r.url, 'https://plane.exemplo.org/ws/projects/p1/issues/i9');
  const criado = chamadas.find((c) => c.method === 'POST');
  assert.equal(criado.body.state, 'todo');
  assert.equal(criado.body.priority, 'medium');
  assert.deepEqual(criado.body.labels, ['l1', 'l2', 'l3']);
  const corpoGravado = chamadas.filter((c) => c.method === 'PATCH').at(-1).body.description_html;
  assert.equal(plane.lePrompt(corpoGravado), 'fecha APP-12');
  assert.deepEqual(plane.parseCriterios(corpoGravado), [{ texto: 'c1 APP-12', feito: false }]);

  chamadas.length = 0;
  plane.setFetch(fetchFake(true));
  await assert.rejects(plane.createTask(base), /APP-12 foi para Cancelled/);
  assert.equal(chamadas.filter((c) => c.method === 'PATCH').at(-1).body.state, 'cancel');
});

test('createTask recusa nome repetido no projeto e informa o ID existente, sem criar nada', async () => {
  env();
  const metodos = [];
  plane.setFetch(async (url, opt) => {
    metodos.push(opt.method);
    if (/\/projects\/\?/.test(url)) return resp(200, { results: [{ id: 'p1', name: 'Sistema', identifier: 'APP' }] });
    return resp(200, { results: [{ id: 'i1', sequence_id: 3, name: 'X · Y', state: { group: 'unstarted' } }] });
  });
  await assert.rejects(
    plane.createTask({ projectId: 'p1', nome: 'x · y', onde: 'a', corpo: { problema: 'p', prompt: 'x', criterios: ['c'], validacao: 'v' } }),
    /Já existe o card APP-3/,
  );
  assert.ok(!metodos.includes('POST'), 'nada foi criado');
});

test('parseDeps ignora o que parece ID mas não é sigla de projeto do workspace', () => {
  const texto = 'Depende de: TPM-2, UTF-8 e SHA-256. Mais texto.';
  assert.deepEqual(plane.parseDeps(texto), ['TPM-2', 'UTF-8', 'SHA-256']);
  assert.deepEqual(plane.parseDeps(texto, new Set(['TPM', 'APP'])), ['TPM-2']);
});

test('closeTask valida antes de gravar e fecha numa escrita só', async () => {
  env();
  const chamadas = [];
  plane.setFetch(async (url, opt) => {
    chamadas.push({ url, method: opt.method, body: opt.body && JSON.parse(opt.body) });
    if (url.includes('/states/')) return resp(200, { results: [{ id: 'todo', group: 'unstarted' }, { id: 'doing', group: 'started' }, { id: 'done', group: 'completed' }] });
    return resp(200, { results: [{ id: 'p1', name: 'Sistema', identifier: 'APP' }] });
  });
  const html = plane.buildDescription({ problema: 'p', prompt: 'x', criterios: ['c1', 'c2', 'c3'], validacao: 'v' });
  const task = plane.shapeTask({ id: 'i1', sequence_id: 12, name: 'X', state: { group: 'started' }, description_html: html }, { id: 'p1', nome: 'Sistema', sigla: 'APP' });
  const crit = plane.parseCriterios(html);

  await assert.rejects(plane.closeTask(task, crit, { veredito: 'PARCIAL', oQueFalta: 'x' }), /criterios_atendidos/);
  await assert.rejects(plane.closeTask(task, crit, { veredito: 'PARCIAL', atendidos: [2, 7], oQueFalta: 'x' }), /Critério 7 não existe/);
  await assert.rejects(plane.closeTask(task, crit, { veredito: 'NAO_CONCLUIDA' }), /o_que_falta/);
  await assert.rejects(plane.closeTask(task, crit, { veredito: 'INVENTADO' }), /Veredito inválido/);
  assert.equal(chamadas.filter((c) => c.method === 'PATCH').length, 0, 'nada gravado quando a entrada é inválida');

  assert.equal(await plane.closeTask(task, crit, { veredito: 'PARCIAL', atendidos: [1, 2], oQueFalta: 'falta c3' }), 'Em andamento');
  const parcial = chamadas.filter((c) => c.method === 'PATCH');
  assert.equal(parcial.length, 1, 'critérios, nota e state vão no mesmo PATCH');
  assert.equal(parcial[0].body.state, 'doing');
  assert.deepEqual(plane.parseCriterios(parcial[0].body.description_html).map((c) => c.feito), [true, true, false]);
  assert.match(parcial[0].body.description_html, /O que falta \(\d{4}-\d{2}-\d{2}\)/);

  chamadas.length = 0;
  assert.equal(await plane.closeTask(task, crit, { veredito: 'CONCLUIDA' }), 'Concluída');
  const fim = chamadas.filter((c) => c.method === 'PATCH');
  assert.equal(fim[0].body.state, 'done');
  assert.deepEqual(plane.parseCriterios(fim[0].body.description_html).map((c) => c.feito), [true, true, true]);
  assert.ok(!/O que falta/.test(fim[0].body.description_html), 'CONCLUIDA não grava nota');
});

test('o caminho /work-items/ cai para /issues/ em instância antiga', async () => {
  env();
  const vistos = [];
  plane.setFetch(async (url, opt) => {
    vistos.push(url);
    if (url.includes('/work-items/')) return resp(404, { error: 'não existe' });
    if (opt.method === 'GET' && !url.includes('/issues/')) return resp(200, { results: [{ id: 'p1', name: 'Sis', identifier: 'APP' }] });
    return resp(200, { results: [{ id: 'i1', sequence_id: 12, name: 'X', state: { group: 'unstarted' } }] });
  });
  const tasks = await plane.tasksOfProject('p1');
  assert.equal(tasks[0].tar, 'APP-12');
  assert.ok(vistos.some((u) => u.includes('/work-items/')) && vistos.some((u) => u.includes('/issues/')));
  vistos.length = 0;
  await plane.tasksOfProject('p1');
  assert.ok(!vistos.some((u) => u.includes('/work-items/')), 'o caminho descoberto fica em cache');
});

test('findTask resolve a sigla e recusa ID de projeto desconhecido', async () => {
  env();
  plane.setFetch(async (url, opt) => {
    if (opt.method === 'GET' && !url.includes('/issues/') && !url.includes('/work-items/')) {
      return resp(200, { results: [{ id: 'p1', name: 'Sistema', identifier: 'APP' }] });
    }
    return resp(200, { results: [{ id: 'i1', sequence_id: 12, name: 'X · y', state: { group: 'unstarted' } }] });
  });
  const t = await plane.findTask('APP-12');
  assert.equal(t.tar, 'APP-12');
  assert.equal(t.status, 'A fazer');
  await assert.rejects(plane.findTask('ZZZ-1'), /Nenhum projeto com a sigla "ZZZ"/);
  await assert.rejects(plane.findTask('APP-999'), /APP-999 não encontrado/);
});

test('resolveProject aceita sigla, nome parcial e recusa ambiguidade', async () => {
  env();
  plane.setFetch(async () => resp(200, { results: [
    { id: 'p1', name: 'Pagamentos IAAMO', identifier: 'PAG' },
    { id: 'p2', name: 'Pagamentos Legado', identifier: 'PGL' },
    { id: 'p3', name: 'Site', identifier: 'SIT' },
  ] }));
  assert.equal((await plane.resolveProject('PAG')).id, 'p1');
  assert.equal((await plane.resolveProject('site')).id, 'p3');
  assert.equal((await plane.resolveProject('p2')).id, 'p2');
  await assert.rejects(plane.resolveProject('Pagamentos'), /Mais de um projeto/);
  await assert.rejects(plane.resolveProject('nada'), /não encontrado. Existentes/);
});

test('baseUrl e workspace exigem configuração (sem instância fixa no código)', () => {
  env();
  delete process.env.PLANE_BASE_URL;
  assert.throws(() => plane.baseUrl(), /PLANE_BASE_URL/);
  process.env.PLANE_BASE_URL = 'https://plane.exemplo.org/';
  assert.equal(plane.baseUrl(), 'https://plane.exemplo.org', 'tira a barra final');
  // A chave viaja no cabeçalho: http só vale em localhost, e nada de URL inválida.
  process.env.PLANE_BASE_URL = 'http://plane.exemplo.org';
  assert.throws(() => plane.baseUrl(), /https/, 'recusa http fora de localhost');
  process.env.PLANE_BASE_URL = 'http://localhost:8080';
  assert.equal(plane.baseUrl(), 'http://localhost:8080', 'aceita http em localhost');
  process.env.PLANE_BASE_URL = 'plane.exemplo.org';
  assert.throws(() => plane.baseUrl(), /URL válida/);
  process.env.PLANE_BASE_URL = 'https://plane.exemplo.org';
  delete process.env.PLANE_WORKSPACE;
  assert.throws(() => plane.workspace(), /PLANE_WORKSPACE/);
  delete process.env.PLANE_API_KEY;
  process.env.PLANE_WORKSPACE = 'ws';
  plane.setFetch(async () => resp(200, {}));
  return assert.rejects(plane.listProjects(), /PLANE_API_KEY/);
});

test('casarProjeto liga o repositório ao projeto dele e recusa o que não é dele', () => {
  const P = [
    { nome: 'iaamo', sigla: 'IAAMO', descricao: 'Status: Em análise\nOrigem: D:\\Projetos - IA\\iaamo' },
    { nome: 'Pagamentos', sigla: 'PAG', descricao: 'Origem: github.com/org/pagamentos-api' },
    { nome: 'Loja', sigla: 'LOJA', descricao: '' },
  ];
  assert.equal(plane.casarProjeto(P, { sigla: 'pag', pasta: 'x' }).projeto.sigla, 'PAG');
  assert.equal(plane.casarProjeto(P, { pasta: 'iaamo' }).como, 'campo Origem do projeto');
  assert.equal(plane.casarProjeto(P, { pasta: 'api-nova', remote: 'git@github.com:org/pagamentos-api.git' }).projeto.sigla, 'PAG');
  assert.equal(plane.casarProjeto(P, { pasta: 'loja' }).como, 'nome ou sigla igual ao da pasta');
  assert.throws(() => plane.casarProjeto(P, { sigla: 'ZZZ', pasta: 'x' }), /sigla "ZZZ", que não existe/);
  assert.throws(() => plane.casarProjeto(P, { pasta: 'tarefas-projetos-claude-code' }), /Não crie o card em outro projeto/);
  assert.throws(() => plane.casarProjeto([...P, { nome: 'iaamo 2', sigla: 'IA2', descricao: 'Origem: iaamo' }], { pasta: 'iaamo' }), /Mais de um projeto/);
});

test('casarProjeto casa por segmento inteiro, não por pedaço do nome', () => {
  const nenhum = /Não crie o card em outro projeto/;
  const pag = [{ nome: 'Pagamentos', sigla: 'PAG', descricao: 'Origem: D:\\sistemas\\payments (github.com/org/payments)' }];
  assert.throws(() => plane.casarProjeto(pag, { pasta: 'pay' }), nenhum);
  assert.throws(() => plane.casarProjeto([{ nome: 'Site', sigla: 'SIT', descricao: 'Origem: D:\\sites\\mapa-web' }], { pasta: 'map' }), nenhum);
  assert.throws(() => plane.casarProjeto(pag, { pasta: 'x', remote: 'git@github.com:org/pay.git' }), nenhum);
  assert.equal(plane.casarProjeto(pag, { pasta: 'payments' }).projeto.sigla, 'PAG');

  const tpm = [{ nome: 'Tarefas Projetos MCP', sigla: 'TPM', descricao: 'Status: Em análise\nOrigem: D:\\Projetos - IA\\tarefas-projetos-claude-code (github.com/adilsonpvh-ai/tarefas-projetos-claude-code)' }];
  const casa = (args) => plane.casarProjeto(tpm, args);
  assert.equal(casa({ pasta: 'tarefas-projetos-claude-code' }).como, 'campo Origem do projeto'); // caminho do Windows com espaços
  assert.equal(casa({ pasta: 'outra', remote: 'https://github.com/adilsonpvh-ai/tarefas-projetos-claude-code.git' }).projeto.sigla, 'TPM');
  assert.equal(casa({ pasta: 'outra', remote: 'git@github.com:AdilsonPVH-ai/tarefas-projetos-claude-code' }).projeto.sigla, 'TPM');
  assert.throws(() => casa({ pasta: 'tarefas-projetos' }), nenhum);
});

// Projetos "OLD" (já no cache) e "NEW" (criado na interface depois): a 1ª listagem só traz o velho.
function fetchComProjetoTardio() {
  env();
  const c = { listagens: 0 };
  const velho = { id: 'p1', name: 'Velho', identifier: 'OLD' };
  const novo = { id: 'p2', name: 'Novo', identifier: 'NEW' };
  plane.setFetch(async (url) => {
    if (/\/projects\/\?/.test(url)) { c.listagens++; return resp(200, { results: c.listagens === 1 ? [velho] : [velho, novo] }); }
    return resp(200, { results: [{ id: 'i1', sequence_id: 1, name: 'X', state: { group: 'unstarted' } }] });
  });
  return c;
}

test('projeto criado depois da primeira listagem é achado; um que não existe custa no máximo 2 listagens', async () => {
  for (const achar of [() => plane.resolveProject('NEW'), () => plane.projectById('p2'), () => plane.findTask('NEW-1')]) {
    const c = fetchComProjetoTardio();
    await plane.listProjects(); // cache só com o projeto velho
    assert.ok(await achar());
    assert.equal(c.listagens, 2);
  }
  const c = fetchComProjetoTardio();
  await plane.listProjects();
  await assert.rejects(plane.resolveProject('nada'), /Projeto "nada" não encontrado/);
  assert.equal(c.listagens, 2, 'cache velho: relê uma vez e falha com o mesmo erro de sempre');
  const f = fetchComProjetoTardio();
  await assert.rejects(plane.findTask('ZZZ-1'), /Nenhum projeto com a sigla "ZZZ"/);
  assert.equal(f.listagens, 1, 'lista recém-lida não é relida');
});

// states[i] é o que a i-ésima leitura de states devolve (a última se repete); recusa decide qual PATCH o Plane recusa.
function fetchComStates(states, recusa) {
  env();
  const c = { leituras: 0, patches: [] };
  plane.setFetch(async (url, opt) => {
    if (url.includes('/states/')) return resp(200, { results: states[Math.min(c.leituras++, states.length - 1)] });
    if (opt.method === 'PATCH') { const body = JSON.parse(opt.body); c.patches.push(body); return recusa(body); }
    return resp(200, { results: [] });
  });
  return c;
}
const tarefaAndando = () => plane.shapeTask({ id: 'i1', sequence_id: 5, name: 'X', state: { group: 'unstarted' },
  description_html: plane.buildDescription({ problema: 'p', prompt: 'x', criterios: ['c1'], validacao: 'v' }) }, { id: 'p1', nome: 'S', sigla: 'APP' });
const emAndamento = (id) => [{ id, group: 'started' }];

test('setStatus e closeTask se recuperam de state trocado, com uma repetição só', async () => {
  const stateTrocado = (body) => (body.state === 'velho' ? resp(400, { error: 'State not found' }) : resp(200, {}));

  let c = fetchComStates([emAndamento('velho'), emAndamento('novo')], stateTrocado);
  await plane.setStatus(tarefaAndando(), 'Em andamento');
  assert.deepEqual(c.patches.map((p) => p.state), ['velho', 'novo']);
  assert.equal(c.leituras, 2);

  c = fetchComStates([emAndamento('velho'), emAndamento('novo')], stateTrocado);
  const t = tarefaAndando();
  await plane.closeTask(t, plane.parseCriterios(t.item.description_html), { veredito: 'PARCIAL', atendidos: [1], oQueFalta: 'x' });
  assert.deepEqual(c.patches.map((p) => p.state), ['velho', 'novo']);
  assert.ok(c.patches.every((p) => p.description_html), 'a repetição leva a mesma descrição');

  c = fetchComStates([emAndamento('velho')], () => resp(400, { error: 'outro motivo' }));
  await assert.rejects(plane.setStatus(tarefaAndando(), 'Em andamento'), /Plane 400: outro motivo/);
  assert.equal(c.patches.length, 1, 'mesmo state depois de reler: não repete');

  c = fetchComStates([emAndamento('velho')], () => resp(500, { error: 'caiu' }));
  await assert.rejects(plane.setStatus(tarefaAndando(), 'Em andamento'), /Plane 500/);
  assert.deepEqual([c.patches.length, c.leituras], [1, 1], 'outros erros não relêem nem repetem');
});

test('resolveProject prefere o nome exato a nomes que o contêm', async () => {
  env();
  plane.setFetch(async () => resp(200, { results: [
    { id: 'p1', name: 'Pagamentos', identifier: 'PAG' }, { id: 'p2', name: 'Pagamentos Legado', identifier: 'PGL' },
  ] }));
  assert.equal((await plane.resolveProject('pagamentos')).id, 'p1');
  assert.equal((await plane.resolveProject('Legado')).id, 'p2');
});

test('parseTar não é guloso com a sigla', () => {
  assert.deepEqual(plane.parseTar('A12'), { sigla: 'A', numero: 12 });
  assert.deepEqual(plane.parseTar('APP-12'), { sigla: 'APP', numero: 12 });
  assert.deepEqual(plane.parseTar('app 12'), { sigla: 'APP', numero: 12 });
  assert.deepEqual(plane.parseTar('A1-2'), { sigla: 'A1', numero: 2 });
});

test('call recusa 200 sem JSON e aceita 204 vazio', async () => {
  env();
  plane.setFetch(async () => ({ ok: true, status: 200, headers: new Headers(), text: async () => '<html>login</html>' }));
  await assert.rejects(plane.listProjects(), /não é JSON.*<html>login/);
  plane.setFetch(async () => ({ ok: true, status: 204, headers: new Headers(), text: async () => '' }));
  assert.deepEqual(await plane.listProjects(), []);
});

test('htmlParaTexto mantém a quebra de linha do br', () => {
  assert.equal(plane.htmlParaTexto('<p>a<br>b<br/>c</p><p>d</p>'), 'a\nb\nc\nd');
});

test('createProject grava a descrição no padrão e não duplica nome nem sigla', async () => {
  env();
  const posts = [];
  plane.setFetch(async (url, opt) => {
    if (opt.method === 'POST') { posts.push(JSON.parse(opt.body)); return resp(201, { id: 'n1', name: 'Loja', identifier: 'LOJA' }); }
    return resp(200, { results: [{ id: 'p1', name: 'iaamo', identifier: 'IAAMO', description: '' }] });
  });
  const r = await plane.createProject({ nome: 'Loja', sigla: 'loja', origem: 'D:\\Projetos\\loja', stack: 'Node', hoje: '2026-12-21' });
  assert.equal(r.sigla, 'LOJA');
  assert.equal(posts[0].identifier, 'LOJA');
  assert.equal(plane.statusDaDescricao(posts[0].description), 'Em análise');
  assert.match(posts[0].description, /^Origem: D:\\Projetos\\loja$/m);
  assert.ok(!posts[0].description.includes('Ferramenta de destino'));
  await assert.rejects(plane.createProject({ nome: 'Outro', sigla: 'iaamo', origem: 'x' }), /Já existe o projeto iaamo/);
  await assert.rejects(plane.createProject({ nome: 'IAAMO', sigla: 'NOVO', origem: 'x' }), /Já existe o projeto iaamo/);
  await assert.rejects(plane.createProject({ nome: 'X', sigla: '1X', origem: 'x' }), /Sigla inválida/);
  assert.equal(posts.filter((p) => p.identifier).length, 1, 'só o primeiro projeto chegou ao Plane');
  assert.equal(posts.filter((p) => p.group).length, 5, 'e os 5 states do projeto novo');
});

// ---------- prompt lido do HTML que o editor do Plane reescreve (TPM-1) ----------
const fixture = (nome) => readFileSync(new URL(`./fixtures/${nome}`, import.meta.url), 'utf8');

test('lePrompt reconstrói o prompt que o editor do Plane cortou na linha em branco (fixture real do Plane, card de teste)', () => {
  const prompt = plane.lePrompt(fixture('plane-prompt-cortado.html'));
  const linhas = prompt.split('\n');
  assert.equal(linhas[0], '# ETAPA TESTE · Card de teste da gravação no Plane');
  assert.equal(linhas[1], 'Depende de: nenhuma');
  for (const sec of plane.SECOES_PROMPT) assert.ok(prompt.includes(sec), `falta ${sec}`);
  assert.ok(linhas.includes('# SKILLS E MCP (use se estiverem disponíveis)'), 'título h1 volta como "# TÍTULO"');
  assert.ok(linhas.includes('Sistema: exemplo. Card criado para validar o MCP tarefas-projetos no Plane.'), '<br> separa linhas');
  assert.ok(linhas.includes('Preservar: tudo; nenhum arquivo deve ser alterado.'));
  assert.ok(linhas.includes('1. Não há edição nesta etapa.'), 'lista numerada');
  assert.ok(linhas.includes('- [ ] A descrição mostra todas as seções, até a linha final "FIM DO PROMPT DE TESTE"'), 'lista de marcar do prompt');
  assert.ok(linhas.includes('- APP-8 OK: todos os critérios de aceite cumpridos e os testes rodaram e passaram.'), 'lista com marcadores');
  assert.equal(linhas.at(-1), 'FIM DO PROMPT DE TESTE');
  assert.ok(!prompt.includes('<code') && !prompt.includes('Os critérios aparecem'), 'nada de marcas nem do bloco de critérios do card');
});

test('readBody marca prompt incompleto, e orientacao acha a seção SKILLS E MCP no prompt reconstruído', () => {
  const completo = plane.readBody({ item: { description_html: fixture('plane-prompt-cortado.html') } });
  assert.equal(completo.promptCompleto, true);
  assert.equal(orientacao({ tar: 'X-1', nome: 'a · b', ia_recomendada: 'Sonnet 5.6 · Low' }, completo.prompt).skills_e_mcp.length, 0);
  const cortado = '<h2>Prompt</h2><pre><code># ETAPA X\nDepende de: nenhuma\n</code></pre><h2>Critérios de aceite</h2><ul><li>a</li></ul>';
  const parcial = plane.readBody({ item: { description_html: cortado } });
  assert.equal(parcial.prompt, '# ETAPA X\nDepende de: nenhuma');
  assert.equal(parcial.promptCompleto, false);
});

test('lePrompt devolve o prompt gravado sem linhas em branco (o editor do Plane corta o <pre> nelas), com < e > escapados e lidos de volta', () => {
  const prompt = ['# PAPEL', 'a', '', '# CONTEXTO', 'b < c', '', '# OBJETIVO', 'd'].join('\n');
  const html = plane.buildDescription({ problema: 'p', prompt, criterios: ['c'], validacao: 'v' });
  assert.ok(html.includes('b &lt; c'));
  assert.equal(plane.lePrompt(html), '# PAPEL\na\n# CONTEXTO\nb < c\n# OBJETIVO\nd');
  assert.equal(plane.lePrompt('<p>sem prompt</p>'), null);
});

test('lePrompt sobre o card com linhas em branco salvo no editor (TPM-11 real) devolve o prompt todo, sem as linhas em branco', () => {
  const html = fixture('plane-tpm11-salvo-no-editor.html');
  assert.deepEqual(plane.lePrompt(html).split('\n'), [
    '# ETAPA TESTE · Linhas em branco no prompt', 'Depende de: nenhuma',
    '# PAPEL', 'Especialista sênior em QA. Este card é só um teste; não altere nada.',
    '# CONTEXTO', 'Sistema: tarefas-projetos. Card criado para o TPM-1.', 'Preservar: tudo.',
    '# OBJETIVO', 'Ver se o editor do Plane corta o bloco do prompt na linha em branco.',
    '# TAREFAS (na ordem)', '1. Nenhuma. Apenas responda que leu o card.', '2. Segunda linha de lista para testar numeração.',
    '# ESCOPO E PARADA', 'Pode alterar: nada.', 'Não toque: nenhum arquivo.',
    '# CRITÉRIOS DE ACEITE', '- [x] A descrição mostra todas as seções até a linha final FIM DO TESTE', // o checkbox foi marcado na interface
    '# VALIDAÇÃO', 'Abrir o card e comparar com o enviado.',
    '# COMMITS', 'Neste teste não há commit. Se houvesse: TPM-11 descrição e fecha TPM-11.',
    '# AVISO NO CHAT', 'Sua última mensagem deve começar com TPM-11 OK ou TPM-11 COM PENDÊNCIA.', 'FIM DO TESTE',
  ]);
});

// ---------- ferramentas (tools.js), com o fetch do plane.js simulado ----------

const descricaoCard = () => plane.buildDescription({ problema: 'p', prompt: 'x', criterios: ['c1'], validacao: 'v' });

// Um projeto APP com os cards dados; devolve o que foi gravado (PATCH/POST).
function mundoApp(cards) {
  env();
  const gravados = [];
  plane.setFetch(async (url, opt) => {
    if (opt.method === 'PATCH' || opt.method === 'POST') { gravados.push({ method: opt.method, body: JSON.parse(opt.body) }); return resp(200, { id: 'novo', sequence_id: 99 }); }
    if (url.includes('/states/')) return resp(200, { results: [{ id: 'todo', group: 'unstarted' }, { id: 'doing', group: 'started' }, { id: 'done', group: 'completed' }, { id: 'cancel', group: 'cancelled' }] });
    if (/\/projects\/\?/.test(url)) return resp(200, { results: [{ id: 'p1', name: 'Sistema', identifier: 'APP', description: '' }] });
    return resp(200, { results: cards });
  });
  return gravados;
}
const card = (n, grupo, extra = {}) => ({ id: `i${n}`, sequence_id: n, name: `E${n} · x`, state: { group: grupo }, description_html: descricaoCard(), ...extra });

test('ferramentas: as 11 existem e criar_tarefa não tem mais o parâmetro prints', () => {
  assert.deepEqual(Object.keys(ferramentas).sort(), ['conferir_tarefa', 'criar_projeto', 'criar_tarefa', 'fechar_tarefa', 'iniciar_tarefa', 'ler_tarefa', 'listar_projetos', 'listar_tarefas', 'opcoes_projeto', 'projeto_do_repositorio', 'proxima_tarefa']);
  assert.ok(!('prints' in ferramentas.criar_tarefa.shape));
  assert.ok('reabrir' in ferramentas.fechar_tarefa.shape);
});

test('fechar_tarefa recusa card Concluída sem reabrir: true e não grava nada', async () => {
  const gravados = mundoApp([card(1, 'completed')]);
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'APP-1', veredito: 'NAO_CONCLUIDA', o_que_falta: 'x' }), /já está Concluída.*reabrir: true/);
  assert.equal(gravados.length, 0);
  assert.match(await ferramentas.fechar_tarefa.fn({ tar: 'APP-1', veredito: 'NAO_CONCLUIDA', o_que_falta: 'x', reabrir: true }), /APP-1 → A fazer/);
  assert.equal(gravados.length, 1);
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'APP-2', veredito: 'CONCLUIDA' }), /APP-2 não encontrado/);
});

test('criar_tarefa recusa nome repetido e informa o ID existente', async () => {
  const gravados = mundoApp([card(3, 'unstarted', { name: 'E3 · repetido' })]);
  const prompt = `${plane.SECOES_PROMPT.join('\n')}\n${'x'.repeat(200)}`;
  await assert.rejects(ferramentas.criar_tarefa.fn({
    projeto: 'APP', nome: 'e3 · REPETIDO', severidade: 'Baixo', area: 'Código', especialista: 'QA', prompt_tipo: 'Prompt 2 - Código', onde: 'a',
    problema: 'p', prompt, criterios: ['c'], validacao: 'v',
  }), /Já existe o card APP-3/);
  assert.equal(gravados.length, 0);
});

test('criar_tarefa deixa recriar o nome de um card Arquivada', async () => {
  const gravados = mundoApp([card(3, 'cancelled', { name: 'E3 · repetido' })]);
  const prompt = `${plane.SECOES_PROMPT.join('\n')}\n${'x'.repeat(200)}`;
  const r = await ferramentas.criar_tarefa.fn({ projeto: 'APP', nome: 'E3 · repetido', severidade: 'Baixo', area: 'Código', especialista: 'QA', prompt_tipo: 'Prompt 2 - Código', onde: 'a', problema: 'p', prompt, criterios: ['c'], validacao: 'v' });
  assert.equal(r.status, 'A fazer');
  assert.ok(gravados.some((g) => g.method === 'POST'));
});

test('ler_tarefa e proxima_tarefa ignoram dependência de sigla que não é de projeto do workspace', async () => {
  const html = plane.buildDescription({ problema: 'p', prompt: 'x', criterios: ['c1'], validacao: 'v', depende_de: 'UTF-8, SHA-256 e APP-1' });
  mundoApp([card(1, 'completed'), card(2, 'unstarted', { description_html: html })]);
  assert.deepEqual((await ferramentas.ler_tarefa.fn({ tar: 'APP-2' })).depende_de, ['APP-1']);
  const prox = await ferramentas.proxima_tarefa.fn({ projeto: 'APP' });
  assert.equal(prox.proxima.tar, 'APP-2');
  assert.deepEqual(prox.proxima.depende_de, ['APP-1']);
  assert.deepEqual(prox.proxima.dependencias_ignoradas, ['UTF-8', 'SHA-256']);
  assert.deepEqual((await ferramentas.ler_tarefa.fn({ tar: 'APP-2' })).dependencias_ignoradas, ['UTF-8', 'SHA-256']);
});

test('conferir_tarefa casa o ID inteiro (não WEBAPP-1 nem APP-12) e mantém o espaço inicial do git status', async () => {
  mundoApp([card(1, 'started')]);
  const repo = mkdtempSync(join(tmpdir(), 'tpm-git-'));
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  git('init', '-q');
  writeFileSync(join(repo, 'a.txt'), 'um');
  git('add', '.');
  for (const m of ['APP-1 certo', 'WEBAPP-1 outro sistema', 'APP-12 outro card', 'fecha APP-1']) git('commit', '-q', '--allow-empty', '-m', m);
  writeFileSync(join(repo, 'a.txt'), 'dois'); // modificado e não commitado: " M a.txt"
  const r = await ferramentas.conferir_tarefa.fn({ tar: 'APP-1', repo });
  assert.deepEqual(r.commits.map((c) => c.mensagem).sort(), ['APP-1 certo', 'fecha APP-1']);
  assert.equal(r.tem_commit_de_fechamento, true);
  assert.deepEqual(r.nao_commitado, [' M a.txt']);
});

test('projeto_do_repositorio lê "Plane: SIGLA" do CLAUDE.md (com ou sem marcador de lista)', async () => {
  mundoApp([]);
  for (const linha of ['Plane: APP', '- Plane: APP', '* Plane: app']) {
    const repo = mkdtempSync(join(tmpdir(), 'tpm-md-'));
    writeFileSync(join(repo, 'CLAUDE.md'), `# x\n${linha}\n`);
    assert.equal((await ferramentas.projeto_do_repositorio.fn({ repo })).sigla, 'APP');
  }
});

test('a versão é uma só: package.json = plugin.json, e o servidor não a repete no código', () => {
  const ler = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')).version;
  assert.equal(ler('../.claude-plugin/plugin.json'), ler('../package.json'));
  assert.equal(VERSAO, ler('../package.json'));
  assert.doesNotMatch(readFileSync(new URL('./server.js', import.meta.url), 'utf8'), /version: '\d/, 'versão fixa no server.js');
});

test('workspace e baseUrl aparados: o link do card não sai com barra dupla', async () => {
  env();
  process.env.PLANE_BASE_URL = ' https://plane.exemplo.org// ';
  process.env.PLANE_WORKSPACE = ' /ws/ ';
  assert.equal(plane.workspace(), 'ws');
  assert.equal(plane.baseUrl(), 'https://plane.exemplo.org');
  plane.setFetch(async (url, opt) => {
    if (opt.method === 'POST') return resp(200, { id: 'p9', name: 'Novo', identifier: 'NOV' });
    return resp(200, { results: [] });
  });
  const r = await plane.createProject({ nome: 'Novo', sigla: 'NOV', origem: 'x' });
  assert.equal(r.url, 'https://plane.exemplo.org/ws/projects/p9/issues/');
  env();
});

test('buildDescription não grava linha em branco no prompt (o editor do Plane cortaria o bloco ali)', () => {
  const html = plane.buildDescription({ prompt: '# PAPEL\nx\n\n# CONTEXTO\r\n  \ny', criterios: ['c'], problema: 'p', validacao: 'v' });
  const pre = html.match(/<pre><code>([\s\S]*?)<\/code><\/pre>/)[1];
  assert.equal(pre, '# PAPEL\nx\n# CONTEXTO\ny');
  assert.doesNotMatch(pre, /\n\s*\n/);
});

// Fake do Plane só para states: GET lista, POST acrescenta (e confere o corpo).
function statesFake(inicial, posts = []) {
  const lista = [...inicial];
  return async (url, opt) => {
    if (url.includes('/states/')) {
      if (opt.method === 'POST') {
        const b = JSON.parse(opt.body);
        assert.ok(b.name && b.group && /^#[0-9A-F]{6}$/i.test(b.color), 'corpo do state: name, group e color');
        posts.push(b);
        lista.push({ id: 's' + lista.length, ...b });
        return resp(200, lista.at(-1));
      }
      return resp(200, { results: lista });
    }
    if (opt.method === 'POST') return resp(200, { id: 'p9', name: 'Novo', identifier: 'NOV' });
    return resp(200, { results: [] });
  };
}
const PADRAO_DO_PLANE = [
  { id: 'a', name: 'Backlog', group: 'backlog' }, { id: 'b', name: 'Todo', group: 'unstarted', is_default: true },
  { id: 'c', name: 'In Progress', group: 'started' }, { id: 'd', name: 'Done', group: 'completed' }, { id: 'e', name: 'Cancelled', group: 'cancelled' },
];

test('ensureStates: projeto sem nenhum state cria os 5; rodar de novo não cria nada', async () => {
  env();
  const posts = [];
  plane.setFetch(statesFake([], posts));
  assert.deepEqual(await plane.ensureStates('p1'), ['A fazer', 'Em andamento', 'Concluída', 'Arquivada', 'Cancelada']);
  assert.deepEqual(posts.map((p) => p.group), ['unstarted', 'started', 'completed', 'cancelled', 'cancelled']);
  assert.deepEqual(await plane.ensureStates('p1'), []);
  assert.equal(posts.length, 5);
});

test('ensureStates: com os states padrão do Plane cria só os de nome que falta, sem renomear nem apagar', async () => {
  env();
  const posts = [];
  const metodos = [];
  const base = statesFake([...PADRAO_DO_PLANE, { id: 'f', name: 'em andamento', group: 'started' }], posts);
  plane.setFetch(async (url, opt) => { metodos.push(opt.method); return base(url, opt); });
  assert.deepEqual(await plane.ensureStates('p1'), ['A fazer', 'Concluída', 'Arquivada', 'Cancelada'], 'Em andamento já existe (outra caixa)');
  assert.deepEqual([...new Set(metodos)].sort(), ['GET', 'POST'], 'nenhum PATCH nem DELETE');
});

test('stateFor: status Arquivada usa o state Arquivada; a leitura do status continua por grupo', async () => {
  env();
  plane.setFetch(statesFake([...PADRAO_DO_PLANE, { id: 'x', name: 'Arquivada', group: 'cancelled' }]));
  assert.equal((await plane.stateFor('p1', 'Arquivada')).id, 'x');
  assert.equal((await plane.stateFor('p1', 'A fazer')).id, 'b', 'demais grupos seguem o state default');
});

test('stateFor: grupo ausente tenta criar os states antes de falhar', async () => {
  env();
  const posts = [];
  plane.setFetch(statesFake([{ id: 'b', name: 'Todo', group: 'unstarted', is_default: true }], posts));
  const s = await plane.stateFor('p1', 'Concluída');
  assert.equal(s.name, 'Concluída');
  assert.ok(posts.length > 0);
  // Plane recusa criar: o erro diz as duas coisas.
  plane.setFetch(async (url, opt) => (opt.method === 'POST' ? resp(403, { error: 'sem permissão' }) : resp(200, { results: [] })));
  await assert.rejects(plane.stateFor('p2', 'Concluída'), /nenhum state do grupo "completed".*falhou/);
});

test('createProject cria os states que faltam e informa os criados; falha nos states não perde o projeto', async () => {
  env();
  plane.setFetch(statesFake(PADRAO_DO_PLANE));
  const r = await plane.createProject({ nome: 'Novo', sigla: 'NOV', origem: 'x' });
  assert.equal(r.id, 'p9');
  assert.deepEqual(r.states_criados, ['A fazer', 'Em andamento', 'Concluída', 'Arquivada', 'Cancelada']);
  plane.setFetch(async (url, opt) => {
    if (url.includes('/states/')) return opt.method === 'POST' ? resp(403, { error: 'x' }) : resp(200, { results: [] });
    return opt.method === 'POST' ? resp(200, { id: 'p9', name: 'Novo', identifier: 'NOV' }) : resp(200, { results: [] });
  });
  const r2 = await plane.createProject({ nome: 'Novo', sigla: 'NOV', origem: 'x' });
  assert.equal(r2.id, 'p9');
  assert.match(r2.states_erro, /403/);
});

test('com escopo do repositório, nenhuma ferramenta lê nem grava card de outro projeto', async () => {
  env();
  const pasta = mkdtempSync(join(tmpdir(), 'escopo-'));
  writeFileSync(join(pasta, 'CLAUDE.md'), '- Plane: AAA\n');
  const antes = process.env.CLAUDE_PROJECT_DIR;
  process.env.CLAUDE_PROJECT_DIR = pasta;
  const chamadas = [];
  plane.setFetch(async (url, opt) => {
    chamadas.push(url);
    if (opt.method === 'GET' && !url.includes('/issues/') && !url.includes('/work-items/')) {
      return resp(200, { results: [{ id: 'a', name: 'Sistema A', identifier: 'AAA' }, { id: 'b', name: 'Sistema B', identifier: 'BBB' }] });
    }
    return resp(200, { results: [] });
  });
  try {
    await assert.rejects(ferramentas.listar_tarefas.fn({ projeto: 'BBB' }), /Esta sessão é do projeto Sistema A \(AAA\).*Sistema B/);
    await assert.rejects(ferramentas.proxima_tarefa.fn({ projeto: 'Sistema B' }), /não leio nem gravo card/);
    await assert.rejects(ferramentas.ler_tarefa.fn({ tar: 'BBB-1' }), /não leio nem gravo card/);
    await assert.rejects(ferramentas.iniciar_tarefa.fn({ tar: 'BBB-1' }), /não leio nem gravo card/);
    assert.ok(!chamadas.some((u) => u.includes('/b/') || u.includes('project_id=b')), 'não pode buscar card do outro projeto');
    assert.equal((await ferramentas.listar_tarefas.fn({ projeto: 'AAA' })).sigla, 'AAA');
  } finally {
    if (antes === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = antes;
  }
});
