// Cópia no Plane contra um Plane de mentira em memória: nenhuma chamada sai da máquina.
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import * as cofre from './obsidian.js';
import * as plane from './plane.js';
import { ferramentas } from './tools.js';

const STATES = [['backlog', 'backlog', 'Backlog'], ['todo', 'unstarted', 'Todo'], ['doing', 'started', 'In Progress'], ['done', 'completed', 'Done'], ['cancel', 'cancelled', 'Cancelled']];

function planeFalso() {
  const db = { projects: [], seq: 0, chamadas: [], falhar: null };
  const resposta = (status, corpo) => ({ status, ok: status < 300, headers: { get: () => null }, text: async () => JSON.stringify(corpo) });
  const fetch = async (url, { method, body }) => {
    const [, path] = new URL(url).pathname.match(/\/api\/v1\/workspaces\/teste(\/.*)$/);
    const dados = body && JSON.parse(body);
    db.chamadas.push(`${method} ${path}`);
    if (db.falhar?.(method, path, dados)) return resposta(500, { error: 'quebrou' });
    if (path === '/projects/') {
      if (method === 'GET') return resposta(200, { results: db.projects });
      const p = { ...dados, id: `p${++db.seq}`, states: STATES.map(([id, group, name]) => ({ id, group, name })), labels: [], itens: [] };
      db.projects.push(p);
      return resposta(201, p);
    }
    const [, pid, tipo, id] = path.match(/^\/projects\/([^/]+)\/([^/]+)\/(?:([^/]+)\/)?$/);
    const p = db.projects.find((x) => x.id === pid);
    const lista = { states: p.states, labels: p.labels, 'work-items': p.itens }[tipo];
    if (method === 'GET') return resposta(200, { results: lista });
    if (method === 'PATCH') return resposta(200, Object.assign(lista.find((x) => x.id === id), dados));
    const novo = { id: `i${++db.seq}`, ...dados };
    lista.push(novo);
    return resposta(201, novo);
  };
  plane.setFetch(fetch);
  db.item = (ext) => db.projects[0].itens.find((i) => i.external_id === ext);
  db.estado = (ext) => db.item(ext)?.state;
  return db;
}

Object.assign(process.env, { PLANE_API_KEY: 'chave-de-teste', PLANE_BASE_URL: 'https://plane.exemplo.test', PLANE_WORKSPACE: 'teste' });

const PROMPT = `${cofre.SECOES_PROMPT.join('\n\n')}\ncard TAR-N`;
const parte = (tipo, onda, extra = {}) => ({ tipo, agente: tipo === 'TELA' ? 'antigravity' : 'claude', onda, branch: `feat/${tipo.toLowerCase()}`, contexto: 'c', objetivo: 'o', tarefas: ['t'], arquivos: [`${tipo}.ts`], criterios: ['ok'], validacao: 'npm test', ...extra });

async function cenario({ partes = [parte('API', 1), parte('TELA', 2)] } = {}) {
  process.env.OBSIDIAN_VAULT = mkdtempSync(join(tmpdir(), 'cofre-plane-'));
  const db = planeFalso();
  const p = await cofre.createProject({ nome: 'Sistema A', sigla: 'AAA', origem: 'D:\\x\\sistema-a' });
  const projeto = await cofre.projectById(p.id);
  const { tar } = await cofre.createTask({
    projectId: p.id, nome: 'E5 · login', severidade: 'Alto', onde: 'a.js', ia_recomendada: 'Sonnet 5.5 · High',
    corpo: { problema: 'p', prompt: PROMPT, criterios: ['c1'], validacao: 'v', orca: partes && { partes } },
  });
  const card = () => cofre.findTask(tar);
  return { db, projeto, tar, card };
}
const sincroniza = async (projeto) => assert.equal(await plane.sincronizar(projeto), '');

test('envio cria projeto, pai e partes no formato do Orca, e repetir não cria nada', async () => {
  const { db, projeto, tar } = await cenario();
  const r = await plane.enviar(projeto);
  assert.deepEqual(r.criados, [tar, `${tar}-API`, `${tar}-TELA`]);
  assert.equal(r.erros, undefined);
  const [pp] = db.projects;
  assert.equal(pp.external_id, 'AAA');
  assert.match(pp.description, /Origem: D:\\x\\sistema-a/);
  assert.ok(pp.states.some((s) => s.name === 'Em revisão' && s.group === 'started'));
  assert.equal(db.item(`${tar}-API`).name, 'Onda 01 · E5-API · login');
  assert.equal(db.item(`${tar}-API`).parent, db.item(tar).id);
  assert.deepEqual([db.estado(tar), db.estado(`${tar}-API`), db.estado(`${tar}-TELA`)], ['backlog', 'todo', 'backlog']);
  assert.deepEqual(pp.labels.map((l) => l.name), ['claude', 'antigravity']);
  assert.match(db.item(`${tar}-API`).description_html, /Sem commit, push ou PR/);
  const pre = db.item(tar).description_html.match(/<pre><code>([\s\S]*?)<\/code>/)[1];
  assert.doesNotMatch(pre, /\n\s*\n/);
  assert.match(pre, new RegExp(`card ${tar}`));

  const de_novo = await plane.enviar(projeto);
  assert.deepEqual(de_novo.criados, []);
  assert.equal(de_novo.ja_existiam, 3);
  assert.equal(pp.itens.length, 3);
});

