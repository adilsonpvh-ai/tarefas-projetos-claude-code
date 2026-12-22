import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickNext, orientacao } from './queue.js';
import * as plane from './plane.js';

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

test('createTask recusa prints em vez de criar card sem a evidência', async () => {
  env();
  plane.setFetch(async () => resp(200, { results: [] }));
  await assert.rejects(
    plane.createTask({ projectId: 'p1', nome: 'X · y', onde: 'a', corpo: { problema: 'p', prompt: 'x', criterios: ['c'], validacao: 'v', prints: ['C:\\tela.png'] } }),
    /Anexar prints ainda não está disponível/,
  );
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
  assert.equal(posts.length, 1, 'só o primeiro chegou ao Plane');
});