test('o status do Plane manda, e as partes decidem o do card', async () => {
  const { db, projeto, tar, card } = await cenario();
  await plane.enviar(projeto);

  db.item(`${tar}-API`).state = 'doing';
  await sincroniza(projeto);
  assert.equal((await card()).status, 'Em andamento');

  for (const ext of [`${tar}-API`, `${tar}-TELA`]) db.item(ext).state = 'done';
  await sincroniza(projeto);
  assert.equal((await card()).status, 'Concluída');
  assert.equal(db.estado(tar), 'done');
  assert.match(cofre.fmLe((await card()).item.md).corpo, /## Status vindo do Plane/);
});

test('card fechado no cofre fecha pai e partes abertas, mesmo depois de uma falha no meio', async () => {
  const { db, projeto, tar, card } = await cenario();
  await plane.enviar(projeto);
  await sincroniza(projeto);
  const t = await card();
  await cofre.closeTask(t, cofre.readBody(t).criterios, { veredito: 'CONCLUIDA' });

  db.falhar = (metodo, path) => metodo === 'PATCH' && path.includes(db.item(`${tar}-TELA`).id);
  assert.match(await plane.sincronizar(projeto), /Não sincronizei com o Plane/);
  assert.equal((await card()).status, 'Concluída');

  db.falhar = null;
  await sincroniza(projeto);
  assert.deepEqual([db.estado(tar), db.estado(`${tar}-API`), db.estado(`${tar}-TELA`)], ['done', 'done', 'done']);

  // Parte reaberta depois disso fica como o usuário deixou.
  db.item(`${tar}-TELA`).state = 'todo';
  await sincroniza(projeto);
  assert.equal(db.estado(`${tar}-TELA`), 'todo');
});

test('reabrir no cofre não é desfeito por partes concluídas; fechar e reabrir no Plane valem', async () => {
  const { db, projeto, tar, card } = await cenario();
  await plane.enviar(projeto);
  for (const ext of [`${tar}-API`, `${tar}-TELA`]) db.item(ext).state = 'done';
  await sincroniza(projeto);

  const t = await card();
  await cofre.closeTask(t, cofre.readBody(t).criterios, { veredito: 'NAO_CONCLUIDA', oQueFalta: 'tudo' });
  await sincroniza(projeto);
  await sincroniza(projeto);
  assert.equal((await card()).status, 'A fazer');
  assert.equal(db.estado(tar), 'backlog');

  db.item(tar).state = 'done';
  await sincroniza(projeto);
  assert.equal((await card()).status, 'Concluída');

  db.item(tar).state = 'todo';
  await sincroniza(projeto);
  assert.equal((await card()).status, 'A fazer');
  assert.equal(db.estado(tar), 'todo');
});

test('item feito à mão, sem plane_status, não desfaz card mais adiantado no cofre', async () => {
  const { db, projeto, tar, card } = await cenario({ partes: null });
  db.projects.push({ id: 'mao', name: 'Outro nome', identifier: 'ZZZ', description: 'Origem: D:\\x\\sistema-a', states: STATES.map(([id, group, name]) => ({ id, group, name })), labels: [], itens: [{ id: 'm1', external_source: 'obsidian', external_id: tar, state: 'todo' }] });
  const t = await card();
  await cofre.closeTask(t, cofre.readBody(t).criterios, { veredito: 'CONCLUIDA' });
  await sincroniza(projeto);
  assert.equal((await card()).status, 'Concluída');
  assert.equal(db.estado(tar), 'done');
  assert.equal(db.projects.length, 1, 'casou pela Origem em vez de criar outro projeto');
});

test('envio pela metade não deixa o card ser fechado pela parte que chegou', async () => {
  const { db, projeto, tar, card } = await cenario();
  db.falhar = (metodo, path, dados) => metodo === 'POST' && dados?.external_id === `${tar}-TELA`;
  const r = await plane.enviar(projeto);
  assert.equal(r.erros.length, 1);
  db.falhar = null;
  db.item(`${tar}-API`).state = 'done';
  await sincroniza(projeto);
  assert.equal((await card()).status, 'Em andamento');
});

test('Plane fora do ar vira aviso, e item apagado lá não é recriado', async () => {
  const { db, projeto, tar, card } = await cenario({ partes: null });
  await plane.enviar(projeto);
  db.falhar = () => true;
  assert.match(await plane.sincronizar(projeto), /Plane 500/);
  assert.equal((await card()).status, 'A fazer');
  db.falhar = null;
  db.projects[0].itens.length = 0;
  const r = await plane.enviar(projeto);
  assert.deepEqual(r.sumiram_do_plane, [tar]);
  assert.equal(db.projects[0].itens.length, 0);
});

test('as partes guardadas no card não viram dependência nem aparecem no texto', async () => {
  const { card } = await cenario({ partes: [parte('API', 1, { contexto: 'Depende de: AAA-09' })] });
  const t = await card();
  const body = cofre.readBody(t);
  assert.doesNotMatch(body.texto, /Partes para o Orca/);
  assert.deepEqual(cofre.parseDeps(body.texto), []);
  assert.equal(cofre.orcaDoCard(t).partes[0].tipo, 'API');
  assert.deepEqual(body.criterios.map((c) => c.texto), ['c1']);
});

test('gravar plane_status não apaga edição feita depois da leitura do card', async () => {
  const { card } = await cenario({ partes: null });
  const t = await card();
  appendFileSync(t.item.arquivo, '\nanotação feita à mão\n');
  await cofre.gravaCampos(t, { plane_status: 'A fazer|A fazer' });
  assert.match(cofre.fmLe((await card()).item.md).corpo, /anotação feita à mão/);
});

test('chave com quebra de linha é recusada sem aparecer na mensagem', async () => {
  const { projeto } = await cenario();
  process.env.PLANE_API_KEY = 'segredo\nquebrado';
  const aviso = await plane.sincronizar(projeto);
  process.env.PLANE_API_KEY = 'chave-de-teste';
  assert.match(aviso, /caractere inválido/);
  assert.doesNotMatch(aviso, /segredo|quebrado/);
});

test('sub-item apagado no Plane não é recriado', async () => {
  const { db, projeto, tar } = await cenario();
  await plane.enviar(projeto);
  const itens = db.projects[0].itens;
  itens.splice(itens.indexOf(db.item(`${tar}-TELA`)), 1);
  const r = await plane.enviar(projeto);
  assert.deepEqual([r.criados, r.sumiram_do_plane], [[], [`${tar}-TELA`]]);
});

test('só card com onda entra na fila do Orca; sem onda espera no Backlog', async () => {
  const { db, projeto, tar } = await cenario({ partes: null });
  await plane.enviar(projeto);
  assert.equal(db.estado(tar), 'backlog');
});

test('sem https a chave não sai', async () => {
  const { projeto } = await cenario();
  process.env.PLANE_BASE_URL = 'http://plane.exemplo.test';
  assert.match(await plane.sincronizar(projeto), /https/);
  process.env.PLANE_BASE_URL = 'https://plane.exemplo.test';
});

// ---------- pelas ferramentas do MCP ----------

// Cofre novo com os projetos dados e a sessão numa pasta vinculada à sigla (ou sem projeto, com sigla nula).
async function sessao(sigla, projetos = ['AAA']) {
  process.env.OBSIDIAN_VAULT = mkdtempSync(join(tmpdir(), 'cofre-plane-'));
  const dir = mkdtempSync(join(tmpdir(), 'sessao-plane-'));
  if (sigla) writeFileSync(join(dir, 'CLAUDE.md'), `Obsidian: ${sigla}\n`);
  process.env.CLAUDE_PROJECT_DIR = dir;
  const db = planeFalso();
  for (const s of projetos) await cofre.createProject({ nome: `Sistema ${s}`, sigla: s, origem: `D:\\x\\sistema-${s.toLowerCase()}` });
  return db;
}
const card = (extra = {}) => ({ projeto: 'AAA', nome: 'E5 · login', severidade: 'Alto', area: 'Código', especialista: 'QA', prompt_tipo: 'Prompt 2 - Código', onde: 'a.js', ia_recomendada: 'Sonnet 5.5 · High', problema: 'p', prompt: `${PROMPT}\n${'x'.repeat(200)}`, criterios: ['c1'], validacao: 'v', ...extra });

test('criar_tarefa com partes copia para o Plane, e iniciar, ler e fechar acompanham', async () => {
  const db = await sessao('AAA');
  const r = await ferramentas.criar_tarefa.fn(card({ partes: [parte('API', 1), parte('TELA', 2)] }));
  assert.deepEqual(r.plane.criados, ['AAA-01', 'AAA-01-API', 'AAA-01-TELA']);

  await ferramentas.iniciar_tarefa.fn({ tar: 'AAA-01', aprovado: true });
  assert.equal(db.estado('AAA-01'), 'doing');

  for (const ext of ['AAA-01-API', 'AAA-01-TELA']) db.item(ext).state = 'done';
  const lido = await ferramentas.ler_tarefa.fn({ tar: 'AAA-01' });
  assert.equal(lido.status, 'Concluída');
  assert.equal(lido.aviso_plane, undefined);
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true }), /já está Concluída/);
});

test('card já em andamento no Plane não é iniciado de novo', async () => {
  const db = await sessao('AAA');
  await ferramentas.criar_tarefa.fn(card());
  db.item('AAA-01').state = 'doing';
  await assert.rejects(ferramentas.iniciar_tarefa.fn({ tar: 'AAA-01', aprovado: true }), /Em andamento/);
});

test('arquivo repetido na mesma onda e tipo repetido são recusados sem criar card', async () => {
  const db = await sessao('AAA');
  await ferramentas.criar_tarefa.fn(card({ partes: [parte('API', 1)] }));
  await assert.rejects(ferramentas.criar_tarefa.fn(card({ nome: 'E6 · outro', partes: [parte('API', 1)] })), /já é de AAA-01-API na onda 1/);
  await assert.rejects(ferramentas.criar_tarefa.fn(card({ nome: 'E7 · outro', partes: [parte('API', 2), parte('API', 3)] })), /tipo/);
  assert.equal((await ferramentas.listar_tarefas.fn({ projeto: 'AAA' })).total, 1);
  assert.equal(db.projects[0].itens.length, 2);
});

test('sessão sem projeto próprio não grava status vindo do Plane', async () => {
  const db = await sessao(null);
  await ferramentas.selecionar_projeto.fn({ projeto: 'AAA', confirmado: true });
  await ferramentas.criar_tarefa.fn(card());
  db.item('AAA-01').state = 'done';
  // Outro projeto selecionado: o AAA deixa de poder ser gravado.
  await cofre.createProject({ nome: 'Sistema B', sigla: 'BBB', origem: 'D:\\x\\sistema-b' });
  await ferramentas.selecionar_projeto.fn({ projeto: 'BBB', confirmado: true });
  const r = await ferramentas.listar_tarefas.fn({ projeto: 'AAA' });
  assert.match(r.aviso_plane, /não conferido/);
  assert.equal(r.tarefas[0].status, 'A fazer');
});

test('enviar_plane mostra a prévia, envia todos os projetos e só grava no da sessão', async () => {
  const db = await sessao('AAA', ['AAA', 'BBB']);
  for (const p of await cofre.listProjects()) {
    await cofre.createTask({ projectId: p.id, nome: 'E1 · um', severidade: 'Baixo', corpo: { problema: 'p', prompt: PROMPT, criterios: ['c'], validacao: 'v' } });
  }
  const previa = await ferramentas.enviar_plane.fn({});
  assert.equal(previa.enviado, false);
  assert.deepEqual(previa.projetos.map((p) => [p.sigla, p.abertos, p.projeto_no_plane]), [['AAA', 1, 'será criado'], ['BBB', 1, 'será criado']]);
  assert.equal(db.projects.length, 0);

  const r = await ferramentas.enviar_plane.fn({ confirmado: true });
  assert.deepEqual(r.projetos.flatMap((p) => p.criados), ['AAA-01', 'BBB-01']);
  const marca = async (tar) => cofre.fmLe((await cofre.findTask(tar)).item.md).fm.plane_status;
  assert.equal(await marca('AAA-01'), 'A fazer|A fazer');
  assert.equal(await marca('BBB-01'), undefined);
  await assert.rejects(ferramentas.enviar_plane.fn({ projeto: 'BBB' }), /Esta sessão é do projeto/);
});

test('sem a chave, nada vai para o Plane e enviar_plane explica', async () => {
  const db = await sessao('AAA');
  const chave = process.env.PLANE_API_KEY;
  process.env.PLANE_API_KEY = '${user_config.plane_api_key}';
  try {
    const r = await ferramentas.criar_tarefa.fn(card());
    assert.equal(r.plane, undefined);
    assert.match(r.aviso_plane, /falta PLANE_API_KEY/);
    await assert.rejects(ferramentas.enviar_plane.fn({}), /PLANE_API_KEY/);
    assert.equal(db.chamadas.length, 0);
  } finally { process.env.PLANE_API_KEY = chave; }
});

test('JSON das partes editado à mão com campo inválido não vai para o Plane', async () => {
  const { db, projeto, card } = await cenario();
  const { arquivo } = (await card()).item;
  writeFileSync(arquivo, readFileSync(arquivo, 'utf8').replace('"agente": "claude"', '"agente": "<img src=x onerror=alert(1)>"'));
  const r = await plane.enviar(projeto);
  assert.match(r.erros.join(), /AAA-01: .*partes\.0\.agente/);
  assert.doesNotMatch(JSON.stringify(db.projects), /<img/);
});
