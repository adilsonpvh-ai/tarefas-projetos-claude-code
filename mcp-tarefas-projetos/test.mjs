import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import fsp from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { pickNext, orientacao, parseIA, detectarCliente } from './queue.js';
import * as cofre from './obsidian.js';
import { ferramentas, definirCliente } from './tools.js';
import { VERSAO } from './versao.js';

// Nenhum teste pode alcançar um Plane de verdade, mesmo com a chave no ambiente de quem roda.
for (const k of ['PLANE_API_KEY', 'PLANE_BASE_URL', 'PLANE_WORKSPACE']) delete process.env[k];

// Iniciar exige sessão vinculada: na sessão vazia padrão, vincula ao projeto do card só para esta chamada.
const iniciar = async (args) => {
  if (!basename(process.env.CLAUDE_PROJECT_DIR ?? '').startsWith('sessao-vazia-')) return ferramentas.iniciar_tarefa.fn(args);
  const repo = mkdtempSync(join(tmpdir(), 'sessao-vinculada-'));
  writeFileSync(join(repo, 'CLAUDE.md'), `Obsidian: ${args.tar.split('-')[0]}\n`);
  return comSessao(repo, () => ferramentas.iniciar_tarefa.fn(args));
};
// Cofre temporário: cada teste aponta OBSIDIAN_VAULT para uma pasta nova e vazia e isola vars de cliente do ambiente host.
const novoCofre = () => {
  const d = mkdtempSync(join(tmpdir(), 'cofre-'));
  process.env.OBSIDIAN_VAULT = d;
  process.env.CLAUDE_PROJECT_DIR = mkdtempSync(join(tmpdir(), 'sessao-vazia-'));
  for (const k of ['TAREFAS_CLIENTE', 'ANTIGRAVITY_CLI', 'ANTIGRAVITY_AGENT', 'GEMINI_CLI', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'CODEX_CI', 'CLAUDECODE', 'PLANE_API_KEY', 'PLANE_BASE_URL', 'PLANE_WORKSPACE']) delete process.env[k];
  definirCliente(null);
  return d;
};
const PROMPT = `${cofre.SECOES_PROMPT.join('\n')}\n${'x'.repeat(200)}`;
const dadosCard = (o = {}) => ({ nome: 'E1 · primeiro', severidade: 'Baixo', area: 'Código', especialista: 'QA', prompt_tipo: 'Prompt 2 - Código', onde: 'a.js', ia_recomendada: 'Sonnet 5.5 · High', problema: 'p', prompt: PROMPT, criterios: ['c1', 'c2'], validacao: 'v', ...o });
const criaProjeto = (nome = 'Sistema A', sigla = 'AAA') => cofre.createProject({ nome, sigla, origem: 'D:\\x\\sistema-a' });
// Caminho do arquivo do card "SIGLA-NN - título.md", achado pelo ID.
// Acha o arquivo do card na raiz do projeto ou numa subpasta de status.
const arqDe = (dir, pasta, id) => {
  for (const sub of ['', 'A fazer', 'Em andamento', 'Concluída', 'Arquivada']) {
    const d = join(dir, pasta, sub);
    const f = existsSync(d) && readdirSync(d).find((x) => x.startsWith(`${id} - `));
    if (f) return join(d, f);
  }
  throw new Error(`card ${id} não achado`);
};
// As sessões de teste não têm projeto próprio: gravar exige selecionar o projeto antes.
const seleciona = (projeto) => ferramentas.selecionar_projeto.fn({ projeto, confirmado: true });
const criaCard = async (projeto, o) => { await seleciona(projeto); return ferramentas.criar_tarefa.fn({ projeto, ...dadosCard(o) }); };

test('MCP stdio: descobre ferramentas e consulta uma fila vazia no cofre temporário', async () => {
  const vault = mkdtempSync(join(tmpdir(), 'cofre-stdio-'));
  const cliente = new Client({ name: 'test', version: VERSAO });
  const transporte = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('./server.js', import.meta.url))],
    cwd: vault,
    env: { OBSIDIAN_VAULT: vault },
  });
  const opcoes = { timeout: 10_000 };
  try {
    await cliente.connect(transporte, opcoes);
    assert.deepEqual(cliente.getServerVersion(), { name: 'tarefas-projetos', version: VERSAO });
    const { tools } = await cliente.listTools({}, opcoes);
    assert.deepEqual(tools.map(({ name }) => name).sort(), Object.keys(ferramentas).sort());
    const projeto = join(vault, 'Projeto stdio');
    mkdirSync(projeto);
    writeFileSync(join(projeto, '_projeto.md'), '---\nsigla: STDIO\n---\n');
    const resultado = await cliente.callTool({ name: 'proxima_tarefa', arguments: { projeto: 'STDIO' } }, undefined, opcoes);
    assert.ok(!resultado.isError, JSON.stringify(resultado.content));
    const fila = JSON.parse(resultado.content[0].text);
    assert.equal(fila.projeto, 'Projeto stdio');
    assert.equal(fila.proxima, null);
    assert.equal(fila.progresso, '0 de 0');
  } finally {
    try {
      await transporte.close();
    } finally {
      rmSync(vault, { recursive: true, force: true });
    }
  }
});

test('parseDeps e parseTar leem o ID do card', () => {
  assert.deepEqual(cofre.parseDeps('Depende de: APP-14 e APP-15. Não muda o banco.\n# x\nDepende de: APP-14 (barra)'), ['APP-14', 'APP-15']);
  assert.deepEqual(cofre.parseDeps('Depende de: OUTRO-3'), ['OUTRO-3']);
  assert.deepEqual(cofre.parseDeps('Depende de: nenhuma'), []);
  assert.deepEqual(cofre.parseDeps('Depende de: UTF-8, SHA-256 e APP-1', new Set(['APP'])), ['APP-01']);
  assert.deepEqual(cofre.parseTar('app-216'), { sigla: 'APP', numero: 216 });
  assert.deepEqual(cofre.parseTar('A12'), { sigla: 'A', numero: 12 }); // não guloso
  assert.throws(() => cofre.parseTar('abc'), /SIGLA-N/);
  assert.throws(() => cofre.parseTar('216'), /SIGLA-N/);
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
  const r = pickNext([{ numero: 1, tar: 'APP-1', nome: '01 · A', status: 'A fazer' }], () => ['OUTRO-9']);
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

test('orientacao monta a ficha de aprovação com modelo, nível, resumo e pergunta final', () => {
  const prompt = '# OBJETIVO\nx\n\n# SKILLS E MCP (use se estiverem disponíveis)\n- Skill `ecc:security-review`: revisão.\n- MCP Playwright: validação.\nSe algum não estiver disponível, siga sem ele.\n\n# TAREFAS (na ordem)\n1. `a.js:10` — Problema: x. Correção: y.\n# ESCOPO E PARADA\nPode alterar: só a.js e testes.\nNão toque: a regra por CPF.\nMenor mudança possível.\nPare e pergunte se: faltar a coluna do IP.\n# CRITÉRIOS DE ACEITE\n- [ ] bloqueia por IP\n- [ ] teste passa\n# VALIDAÇÃO\nnpm test';
  const o = orientacao({ tar: 'APP-9', nome: 'E2 · tela de login', severidade: 'Médio', status: 'A fazer', ia_recomendada: 'Sonnet 5.5 · High' }, prompt, { texto: '# E2\n\n## Problema e impacto\n\nA checagem só conta por CPF.\n\nDepende de: nenhuma.\n\n## Prompt', deps: [] });
  assert.equal(o.apresentar, [
    'APP-9 (E2 · tela de login), severidade Médio, sem dependências.',
    'IA recomendada: Sonnet 5.5 · High · skill ecc:security-review · MCP Playwright. Esta sessão está em <MODELO ATUAL>. No Claude Code, ao responder ok a sessão passa para esse modelo e nível até o card fechar (se não passar: /model sonnet e /effort high). <DISPONIBILIDADE>',
    'Problema: A checagem só conta por CPF.',
    'O que o card pede:\n1. `a.js:10` — Problema: x. Correção: y.',
    'Escopo: só a.js e testes.',
    'Preservar: a regra por CPF.',
    'Para e pergunta se: faltar a coluna do IP.',
    'Critérios: bloqueia por IP; teste passa',
    'Posso marcar o card como Em andamento e começar?',
  ].join('\n'));
  assert.deepEqual([o.modelo, o.nivel, o.comandos_para_trocar], ['Sonnet 5.5', 'High', ['/model sonnet', '/effort high']]);
  assert.deepEqual(o.skills_e_mcp, ['Skill `ecc:security-review`: revisão.', 'MCP Playwright: validação.']);
  const sem = orientacao({ tar: 'APP-1', nome: 'Sem código', ia_recomendada: null }, '', { deps: ['APP-0'] });
  assert.match(sem.apresentar, /depende de APP-0\.\nIA recomendada: o card não tem modelo e nível válidos/);
  assert.equal(sem.modelo, null);
  assert.deepEqual(sem.comandos_para_trocar, []);
  assert.deepEqual(sem.skills_e_mcp, []);
});

test('parseIA exige modelo conhecido e nível válido', () => {
  assert.equal(parseIA('Opus 5.6 · XHigh').ok, true);
  assert.equal(parseIA('GPT-6.1 Sol · Medium').ok, true);
  assert.equal(parseIA('Gemini 4 Neon · High').ok, true);
  assert.equal(parseIA('Gemini 4 Carbon · Medium').ok, true);
  assert.equal(parseIA('Gemini 4 Hydrogen · Low').ok, true);
  assert.equal(parseIA('Gemini 2.5 Pro · High').ok, true);
  assert.equal(parseIA('Orchestrator (Neon) · High').cliente, 'antigravity');
  assert.equal(parseIA('Orchestrator (Carbon) · Medium').cliente, 'antigravity');
  assert.equal(parseIA('Orchestrator (Neon) · High', 'claude').texto, 'Opus 5.6 · High');
  assert.equal(parseIA('Orchestrator (Carbon) · Medium', 'claude').texto, 'Sonnet 5.5 · Medium');
  const codex = orientacao({ tar: 'APP-01', nome: 'Card Codex', ia_recomendada: 'GPT-6 · High' });
  assert.deepEqual(codex.comandos_para_trocar, ['/model']);
  assert.match(codex.apresentar, /seletor do Codex/);
  assert.doesNotMatch(codex.apresentar, /\/effort/);
  const agy = orientacao({ tar: 'APP-02', nome: 'Card Antigravity', ia_recomendada: 'Gemini 4 Neon · High' });
  assert.deepEqual(agy.comandos_para_trocar, ['/model']);
  assert.match(agy.apresentar, /seletor do Antigravity/);
  assert.doesNotMatch(agy.apresentar, /\/effort/);
  for (const v of ['Opus', 'Sonnet 5.5 · alto', 'GPT · High', 'Gemini · High', 'Orchestrator · High', 'Gemini 4 Neon · forte', 'Sonnet 5.5 · High | invalido', '', null]) assert.equal(parseIA(v).ok, false, String(v));
});

test('ia_recomendada multi-cliente e cards antigos exibem somente a recomendação do cliente atual', async () => {
  const multi = 'Sonnet 5.5 · High | GPT-6.2 Sol · High | Gemini 4 Neon · High';
  // Filtragem direta por cliente em parseIA e orientacao
  assert.equal(parseIA(multi, 'antigravity').texto, 'Gemini 4 Neon · High');
  assert.equal(parseIA(multi, 'claude').texto, 'Sonnet 5.5 · High');
  assert.equal(parseIA(multi, 'codex').texto, 'GPT-6.2 Sol · High');
  const fichaAgy = orientacao({ tar: 'APP-03', nome: 'Multi', ia_recomendada: multi }, '', { cliente: 'antigravity' });
  assert.match(fichaAgy.apresentar, /IA recomendada: Gemini 4 Neon · High\./);
  assert.doesNotMatch(fichaAgy.apresentar, /Sonnet|GPT/);
  assert.match(fichaAgy.apresentar, /seletor do Antigravity/);
  // Card antigo (só Claude) convertido automaticamente no Antigravity e no Codex
  assert.equal(parseIA('Haiku 5.5 · Low', 'antigravity').texto, 'Gemini 4 Hydrogen · Low');
  assert.equal(parseIA('Sonnet 5.5 · Medium', 'antigravity').texto, 'Gemini 4 Carbon · Medium');
  assert.equal(parseIA('Opus 5.6 · High', 'antigravity').texto, 'Gemini 4 Neon · High');
  assert.equal(parseIA('Sonnet 5.5 · High', 'codex').texto, 'GPT-6.2 Sol · High');
  const fichaLegado = orientacao({ tar: 'APP-04', nome: 'Legado', ia_recomendada: 'Sonnet 5.5 · High' }, '', { cliente: 'antigravity' });
  assert.match(fichaLegado.apresentar, /IA recomendada: Gemini 4 Carbon · High\./);
  assert.doesNotMatch(fichaLegado.apresentar, /Sonnet/);
  // Detecção de cliente: env explícita > clientInfo do handshake > env do host
  assert.equal(detectarCliente({ clientInfo: 'antigravity-cli', env: {} }), 'antigravity');
  assert.equal(detectarCliente({ clientInfo: { name: 'claude-code' }, env: {} }), 'claude');
  assert.equal(detectarCliente({ clientInfo: { name: 'codex-mcp-client' }, env: {} }), 'codex');
  assert.equal(detectarCliente({ clientInfo: 'claude-code', env: { TAREFAS_CLIENTE: 'antigravity' } }), 'antigravity');
  assert.equal(detectarCliente({ env: { CLAUDECODE: '1' } }), 'claude');
  // Ponta a ponta nas ferramentas: grava os 3 no cofre, mas cada cliente só vê o seu
  const dir = novoCofre();
  await criaProjeto();
  const { tar } = await criaCard('AAA', { ia_recomendada: multi });
  assert.match(readFileSync(arqDe(dir, 'Sistema A', tar), 'utf8'), /Sonnet 5\.5 · High \| GPT-6\.2 Sol · High \| Gemini 4 Neon · High/);
  try {
    definirCliente(() => 'antigravity-cli');
    const lidoAgy = await ferramentas.ler_tarefa.fn({ tar });
    assert.equal(lidoAgy.ia_recomendada, 'Gemini 4 Neon · High');
    assert.match(lidoAgy.antes_de_executar.apresentar, /IA recomendada: Gemini 4 Neon · High\./);
    assert.doesNotMatch(lidoAgy.antes_de_executar.apresentar, /Sonnet|GPT/);
    const proxAgy = await ferramentas.proxima_tarefa.fn({ projeto: 'AAA' });
    assert.equal(proxAgy.proxima.ia_recomendada, 'Gemini 4 Neon · High');
    assert.doesNotMatch(proxAgy.antes_de_executar.apresentar, /Sonnet|GPT/);
    definirCliente(() => 'claude-code');
    const lidoClaude = await ferramentas.ler_tarefa.fn({ tar });
    assert.equal(lidoClaude.ia_recomendada, 'Sonnet 5.5 · High');
    assert.equal(lidoClaude.antes_de_executar.modelo, 'Sonnet 5.5');
    assert.doesNotMatch(lidoClaude.antes_de_executar.apresentar, /Gemini|GPT/);
    const iniciado = await iniciar({ tar, aprovado: true });
    assert.equal(iniciado.ia_recomendada, 'Sonnet 5.5 · High');
  } finally {
    definirCliente(null);
  }
});

test('card do Antigravity usa GEMINI.md no escopo, fica bloqueado até aprovação e é iniciado no próprio projeto', async () => {
  novoCofre();
  const repo = process.env.CLAUDE_PROJECT_DIR;
  writeFileSync(join(repo, 'GEMINI.md'), '- Obsidian: AAA\n');
  await criaProjeto();
  await criaProjeto('Sistema B', 'BBB');
  const proj = await ferramentas.projeto_do_repositorio.fn({ repo });
  assert.equal(proj.sigla, 'AAA');
  assert.match(proj.achado_por, /GEMINI\.md/);
  const ia_recomendada = 'Gemini 4 Neon · High';
  const { tar } = await criaCard('AAA', { ia_recomendada });
  await assert.rejects(criaCard('BBB', { ia_recomendada }), /Esta sessão é do projeto/);
  assert.equal((await ferramentas.ler_tarefa.fn({ tar })).prompt, null);
  await assert.rejects(iniciar({ tar, aprovado: false }), /aprovado: true/);
  const iniciado = await iniciar({ tar, aprovado: true });
  assert.equal(iniciado.ia_recomendada, ia_recomendada);
  assert.equal(iniciado.status, 'Em andamento');
  assert.equal(iniciado.prompt, PROMPT);
  const errada = mkdtempSync(join(tmpdir(), 'sessao-gemini-errada-'));
  writeFileSync(join(errada, 'GEMINI.md'), 'Obsidian: ZZZ\n');
  await comSessao(errada, async () => {
    await assert.rejects(ferramentas.listar_tarefas.fn({ projeto: 'AAA' }), /GEMINI\.md.*ZZZ/);
  });
});

test('card do Codex é criado, fica bloqueado até aprovação e é iniciado no próprio projeto', async () => {
  novoCofre();
  const repo = process.env.CLAUDE_PROJECT_DIR;
  writeFileSync(join(repo, 'AGENTS.md'), 'Obsidian: AAA\n');
  await criaProjeto();
  await criaProjeto('Sistema B', 'BBB');
  const ia_recomendada = 'GPT-6 · High';
  const { tar } = await criaCard('AAA', { ia_recomendada });
  await assert.rejects(criaCard('BBB', { ia_recomendada }), /Esta sessão é do projeto/);
  assert.equal((await ferramentas.ler_tarefa.fn({ tar })).prompt, null);
  await assert.rejects(iniciar({ tar, aprovado: false }), /aprovado: true/);
  const iniciado = await iniciar({ tar, aprovado: true });
  assert.equal(iniciado.ia_recomendada, ia_recomendada);
  assert.equal(iniciado.status, 'Em andamento');
  assert.equal(iniciado.prompt, PROMPT);
});

test('criar_tarefa recusa IA recomendada ausente ou sem modelo e nível', async () => {
  novoCofre();
  await criaProjeto();
  await assert.rejects(criaCard('AAA', { ia_recomendada: undefined }), /IA recomendada inválida/);
  await assert.rejects(criaCard('AAA', { ia_recomendada: 'Sonnet 5.5' }), /IA recomendada inválida/);
});

test('iniciar_tarefa de card sem IA recomendada válida pede uma e a grava no card', async () => {
  const dir = novoCofre();
  await criaProjeto();
  const c = await criaCard('AAA');
  const arq = arqDe(dir, 'Sistema A', c.tar);
  writeFileSync(arq, readFileSync(arq, 'utf8').replace(/^ia_recomendada: .*\n/m, '')); // card legado
  await assert.rejects(iniciar({ tar: c.tar, aprovado: true }), /não tem IA recomendada válida/);
  await assert.rejects(iniciar({ tar: c.tar, aprovado: true, ia_recomendada: 'rápido' }), /IA recomendada inválida/);
  const r = await iniciar({ tar: c.tar, aprovado: true, ia_recomendada: 'Haiku 5.5 · Low' });
  assert.equal(r.ia_recomendada, 'Haiku 5.5 · Low');
  assert.match(readFileSync(arqDe(dir, 'Sistema A', c.tar), 'utf8'), /ia_recomendada: "Haiku 5\.5 · Low"/);
});

test('casarProjeto liga o repositório ao projeto dele e recusa o que não é dele', () => {
  const P = [
    { nome: 'iaamo', sigla: 'IAAMO', descricao: 'Status: Em análise\nOrigem: D:\\Projetos - IA\\iaamo' },
    { nome: 'Pagamentos', sigla: 'PAG', descricao: 'Origem: github.com/org/pagamentos-api' },
    { nome: 'Loja', sigla: 'LOJA', descricao: '' },
  ];
  assert.equal(cofre.casarProjeto(P, { sigla: 'pag', pasta: 'x' }).projeto.sigla, 'PAG');
  assert.equal(cofre.casarProjeto(P, { pasta: 'iaamo' }).como, 'campo Origem do projeto');
  assert.equal(cofre.casarProjeto(P, { pasta: 'api-nova', remote: 'git@github.com:org/pagamentos-api.git' }).projeto.sigla, 'PAG');
  assert.equal(cofre.casarProjeto(P, { pasta: 'loja' }).como, 'nome ou sigla igual ao da pasta');
  assert.throws(() => cofre.casarProjeto(P, { sigla: 'ZZZ', pasta: 'x' }), /sigla "ZZZ", que não existe/);
  assert.throws(() => cofre.casarProjeto(P, { pasta: 'tarefas-projetos-claude-code' }), /Não crie o card em outro projeto/);
  assert.throws(() => cofre.casarProjeto([...P, { nome: 'iaamo 2', sigla: 'IA2', descricao: 'Origem: iaamo' }], { pasta: 'iaamo' }), /Mais de um projeto/);
});

test('casarProjeto casa por segmento inteiro, não por pedaço do nome', () => {
  const nenhum = /Não crie o card em outro projeto/;
  const pag = [{ nome: 'Pagamentos', sigla: 'PAG', descricao: 'Origem: D:\\sistemas\\payments (github.com/org/payments)' }];
  assert.throws(() => cofre.casarProjeto(pag, { pasta: 'pay' }), nenhum);
  assert.throws(() => cofre.casarProjeto(pag, { pasta: 'x', remote: 'git@github.com:org/pay.git' }), nenhum);
  assert.equal(cofre.casarProjeto(pag, { pasta: 'payments' }).projeto.sigla, 'PAG');
  const tpm = [{ nome: 'Tarefas Projetos MCP', sigla: 'TPM', descricao: 'Origem: D:\\Projetos - IA\\tarefas-projetos-claude-code (github.com/adilsonpvh-ai/tarefas-projetos-claude-code)' }];
  assert.equal(cofre.casarProjeto(tpm, { pasta: 'tarefas-projetos-claude-code' }).como, 'campo Origem do projeto'); // caminho do Windows com espaços
  assert.equal(cofre.casarProjeto(tpm, { pasta: 'outra', remote: 'git@github.com:AdilsonPVH-ai/tarefas-projetos-claude-code' }).projeto.sigla, 'TPM');
  assert.throws(() => cofre.casarProjeto(tpm, { pasta: 'tarefas-projetos' }), nenhum);
});

test('frontmatter: ida e volta de texto com aspas, acento e número; aceita valor escrito à mão sem aspas', () => {
  const fm = { nome: 'E1 · "cita" ação', numero: 8, vazio: '' };
  const { fm: lido, corpo } = cofre.fmLe(`${cofre.fmEscreve(fm)}\n# corpo`);
  assert.deepEqual(lido, { nome: 'E1 · "cita" ação', numero: 8 });
  assert.equal(corpo.trim(), '# corpo');
  assert.equal(cofre.fmLe('---\nstatus: A fazer\n---\nx').fm.status, 'A fazer');
});

test('o prompt volta inteiro do arquivo, com linhas em branco, crases e "##" por dentro', () => {
  const prompt = '# PAPEL\nx\n\n# TAREFAS\n```js\nconst a = 1;\n```\n\n## não é título do card\n\nFIM';
  const corpo = cofre.buildBody({ nome: 'n', problema: 'p', prompt, criterios: ['a', 'b'], validacao: 'v' });
  assert.equal(cofre.lePrompt(corpo), prompt);
  assert.deepEqual(cofre.parseCriterios(corpo), [{ texto: 'a', feito: false }, { texto: 'b', feito: false }]);
  const marcado = cofre.trocaCriterios(corpo, [{ texto: 'a', feito: true }, { texto: 'b', feito: false }]);
  assert.deepEqual(cofre.parseCriterios(marcado).map((c) => c.feito), [true, false]);
  assert.equal(cofre.lePrompt(marcado), prompt);
  assert.match(marcado, /## Validação\n\nv/);
});

test('trocaCriterios e appendNote não mexem fora da seção', () => {
  const corpo = '# n\n\n## Critérios de aceite\n\n- [ ] a\n\n## Validação\n\nv\n';
  assert.equal(cofre.trocaCriterios(corpo, [{ texto: 'a', feito: true }]), '# n\n\n## Critérios de aceite\n\n- [x] a\n\n## Validação\n\nv\n');
  assert.equal(cofre.appendNote('x\n', 'O que falta (d)', '- um\ndois'), 'x\n\n## O que falta (d)\n\n- um\n- dois\n');
  assert.equal(cofre.trocaCriterios('## Critérios de aceite\n\n- [ ] a\n  nota à mão\n- [ ] b\n', [{ texto: 'a', feito: true }, { texto: 'b', feito: false }]), '## Critérios de aceite\n\n- [x] a\n  nota à mão\n- [ ] b\n');
  assert.equal(cofre.trocaCriterios('sem seção', [{ texto: 'a', feito: true }]), 'sem seção');
});

test('sem OBSIDIAN_VAULT válido usa o cofre aberto no Obsidian; sem nenhum, recusa', async () => {
  const app = mkdtempSync(join(tmpdir(), 'app-'));
  const antes = process.env.APPDATA;
  process.env.APPDATA = app;
  try {
    delete process.env.OBSIDIAN_VAULT;
    await assert.rejects(cofre.listProjects(), /Não achei cofre do Obsidian/);
    const a = mkdtempSync(join(tmpdir(), 'cofreA-'));
    const b = mkdtempSync(join(tmpdir(), 'cofreB-'));
    mkdirSync(join(app, 'obsidian'));
    writeFileSync(join(app, 'obsidian', 'obsidian.json'), JSON.stringify({ vaults: { x: { path: a, ts: 1 }, y: { path: b, ts: 2, open: true } } }));
    assert.equal(await cofre.vault(), b); // o aberto
    process.env.OBSIDIAN_VAULT = basename(a); // nome sem caminho: acha pelo nome
    assert.equal(await cofre.vault(), a);
    process.env.OBSIDIAN_VAULT = a; // caminho válido vale sempre
    assert.equal(await cofre.vault(), a);
    process.env.OBSIDIAN_VAULT = join(tmpdir(), 'cofre-que-nao-existe-xyz');
    assert.equal(await cofre.vault(), b);
  } finally { process.env.APPDATA = antes; }
});

test('createProject cria a pasta com o nome do projeto e o _projeto.md; não duplica nome nem sigla', async () => {
  const dir = novoCofre();
  const r = await cofre.createProject({ nome: 'Pagamentos IAAMO', sigla: 'pag', origem: 'D:\\x\\pag', stack: 'Node', ferramenta_destino: 'Claude Code', hoje: '2026-12-22' });
  assert.equal(r.sigla, 'PAG');
  const md = readFileSync(join(dir, 'Pagamentos IAAMO', '_projeto.md'), 'utf8');
  assert.match(md, /sigla: "PAG"/);
  assert.match(md, /status: "Em análise"/);
  const [p] = await cofre.listProjects();
  assert.equal(p.descricao, 'Status: Em análise\nOrigem: D:\\x\\pag\nStack: Node\nFerramenta de destino: Claude Code\nAnalisado em: 2026-12-22');
  await assert.rejects(cofre.createProject({ nome: 'outro', sigla: 'PAG', origem: 'x' }), /Já existe o projeto Pagamentos IAAMO/);
  await assert.rejects(cofre.createProject({ nome: 'pagamentos iaamo', sigla: 'XX', origem: 'x' }), /Já existe o projeto/);
  await assert.rejects(cofre.createProject({ nome: 'Z', sigla: '1A', origem: 'x' }), /Sigla inválida/);
  const ruim = await cofre.createProject({ nome: 'Site: A/B?', sigla: 'SAB', origem: 'x' });
  assert.equal(ruim.id, 'Site- A-B-');
  assert.ok(existsSync(join(dir, ruim.id, '_projeto.md')));
  assert.ok(existsSync(join(dir, 'Pagamentos IAAMO', 'PAG-00 - Diagnóstico.md')));
  assert.equal(cofre.nomeDePasta('.obsidian'), 'obsidian'); // não esconde a pasta nem cai em .git
  await assert.rejects(cofre.resolveProject(' '), /Informe o projeto/);
});

test('_projeto.md com sigla que não é sigla (../x) é ignorado: nada grava fora da pasta do projeto', async () => {
  const dir = novoCofre();
  await criaProjeto();
  mkdirSync(join(dir, 'Mau'));
  writeFileSync(join(dir, 'Mau', '_projeto.md'), '---\nnome: "Mau"\nsigla: "../x"\n---\n');
  assert.deepEqual((await cofre.listProjects()).map((p) => p.sigla), ['AAA']);
  await assert.rejects(cofre.resolveProject('Mau'), /não encontrado/);
});

test('resolveProject aceita sigla, nome parcial, prefere o nome exato e recusa ambiguidade', async () => {
  novoCofre();
  await criaProjeto('Loja', 'LOJ');
  await criaProjeto('Loja Velha', 'LVE');
  await criaProjeto('Banco A', 'BKA');
  await criaProjeto('Banco B', 'BKB');
  assert.equal((await cofre.resolveProject('loj')).sigla, 'LOJ');
  assert.equal((await cofre.resolveProject('Loja')).sigla, 'LOJ'); // exato vence "Loja Velha"
  assert.equal((await cofre.resolveProject('velha')).sigla, 'LVE');
  await assert.rejects(cofre.resolveProject('banco'), /Mais de um projeto/);
  await assert.rejects(cofre.resolveProject('nada'), /não encontrado\. Existentes: .*Loja \(LOJ\)/);
});

test('criar_tarefa grava SIGLA-N.md na pasta do projeto, troca TAR-N pelo ID e numera em sequência', async () => {
  const dir = novoCofre();
  await criaProjeto();
  const prompt = `${PROMPT}\nCommit: TAR-N descrição e fecha TAR-N`;
  const a = await criaCard('AAA', { prompt });
  const b = await criaCard('AAA', { nome: 'E2 · segundo' });
  assert.deepEqual([a.tar, b.tar], ['AAA-01', 'AAA-02']);
  assert.equal(a.status, 'A fazer');
  const md = readFileSync(arqDe(dir, 'Sistema A', 'AAA-01'), 'utf8');
  assert.match(md, /^---\nnome: "E1 · primeiro"\nstatus: "A fazer"\nseveridade: "Baixo"/);
  assert.match(md, /Commit: AAA-01 descrição e fecha AAA-01/);
  assert.doesNotMatch(md, /TAR-N/);
  const lido = await ferramentas.ler_tarefa.fn({ tar: 'AAA-01' });
  assert.equal(lido.prompt, null); // portão: card "A fazer" não entrega o prompt
  assert.match(lido.prompt_bloqueado, /iniciar_tarefa/);
  assert.deepEqual(lido.criterios, [{ texto: 'c1', feito: false }, { texto: 'c2', feito: false }]);
  assert.equal(lido.status, 'A fazer');
  assert.equal(lido.ia_recomendada, 'Sonnet 5.5 · High');
});

test('criar_tarefa recusa prompt sem o esqueleto, nome repetido e deixa recriar o de um card Arquivada', async () => {
  novoCofre();
  await criaProjeto();
  await assert.rejects(criaCard('AAA', { prompt: 'x'.repeat(250) }), /não tem a seção "# PAPEL"/);
  const a = await criaCard('AAA');
  await assert.rejects(criaCard('AAA', { nome: 'e1 · PRIMEIRO' }), /Já existe o card AAA-01/);
  await cofre.setStatus(await cofre.findTask(a.tar), 'Arquivada');
  assert.equal((await criaCard('AAA', { nome: 'E1 · primeiro' })).tar, 'AAA-02');
});

test('iniciar, listar e fechar: o status vai para o arquivo e a fila acompanha', async () => {
  novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  await criaCard('AAA', { nome: 'E2 · segundo', depende_de: 'AAA-01' });
  const prox = await ferramentas.proxima_tarefa.fn({ projeto: 'AAA' });
  assert.equal(prox.proxima.tar, 'AAA-01');
  assert.equal(prox.retomada, false);
  assert.deepEqual(prox.bloqueadas, [{ tar: 'AAA-02', nome: 'E2 · segundo', espera: ['AAA-01'] }]);
  assert.ok(prox.antes_de_executar);
  assert.equal((await cofre.findTask('AAA-01')).status, 'A fazer'); // ler não inicia
  assert.equal(prox.proxima.prompt, null);
  assert.equal(prox.proxima.corpo, undefined);
  await assert.rejects(iniciar({ tar: 'AAA-01' }), /Sem aprovado: true/);
  assert.equal((await cofre.findTask('AAA-01')).status, 'A fazer');
  const ini = await iniciar({ tar: 'AAA-01', aprovado: true });
  assert.equal(ini.status, 'Em andamento');
  assert.match(ini.prompt, /# PAPEL/); // o prompt só sai daqui
  assert.match((await ferramentas.ler_tarefa.fn({ tar: 'AAA-01' })).prompt, /# PAPEL/); // Em andamento: retomada tem o prompt
  await assert.rejects(iniciar({ tar: 'AAA-01', aprovado: true }), /só inicio card "A fazer"/);
  assert.equal((await ferramentas.proxima_tarefa.fn({ projeto: 'AAA' })).retomada, true);
  assert.equal(await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'PARCIAL', criterios_atendidos: [1], o_que_falta: 'o c2' }), 'AAA-01 → Em andamento');
  const parcial = await ferramentas.ler_tarefa.fn({ tar: 'AAA-01' });
  assert.deepEqual(parcial.criterios.map((c) => c.feito), [true, false]);
  assert.match(await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true }), /^AAA-01 → Concluída$/);
  const lista = await ferramentas.listar_tarefas.fn({ projeto: 'AAA', status: 'Concluída' });
  assert.deepEqual(lista.tarefas.map((t) => t.tar), ['AAA-01']);
  assert.equal((await ferramentas.proxima_tarefa.fn({ projeto: 'AAA' })).proxima.tar, 'AAA-02'); // dependência liberada
});

test('fechar_tarefa valida antes de gravar e recusa card Concluída sem reabrir: true', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const arq = arqDe(dir, 'Sistema A', 'AAA-01');
  const antes = readFileSync(arq, 'utf8');
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'PARCIAL', o_que_falta: 'x' }), /criterios_atendidos/);
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'PARCIAL', criterios_atendidos: [3], o_que_falta: 'x' }), /Critério 3 não existe/);
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'NAO_CONCLUIDA' }), /o_que_falta/);
  assert.equal(readFileSync(arq, 'utf8'), antes);
  await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true });
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'PARCIAL', criterios_atendidos: [1], o_que_falta: 'x' }), /só reabro com reabrir: true/);
  assert.equal(await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'NAO_CONCLUIDA', o_que_falta: 'voltou', reabrir: true }), 'AAA-01 → A fazer');
  assert.match(readFileSync(arq, 'utf8'), /## O que falta \(\d{4}-\d{2}-\d{2}\)\n\n- voltou/);
});

test('fechar CONCLUIDA recusa card sem critério legível, sem gravar', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const arq = arqDe(dir, 'Sistema A', 'AAA-01');
  writeFileSync(arq, readFileSync(arq, 'utf8').replace(/- \[ \] c1\n- \[ \] c2/, 'sem lista'));
  const antes = readFileSync(arq, 'utf8');
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true }), /não tem critérios legíveis/);
  assert.equal(readFileSync(arq, 'utf8'), antes);
});

test('card editado à mão no Obsidian (status sem aspas, critério marcado) é lido', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const arq = arqDe(dir, 'Sistema A', 'AAA-01');
  writeFileSync(arq, readFileSync(arq, 'utf8').replace('status: "A fazer"', 'status: Em andamento').replace('- [ ] c1', '- [X] c1'));
  const t = await ferramentas.ler_tarefa.fn({ tar: 'aaa-1' });
  assert.equal(t.status, 'Em andamento');
  assert.deepEqual(t.criterios.map((c) => c.feito), [true, false]);
});

test('ler_tarefa e proxima_tarefa ignoram dependência de sigla que não é de projeto do cofre', async () => {
  novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true });
  await criaCard('AAA', { nome: 'E2 · b', depende_de: 'UTF-8, SHA-256 e AAA-01' });
  assert.deepEqual((await ferramentas.ler_tarefa.fn({ tar: 'AAA-02' })).depende_de, ['AAA-01']);
  const prox = await ferramentas.proxima_tarefa.fn({ projeto: 'AAA' });
  assert.equal(prox.proxima.tar, 'AAA-02');
  assert.deepEqual(prox.proxima.dependencias_ignoradas, ['UTF-8', 'SHA-256']);
});

test('findTask recusa sigla desconhecida e número que não existe', async () => {
  novoCofre();
  await criaProjeto();
  await assert.rejects(cofre.findTask('ZZZ-1'), /Nenhum projeto com a sigla "ZZZ"/);
  await assert.rejects(cofre.findTask('AAA-09'), /AAA-09 não encontrado/);
});

test('opcoes_projeto soma os valores que os cards do projeto já usam ao padrão', async () => {
  novoCofre();
  await criaProjeto();
  await criaCard('AAA', { especialista: 'Redes' });
  const o = await ferramentas.opcoes_projeto.fn({ projeto: 'AAA' });
  assert.ok(o.opcoes.especialista.includes('Redes') && o.opcoes.especialista.includes('QA'));
  assert.deepEqual(o.origem_das_opcoes.especialista.extras_do_projeto, ['Redes']);
  assert.match(o.descricao, /Origem: D:\\x\\sistema-a/);
});

test('ferramentas: os nomes esperados existem', () => {
  assert.deepEqual(Object.keys(ferramentas).sort(), ['conferir_tarefa', 'criar_projeto', 'criar_tarefa', 'enviar_plane', 'fechar_tarefa', 'gravar_diagnostico', 'iniciar_tarefa', 'ler_tarefa', 'listar_projetos', 'listar_tarefas', 'mudar_status_projeto', 'opcoes_projeto', 'projeto_do_repositorio', 'proxima_tarefa', 'selecionar_projeto', 'sugerir_projeto']);
  assert.ok('reabrir' in ferramentas.fechar_tarefa.shape);
});

test('MCP stdio no Windows: usa o git do PATH mesmo com um git.exe na pasta da sessão', { skip: process.platform !== 'win32' }, async () => {
  const vault = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const repo = mkdtempSync(join(tmpdir(), 'repo-git-falso-'));
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  git('init', '-q');
  writeFileSync(join(repo, 'CLAUDE.md'), 'Obsidian: AAA\n');
  git('add', 'CLAUDE.md');
  git('commit', '-q', '-m', 'fecha AAA-01');
  copyFileSync(join(process.env.SystemRoot, 'System32', 'whoami.exe'), join(repo, 'git.exe'));
  // O transporte só repassa uma lista fixa de variáveis: NoDefaultCurrentDirectoryInExePath do terminal, que esconderia a falha, não chega ao servidor.
  const transporte = new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('./server.js', import.meta.url))], cwd: repo, env: { OBSIDIAN_VAULT: vault } });
  const cliente = new Client({ name: 'test', version: VERSAO });
  try {
    await cliente.connect(transporte, { timeout: 10_000 });
    const r = await cliente.callTool({ name: 'conferir_tarefa', arguments: { tar: 'AAA-01', repo } }, undefined, { timeout: 10_000 });
    assert.ok(!r.isError, JSON.stringify(r.content));
    assert.equal(JSON.parse(r.content[0].text).tem_commit_de_fechamento, true);
  } finally {
    await transporte.close();
    rmSync(repo, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('conferir_tarefa casa o ID inteiro (não WEBAAA-01 nem AAA-12) e mantém o espaço inicial do git status', async () => {
  novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const repo = mkdtempSync(join(tmpdir(), 'tpm-git-'));
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  git('init', '-q');
  writeFileSync(join(repo, 'a.txt'), 'um');
  git('add', '.');
  for (const m of ['AAA-01 certo', 'WEBAAA-01 outro sistema', 'AAA-12 outro card', 'fecha AAA-01']) git('commit', '-q', '--allow-empty', '-m', m);
  writeFileSync(join(repo, 'a.txt'), 'dois'); // modificado e não commitado: " M a.txt"
  const r = await ferramentas.conferir_tarefa.fn({ tar: 'AAA-01', repo });
  assert.deepEqual(r.commits.map((c) => c.mensagem).sort(), ['AAA-01 certo', 'fecha AAA-01']);
  assert.equal(r.tem_commit_de_fechamento, true);
  assert.deepEqual(r.nao_commitado, [' M a.txt']);
  assert.equal(r.status, 'A fazer');
});

test('projeto_do_repositorio lê "Obsidian: SIGLA" do CLAUDE.md (com ou sem marcador de lista)', async () => {
  novoCofre();
  await criaProjeto();
  for (const linha of ['Obsidian: AAA', '- Obsidian: AAA', '* Obsidian: aaa']) {
    const repo = mkdtempSync(join(tmpdir(), 'tpm-md-'));
    writeFileSync(join(repo, 'CLAUDE.md'), `# x\n${linha}\n`);
    assert.equal((await ferramentas.projeto_do_repositorio.fn({ repo })).sigla, 'AAA');
  }
});

test('a versão é uma só: package.json = plugin.json, e o servidor não a repete no código', () => {
  const ler = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')).version;
  assert.equal(ler('../.claude-plugin/plugin.json'), ler('../package.json'));
  assert.equal(VERSAO, ler('../package.json'));
  assert.doesNotMatch(readFileSync(new URL('./server.js', import.meta.url), 'utf8'), /version: '\d/, 'versão fixa no server.js');
});

test('o plugin pede o cofre e, opcionalmente, o Plane, com a chave no keychain', () => {
  const p = JSON.parse(readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(p.userConfig), ['obsidian_vault', 'plane_api_key', 'plane_base_url', 'plane_workspace']);
  assert.ok(Object.values(p.userConfig).every((c) => c.required === false), 'nada é obrigatório');
  assert.equal(p.userConfig.plane_api_key.sensitive, true);
  assert.deepEqual(Object.keys(p.mcpServers['tarefas-projetos'].env), ['OBSIDIAN_VAULT', 'PLANE_API_KEY', 'PLANE_BASE_URL', 'PLANE_WORKSPACE']);
});

test('com escopo do repositório, nenhuma ferramenta lê nem grava card de outro projeto', async () => {
  novoCofre();
  await criaProjeto('Sistema A', 'AAA');
  await criaProjeto('Sistema B', 'BBB');
  await criaCard('BBB');
  const pasta = mkdtempSync(join(tmpdir(), 'escopo-'));
  writeFileSync(join(pasta, 'CLAUDE.md'), '- Obsidian: AAA\n');
  const antes = process.env.CLAUDE_PROJECT_DIR;
  process.env.CLAUDE_PROJECT_DIR = pasta;
  try {
    await assert.rejects(ferramentas.listar_tarefas.fn({ projeto: 'BBB' }), /Esta sessão é do projeto Sistema A \(AAA\).*Sistema B/);
    await assert.rejects(ferramentas.proxima_tarefa.fn({ projeto: 'Sistema B' }), /não leio nem gravo card/);
    await assert.rejects(ferramentas.ler_tarefa.fn({ tar: 'BBB-01' }), /não leio nem gravo card/);
    await assert.rejects(iniciar({ tar: 'BBB-01', aprovado: true }), /não leio nem gravo card/);
    await assert.rejects(criaCard('BBB', { nome: 'novo' }), /não leio nem gravo card/);
    assert.equal((await cofre.findTask('BBB-01')).status, 'A fazer');
    assert.equal((await ferramentas.listar_tarefas.fn({ projeto: 'AAA' })).sigla, 'AAA');
  } finally {
    if (antes === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = antes;
  }
});

test('mudar_status_projeto troca só o status do _projeto.md e recusa valor fora da lista', async () => {
  const dir = novoCofre();
  await criaProjeto(); await seleciona('AAA');
  const arq = join(dir, 'Sistema A', '_projeto.md');
  const antes = readFileSync(arq, 'utf8');
  const r = await ferramentas.mudar_status_projeto.fn({ projeto: 'AAA', status: 'Em correção' });
  assert.deepEqual(r, { projeto: 'Sistema A', sigla: 'AAA', status: 'Em correção' });
  assert.equal(readFileSync(arq, 'utf8'), antes.replace('status: "Em análise"', 'status: "Em correção"'));
  assert.equal((await cofre.listProjects())[0].status, 'Em correção');
  await assert.rejects(cofre.setProjectStatus('Sistema A', 'Pronto'), /Status de projeto inválido/);
});

test('gravar_diagnostico cria a nota e, na reanálise, acrescenta seção datada sem apagar', async () => {
  const dir = novoCofre();
  await criaProjeto(); await seleciona('AAA');
  const p = (await cofre.listProjects())[0];
  const a = await cofre.writeDiagnostico(p.id, '| ID | Achado |\n| --- | --- |\n| D1 | x |', '2026-12-22');
  assert.equal(a.nova, false); // o TR-00 já nasce com o projeto
  await cofre.writeDiagnostico(p.id, 'segunda análise', '2027-01-05');
  const md = readFileSync(arqDe(dir, 'Sistema A', 'AAA-00'), 'utf8');
  assert.match(md, /^# Diagnóstico — Sistema A\n\n## 2026-12-22\n\n\| ID/);
  assert.match(md, /\| D1 \| x \|\n\n## 2027-01-05\n\nsegunda análise\n$/);
  await assert.rejects(ferramentas.gravar_diagnostico.fn({ projeto: 'AAA', texto: ' ' }), /Informe o texto/);
  await assert.rejects(cofre.writeDiagnostico(p.id, '  '), /Informe o texto/);
});

test('sugerir_projeto deriva nome e sigla sem gravar; sigla não repete', async () => {
  const dir = novoCofre();
  const repo = mkdtempSync(join(tmpdir(), 'repo-'));
  writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: '@x/pagamentos-iaamo', dependencies: { react: '1' } }));
  const s = await ferramentas.sugerir_projeto.fn({ repo });
  assert.equal(s.nome, 'Pagamentos Iaamo');
  assert.equal(s.sigla, 'PI');
  assert.match(s.stack, /React/);
  assert.equal(readdirSync(dir).length, 0);
  assert.equal(cofre.siglaSugerida('Pagamentos Iaamo', new Set(['PI'])), 'PI2');
  assert.equal(cofre.siglaSugerida('Tarefas'), 'TAREF');
});

test('o card muda de pasta com o status (Em andamento, Concluída, Arquivada); A fazer fica na raiz; o número segue contando', async () => {
  const dir = novoCofre();
  await cofre.createProject({ nome: 'Sistema M', sigla: 'MMM', origem: 'x' });
  await criaCard('MMM', { nome: 'E1 · a' });
  await criaCard('MMM', { nome: 'E2 · b' });
  const p = join(dir, 'Sistema M');
  assert.ok(existsSync(join(p, 'Em andamento')), 'pastas de status já nascem com o projeto');
  await iniciar({ tar: 'MMM-01', aprovado: true });
  assert.ok(readdirSync(join(p, 'Em andamento')).some((f) => f.startsWith('MMM-01 - ')));
  assert.ok(!readdirSync(join(p, 'A fazer')).some((f) => f.startsWith('MMM-01 - ')));
  await ferramentas.fechar_tarefa.fn({ tar: 'MMM-01', veredito: 'CONCLUIDA', sem_commit: true });
  assert.ok(readdirSync(join(p, 'Concluída')).some((f) => f.startsWith('MMM-01 - ')));
  assert.ok(!readdirSync(join(p, 'Em andamento')).length);
  const t = await cofre.findTask('MMM-01');
  assert.equal(t.status, 'Concluída');
  assert.match(t.arquivo, /Sistema M\/Concluída\/MMM-01 - /);
  assert.ok((await cofre.tasksOfProject('Sistema M')).length === 2);
  await criaCard('MMM', { nome: 'E3 · c' }); // número 03 mesmo com o 01 numa subpasta
  assert.ok(readdirSync(join(p, 'A fazer')).some((f) => f.startsWith('MMM-03 - ')));
  await cofre.setStatus(await cofre.findTask('MMM-02'), 'Arquivada');
  assert.ok(readdirSync(join(p, 'Arquivada')).some((f) => f.startsWith('MMM-02 - ')));
});

test('nomeDePasta evita nomes reservados do Windows e createProject usa o nome tratado', async () => {
  for (const r of ['Con', 'nul', 'COM1', 'lpt9.txt']) assert.match(cofre.nomeDePasta(r), /\(projeto\)$/);
  assert.equal(cofre.nomeDePasta('Pagamentos IAAMO'), 'Pagamentos IAAMO');
  assert.equal(cofre.nomeDePasta('Console'), 'Console');
  const dir = novoCofre();
  const r = await cofre.createProject({ nome: 'Con', sigla: 'CON', origem: 'x' });
  assert.equal(r.id, 'Con (projeto)');
  assert.ok(existsSync(join(dir, 'Con (projeto)', '_projeto.md')));
});

test('projeto nasce com as 4 pastas de status; card fora do lugar fica onde está até a transição', async () => {
  const dir = novoCofre();
  await cofre.createProject({ nome: 'Sistema O', sigla: 'OOO', origem: 'x' });
  const p = join(dir, 'Sistema O');
  for (const d of ['A fazer', 'Em andamento', 'Concluída', 'Arquivada']) assert.ok(existsSync(join(p, d)), `pasta ${d} existe`);
  await criaCard('OOO', { nome: 'E1 · a' });
  const arq = arqDe(dir, 'Sistema O', 'OOO-01');
  const editado = readFileSync(arq, 'utf8').replace('status: "A fazer"', 'status: "Concluída"');
  writeFileSync(arq, editado);
  assert.equal((await cofre.tasksOfProject('Sistema O'))[0].status, 'Concluída');
  assert.equal((await cofre.findTask('OOO-01')).status, 'Concluída');
  assert.equal(readFileSync(arq, 'utf8'), editado); // consulta não move nem reescreve
  await cofre.setStatus(await cofre.findTask('OOO-01'), 'Concluída');
  assert.ok(!existsSync(arq) && readdirSync(join(p, 'Concluída')).some((f) => f.startsWith('OOO-01 - ')));
});

test('conferir_tarefa acha "fecha ID" no corpo do commit e não confunde TPM-1 com TPM-10', async () => {
  novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const repo = mkdtempSync(join(tmpdir(), 'tpm-git-'));
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'AAA-01 muda algo', '-m', 'detalhe\n\nfecha AAA-01');
  assert.equal((await ferramentas.conferir_tarefa.fn({ tar: 'AAA-01', repo })).tem_commit_de_fechamento, true);
  const r2 = mkdtempSync(join(tmpdir(), 'tpm-git-'));
  const g2 = (...a) => execFileSync('git', ['-C', r2, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  g2('init', '-q');
  g2('commit', '-q', '--allow-empty', '-m', 'AAA-01 parcial', '-m', 'sem fechamento aqui');
  g2('commit', '-q', '--allow-empty', '-m', 'AAA-10 outro', '-m', 'fecha AAA-10');
  const sem = await ferramentas.conferir_tarefa.fn({ tar: 'AAA-01', repo: r2 });
  assert.equal(sem.tem_commit_de_fechamento, false);
  assert.deepEqual(sem.commits.map((c) => c.mensagem), ['AAA-01 parcial']);
});

test('o plugin leva a skill prompt-master (com a licença) e as instruções do servidor a mandam usar', () => {
  const lerRepo = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(lerRepo('skills/prompt-master/SKILL.md'), /^---\r?\nname: prompt-master/);
  assert.match(lerRepo('skills/prompt-master/LICENSE'), /MIT License/);
  assert.match(lerRepo('mcp-tarefas-projetos/server.js'), /skill prompt-master/);
  assert.match(lerRepo('skill/tarefas-projetos/SKILL.md'), /tarefas-projetos:prompt-master/);
});

test('instalar-skill: instala, atualiza cópia velha, resolve destinos por cliente e reconhece cópia igual (sem tocar pastas reais)', async () => {
  const { instalarSkill, destinoPara } = await import('../scripts/instalar-skill.mjs');
  const home = mkdtempSync(join(tmpdir(), 'skill-home-'));
  assert.equal(destinoPara(undefined, {}, home), join(home, '.claude', 'skills', 'tarefas-projetos'));
  assert.equal(destinoPara('--codex', {}, home), join(home, '.agents', 'skills', 'tarefas-projetos'));
  assert.equal(destinoPara('--antigravity', {}, home), join(home, '.agents', 'skills', 'tarefas-projetos'));
  assert.equal(destinoPara('--antigravity', { SKILLS_DIR: join(home, 'custom') }, home), join(home, 'custom'));
  const origem = mkdtempSync(join(tmpdir(), 'skill-origem-'));
  writeFileSync(join(origem, 'SKILL.md'), '---\nname: x\n---\nv2\n');
  const destino = join(mkdtempSync(join(tmpdir(), 'skill-dest-')), 'tarefas-projetos');
  assert.equal((await instalarSkill(origem, destino)).resultado, 'instalada');
  assert.equal(readFileSync(join(destino, 'SKILL.md'), 'utf8'), '---\nname: x\n---\nv2\n');
  assert.equal((await instalarSkill(origem, destino)).resultado, 'já atualizada');
  writeFileSync(join(destino, 'SKILL.md'), 'cópia velha do Plane');
  assert.equal((await instalarSkill(origem, destino)).resultado, 'atualizada');
  assert.equal(readFileSync(join(destino, 'SKILL.md'), 'utf8'), '---\nname: x\n---\nv2\n');
  writeFileSync(join(destino, 'SKILL.md'), '---\r\nname: x\r\n---\r\nv2\r\n'); // só terminação de linha diferente
  assert.equal((await instalarSkill(origem, destino)).resultado, 'já atualizada');
});

// Roda fn com a sessão do Claude Code "aberta" em `pasta` (CLAUDE_PROJECT_DIR) e restaura depois.
const comSessao = async (pasta, fn) => {
  const antes = process.env.CLAUDE_PROJECT_DIR;
  process.env.CLAUDE_PROJECT_DIR = pasta;
  try { return await fn(); } finally { if (antes === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = antes; }
};
const REC = /não leio nem gravo card/;

test('escopo: sessão do projeto A recusa o projeto B em TODAS as ferramentas de card', async () => {
  novoCofre();
  await criaProjeto('Sistema A', 'AAA');
  await criaProjeto('Sistema B', 'BBB');
  await criaCard('AAA');
  await criaCard('BBB');
  const sessao = mkdtempSync(join(tmpdir(), 'sessao-a-'));
  writeFileSync(join(sessao, 'CLAUDE.md'), '- Obsidian: AAA\n');
  const git = (...a) => execFileSync('git', ['-C', sessao, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  git('init', '-q');
  await comSessao(sessao, async () => {
    const f = ferramentas;
    await assert.rejects(f.listar_tarefas.fn({ projeto: 'BBB' }), REC);
    await assert.rejects(f.proxima_tarefa.fn({ projeto: 'BBB' }), REC);
    await assert.rejects(f.ler_tarefa.fn({ tar: 'BBB-01' }), REC);
    await assert.rejects(f.iniciar_tarefa.fn({ tar: 'BBB-01', aprovado: true }), REC);
    await assert.rejects(f.fechar_tarefa.fn({ tar: 'BBB-01', veredito: 'CONCLUIDA', sem_commit: true }), REC);
    await assert.rejects(f.conferir_tarefa.fn({ tar: 'BBB-01', repo: sessao }), REC);
    await assert.rejects(f.opcoes_projeto.fn({ projeto: 'BBB' }), REC);
    await assert.rejects(f.mudar_status_projeto.fn({ projeto: 'BBB', status: 'Concluído' }), REC);
    await assert.rejects(f.gravar_diagnostico.fn({ projeto: 'BBB', texto: 'x' }), REC);
    await assert.rejects(criaCard('BBB', { nome: 'invasor' }), REC);
    assert.equal((await cofre.findTask('BBB-01')).status, 'A fazer'); // nada mudou no B
    // o projeto da própria sessão funciona e não leva aviso
    const ok = await f.listar_tarefas.fn({ projeto: 'AAA' });
    assert.equal(ok.sigla, 'AAA');
    assert.equal(ok.aviso_escopo, undefined);
    // projeto_do_repositorio mostra de onde veio a sessão
    const r = await f.projeto_do_repositorio.fn({ repo: sessao });
    assert.equal(r.pasta_da_sessao_vem_de, 'CLAUDE_PROJECT_DIR');
    assert.ok(r.pasta_da_sessao);
    // conferir_tarefa só aceita o repositório da sessão
    const fora = mkdtempSync(join(tmpdir(), 'fora-'));
    execFileSync('git', ['-C', fora, 'init', '-q']);
    await assert.rejects(f.conferir_tarefa.fn({ tar: 'AAA-01', repo: fora }), /não é o da sessão/);
    assert.equal((await f.conferir_tarefa.fn({ tar: 'AAA-01', repo: sessao })).tar, 'AAA-01');
  });
});

test('escopo falha FECHADO: sigla do CLAUDE.md que não existe no cofre, ou repo que casa com 2 projetos, recusa em vez de liberar tudo', async () => {
  novoCofre();
  await criaProjeto('Sistema A', 'AAA');
  await criaProjeto('Sistema B', 'BBB');
  const errada = mkdtempSync(join(tmpdir(), 'sessao-errada-'));
  writeFileSync(join(errada, 'CLAUDE.md'), '- Obsidian: ZZZ\n');
  await comSessao(errada, async () => {
    await assert.rejects(ferramentas.listar_tarefas.fn({ projeto: 'AAA' }), /Não consegui determinar o projeto desta sessão.*ZZZ/s);
    await assert.rejects(ferramentas.listar_tarefas.fn({ projeto: 'BBB' }), /Não consegui determinar/);
  });
  // dois projetos com a mesma Origem (pasta do repo): ambíguo
  const pai = mkdtempSync(join(tmpdir(), 'pai-'));
  const dup = join(pai, 'repo-duplicado');
  mkdirSync(dup);
  await cofre.createProject({ nome: 'Dup Um', sigla: 'DU1', origem: 'D:\\x\\repo-duplicado' });
  await cofre.createProject({ nome: 'Dup Dois', sigla: 'DU2', origem: 'D:\\y\\repo-duplicado' });
  await comSessao(dup, async () => {
    await assert.rejects(ferramentas.listar_tarefas.fn({ projeto: 'DU1' }), /Não consegui determinar.*Mais de um projeto/s);
  });
});

test('escopo: sessão sem projeto próprio é permitida, mas as ferramentas de card avisam (aviso_escopo)', async () => {
  novoCofre(); // sessão vazia: sem CLAUDE.md, sem git
  await criaProjeto('Sistema A', 'AAA');
  await criaCard('AAA');
  const l = await ferramentas.listar_tarefas.fn({ projeto: 'AAA' });
  assert.equal(l.total, 1);
  assert.match(l.aviso_escopo, /não tem projeto próprio/);
  assert.match((await ferramentas.ler_tarefa.fn({ tar: 'AAA-01' })).aviso_escopo, /não tem projeto próprio/);
  assert.match((await ferramentas.opcoes_projeto.fn({ projeto: 'AAA' })).aviso_escopo, /não tem projeto próprio/);
});

test('fechar_tarefa CONCLUIDA com repo exige "fecha ID"; sem_commit dispensa; PARCIAL não exige', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  await criaCard('AAA', { nome: 'E2 · segundo' });
  const repo = mkdtempSync(join(tmpdir(), 'tpm-git-'));
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'AAA-12 outro card');
  const arq = arqDe(dir, 'Sistema A', 'AAA-01');
  const antes = readFileSync(arq, 'utf8');
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', repo }), /Nenhum commit do HEAD .*fecha AAA-01.*sem_commit: true/s);
  assert.equal(readFileSync(arq, 'utf8'), antes); // recusou sem gravar
  assert.match(await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'PARCIAL', criterios_atendidos: [1], o_que_falta: 'o c2', repo }), /Em andamento$/);
  git('commit', '-q', '--allow-empty', '-m', 'AAA-01 faz', '-m', 'fecha AAA-01');
  assert.equal(await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', repo }), 'AAA-01 → Concluída');
  assert.equal(await ferramentas.fechar_tarefa.fn({ tar: 'AAA-02', veredito: 'CONCLUIDA', repo, sem_commit: true }), 'AAA-02 → Concluída');
});

test('mover o card de pasta não sobrescreve um arquivo de mesmo nome', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const arq = arqDe(dir, 'Sistema A', 'AAA-01');
  const destino = join(dir, 'Sistema A', 'Em andamento', basename(arq));
  mkdirSync(join(dir, 'Sistema A', 'Em andamento'), { recursive: true });
  writeFileSync(destino, 'cópia que não pode sumir');
  await assert.rejects(iniciar({ tar: 'AAA-01', aprovado: true }), /AAA-01 está duplicado: "A fazer\/.*" e "Em andamento\//);
  assert.equal(readFileSync(destino, 'utf8'), 'cópia que não pode sumir');
  assert.match(readFileSync(arq, 'utf8'), /status: "A fazer"/); // o card ficou como estava
});

test('criar_tarefa exige as seções como título em início de linha e recusa depende_de inexistente no próprio projeto', async () => {
  novoCofre();
  await criaProjeto();
  const solto = `texto citando ${cofre.SECOES_PROMPT.join(' ')}\n${'x'.repeat(200)}`; // as 9 seções, mas no meio da linha
  await assert.rejects(criaCard('AAA', { prompt: solto }), /como título em início de linha/);
  await assert.rejects(criaCard('AAA', { depende_de: 'AAA-07' }), /AAA-07, que não existe/);
  assert.deepEqual(await cofre.tasksOfProject('Sistema A'), []); // nada gravado
  const a = await criaCard('AAA');
  const b = await criaCard('AAA', { nome: 'E2 · b', depende_de: 'AAA-1 e OUTRO-3', prompt: PROMPT.replace(/\n/g, '\r\n') });
  assert.equal(b.tar, 'AAA-02');
  assert.equal(a.aviso_dependencia, undefined);
  assert.equal(b.aviso_dependencia, undefined); // OUTRO não é sigla do cofre: ignorada como UTF-8
});

test('fechar_tarefa atualiza o _projeto.md e o bloco Andamento do SIGLA-00, sem apagar o diagnóstico', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await cofre.writeDiagnostico('Sistema A', 'Resumo que não pode sumir');
  await criaCard('AAA');
  await criaCard('AAA', { nome: 'E2 · b' });
  const proj = () => readFileSync(join(dir, 'Sistema A', '_projeto.md'), 'utf8');
  const diag = () => readFileSync(join(dir, 'Sistema A', 'AAA-00 - Diagnóstico.md'), 'utf8');
  await iniciar({ tar: 'AAA-01', aprovado: true });
  await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true });
  assert.match(proj(), /status: "Em correção"/);
  assert.match(proj(), /progresso: "1 de 2"/);
  assert.match(proj(), /atualizado_em: "\d{4}-\d{2}-\d{2}"/);
  assert.equal((await ferramentas.proxima_tarefa.fn({ projeto: 'AAA' })).progresso, '1 de 2');
  await ferramentas.fechar_tarefa.fn({ tar: 'AAA-02', veredito: 'CONCLUIDA', sem_commit: true });
  assert.match(proj(), /status: "Concluído"/);
  assert.match(proj(), /progresso: "2 de 2"/);
  assert.match(proj(), /origem: "D:.*sistema-a"/); // os outros campos ficam
  const d = diag();
  assert.match(d, /Resumo que não pode sumir/);
  assert.equal(d.split('<!-- andamento:inicio -->').length, 2); // reescreve, não acumula
  assert.match(d, /\| AAA-02 \| E2 · b \| Concluída \|/);
  assert.match(d, /2 de 2 etapas feitas/);
});

test('falha ao atualizar o projeto não desfaz o fechamento do card', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  writeFileSync(join(dir, 'Sistema A', 'AAA-00 - Diagnóstico.md'), '');
  rmSync(join(dir, 'Sistema A', 'AAA-00 - Diagnóstico.md'));
  mkdirSync(join(dir, 'Sistema A', 'AAA-00 - Diagnóstico.md')); // pasta no lugar do arquivo: gravar falha
  const r = await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true });
  assert.match(r, /^AAA-01 → Concluída.*não consegui atualizar o projeto/);
  assert.equal((await cofre.findTask('AAA-01')).status, 'Concluída');
});

// Roda código em outro processo Node, com o mesmo OBSIDIAN_VAULT; `linha()` espera a próxima linha que ele imprimir.
const outroProcesso = (codigo) => {
  const p = spawn(process.execPath, ['--input-type=module', '-e', `import * as cofre from ${JSON.stringify(new URL('./obsidian.js', import.meta.url).href)};\n${codigo}`], { stdio: ['pipe', 'pipe', 'inherit'] });
  const linhas = createInterface({ input: p.stdout })[Symbol.asyncIterator]();
  return { p, linha: async () => (await linhas.next()).value, fim: once(p, 'exit') };
};
const cardsNoDisco = (dir) => ['A fazer', 'Em andamento', 'Concluída', 'Arquivada'].flatMap((d) => readdirSync(join(dir, 'Sistema A', d)));

test('12 cards criados ao mesmo tempo no mesmo processo recebem 12 IDs em sequência', async () => {
  const dir = novoCofre();
  await criaProjeto();
  const r = await Promise.all(Array.from({ length: 12 }, (_, i) => criaCard('AAA', { nome: `E${i + 1} · card` })));
  const esperado = Array.from({ length: 12 }, (_, i) => cofre.idDe('AAA', i + 1));
  assert.deepEqual(r.map((x) => x.tar).sort(), esperado);
  assert.deepEqual(cardsNoDisco(dir).map((f) => f.slice(0, 6)).sort(), esperado);
});

test('dois processos criando 12 cards ao mesmo tempo recebem 12 IDs distintos, depois dos que já existiam', async () => {
  const dir = novoCofre();
  await criaProjeto();
  // Cards de versão anterior: não têm reserva, só o arquivo.
  const antigo = join(dir, 'Sistema A', 'Concluída', 'AAA-07 - antigo.md');
  writeFileSync(antigo, '---\nnome: "antigo"\nstatus: "Concluída"\n---\n');
  const codigo = (quem) => `
    console.log('pronto');
    await new Promise((ok) => process.stdin.once('data', ok));
    const corpo = { problema: 'p', prompt: 'fecha TAR-N', criterios: ['c'], validacao: 'v' };
    const r = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => cofre.createTask({ projectId: 'Sistema A', nome: '${quem}' + i, corpo })));
    console.log(JSON.stringify(r.map((x) => x.tar)));
    process.exit(0);`;
  const filhos = [outroProcesso(codigo('a')), outroProcesso(codigo('b'))];
  for (const f of filhos) assert.equal(await f.linha(), 'pronto');
  for (const f of filhos) f.p.stdin.write('vai\n');
  const ids = (await Promise.all(filhos.map((f) => f.linha()))).flatMap((l) => JSON.parse(l));
  assert.deepEqual(ids.sort(), Array.from({ length: 12 }, (_, i) => cofre.idDe('AAA', i + 8)));
  assert.equal(cardsNoDisco(dir).length, 13);
  assert.equal(readFileSync(antigo, 'utf8'), '---\nnome: "antigo"\nstatus: "Concluída"\n---\n');
  assert.match(readFileSync(arqDe(dir, 'Sistema A', 'AAA-08'), 'utf8'), /fecha AAA-08/);
});

test('reserva de outro processo é respeitada enquanto ele vive e, se ele morre, a criação avança sem repetir o ID', async () => {
  const dir = novoCofre();
  await criaProjeto();
  const dono = outroProcesso("console.log(await cofre.reservaNumero((await cofre.listProjects())[0])); setInterval(() => {}, 1000);");
  assert.equal(await dono.linha(), '1');
  assert.equal((await criaCard('AAA', { nome: 'E1 · dono vivo' })).tar, 'AAA-02');
  dono.p.kill('SIGKILL');
  await dono.fim;
  assert.equal((await criaCard('AAA', { nome: 'E2 · dono morto' })).tar, 'AAA-03');
  assert.deepEqual(cardsNoDisco(dir).map((f) => f.slice(0, 6)).sort(), ['AAA-02', 'AAA-03']);
});

test('ID duplicado é recusado citando os arquivos, sem alterar, mover nem renumerar nada', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  await criaCard('AAA', { nome: 'E2 · outro' });
  const antes = await cofre.findTask('AAA-01'); // lido antes de o duplicado aparecer
  // Na pasta errada para o status: findTask não pode nem arrumá-lo.
  writeFileSync(join(dir, 'Sistema A', 'Em andamento', 'AAA-1 - cópia.md'), '---\nnome: "cópia"\nstatus: "A fazer"\n---\n');
  const foto = () => ['', 'A fazer', 'Em andamento', 'Concluída', 'Arquivada'].flatMap((d) => readdirSync(join(dir, 'Sistema A', d), { withFileTypes: true }).filter((f) => f.isFile()).map((f) => [d, f.name, readFileSync(join(dir, 'Sistema A', d, f.name), 'utf8')]));
  const inicial = foto();
  const erro = (e) => { assert.match(e.message, /AAA-01 está duplicado/); assert.ok(e.message.includes('A fazer/AAA-01 - E1 · primeiro.md') && e.message.includes('Em andamento/AAA-1 - cópia.md'), e.message); return true; };
  await assert.rejects(ferramentas.ler_tarefa.fn({ tar: 'AAA-01' }), erro);
  await assert.rejects(iniciar({ tar: 'AAA-01', aprovado: true }), erro);
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-1', veredito: 'CONCLUIDA', sem_commit: true }), erro);
  await assert.rejects(cofre.setStatus(antes, 'Em andamento'), erro);
  await assert.rejects(cofre.closeTask(antes, [{ texto: 'c1' }], { veredito: 'CONCLUIDA', sem_commit: true }), erro);
  assert.deepEqual(foto(), inicial);
  assert.equal((await cofre.findTask('AAA-02')).nome, 'E2 · outro'); // os outros cards seguem normais
  assert.equal((await criaCard('AAA', { nome: 'E3 · novo' })).tar, 'AAA-03');
});

// Frontmatter como o Obsidian ou a pessoa grava: lista em várias linhas, campo próprio, comentário e texto em bloco.
const EXTERNAS = 'tags:\n  - urgente\n  - "cliente a"\n# comentário meu\nresponsavel: Fulano de Tal\naliases:\n- x\nnotas: |\n  status: isto é texto, não a chave\n  fim\n';
const comExternas = (arq, eol = '\n') => {
  const md = readFileSync(arq, 'utf8').replace(/^---\n/, `---\n${EXTERNAS}`).replace(/\n/g, eol);
  writeFileSync(arq, md);
  return md;
};

test('iniciar e fechar mudam só as linhas do MCP: tags em lista, campos próprios e corpo ficam idênticos', async () => {
  for (const eol of ['\n', '\r\n']) {
    const dir = novoCofre();
    await criaProjeto();
    await criaCard('AAA');
    const original = comExternas(arqDe(dir, 'Sistema A', 'AAA-01'), eol);
    await iniciar({ tar: 'AAA-01', aprovado: true });
    const iniciado = original.replace('status: "A fazer"', 'status: "Em andamento"');
    assert.equal(readFileSync(arqDe(dir, 'Sistema A', 'AAA-01'), 'utf8'), iniciado);
    await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'PARCIAL', criterios_atendidos: [1], o_que_falta: 'x' });
    const parcial = readFileSync(arqDe(dir, 'Sistema A', 'AAA-01'), 'utf8');
    assert.ok(parcial.startsWith(iniciado.replace('- [ ] c1', '- [x] c1').trimEnd()));
    assert.equal(parcial.replace(/\r\n/g, '').includes('\n'), eol === '\n'); // não mistura fim de linha
    await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true });
    assert.equal(readFileSync(arqDe(dir, 'Sistema A', 'AAA-01'), 'utf8'), parcial.replace('status: "Em andamento"', 'status: "Concluída"').replace('- [ ] c2', '- [x] c2'));
  }
});

test('mudar_status_projeto e o fechamento preservam as propriedades externas do _projeto.md', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const arq = join(dir, 'Sistema A', '_projeto.md');
  const original = comExternas(arq);
  await ferramentas.mudar_status_projeto.fn({ projeto: 'AAA', status: 'Prompts entregues' });
  assert.equal(readFileSync(arq, 'utf8'), original.replace('status: "Em análise"', 'status: "Prompts entregues"'));
  await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true });
  const md = readFileSync(arq, 'utf8');
  const resumo = /progresso: "\d+ de \d+"\natualizado_em: "\d{4}-\d\d-\d\d"\n/;
  assert.match(original, /progresso: "0 de 1"/);
  assert.match(md, /progresso: "1 de 1"/);
  assert.equal(md.replace(resumo, ''), original.replace(resumo, '').replace('status: "Em análise"', 'status: "Concluído"'));
});

test('chave controlada em formato ambíguo é recusada, citando arquivo e chave, sem alterar a nota', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const arq = arqDe(dir, 'Sistema A', 'AAA-01');
  const original = readFileSync(arq, 'utf8');
  const proj = join(dir, 'Sistema A', '_projeto.md');
  const projeto = readFileSync(proj, 'utf8');
  for (const ruim of ['status: >-\n  A fazer', 'status:\n- A fazer', 'status:\n\n  A fazer', 'status: "A\n  fazer"', 'status: [\n]', '"status": "A fazer"', 'status : A fazer', 'status: "Concluída"\nstatus: "A fazer"', 'status: A fazer # meu comentário']) {
    const md = original.replace('status: "A fazer"', ruim);
    writeFileSync(arq, md);
    await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true }), /AAA-01 - E1 · primeiro\.md: a propriedade "status"/, ruim);
    assert.equal(readFileSync(arq, 'utf8'), md, ruim);
    const mdProj = projeto.replace('status: "Em análise"', ruim);
    writeFileSync(proj, mdProj);
    await assert.rejects(ferramentas.mudar_status_projeto.fn({ projeto: 'AAA', status: 'Concluído' }), /_projeto\.md: a propriedade "status"/, ruim);
    assert.equal(readFileSync(proj, 'utf8'), mdProj, ruim);
  }
});

test('nota antiga com valor sem aspas, vazio ou com "#" entre aspas continua gravável', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const arq = arqDe(dir, 'Sistema A', 'AAA-01');
  const original = readFileSync(arq, 'utf8');
  for (const antigo of ['status: A fazer', 'status:', 'status: "x # y"']) {
    writeFileSync(arq, original.replace('status: "A fazer"', antigo));
    await cofre.setStatus(await cofre.findTask('AAA-01'), 'A fazer');
    assert.equal(readFileSync(arq, 'utf8'), original, antigo);
  }
});

// Todos os caminhos (pastas e arquivos) e o conteúdo de cada arquivo do cofre.
const fotoDoCofre = (d) => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? [[`${join(d, f.name)}/`], ...fotoDoCofre(join(d, f.name))] : [[join(d, f.name), readFileSync(join(d, f.name), 'utf8')]])).sort();

test('consultas não movem nem escrevem nada; só a transição de status move a nota', async () => {
  const dir = novoCofre();
  await criaProjeto();
  const p = join(dir, 'Sistema A');
  // Três notas em pasta que não bate com o status (projeto antigo ou edição à mão).
  const poe = async (nome, status, pasta) => {
    const { tar } = await criaCard('AAA', { nome });
    const de = arqDe(dir, 'Sistema A', tar);
    const para = join(p, pasta, basename(de));
    writeFileSync(para, readFileSync(de, 'utf8').replace('status: "A fazer"', `status: "${status}"`));
    if (para !== de) rmSync(de);
    return para;
  };
  const feito = await poe('E1 · feito', 'Concluída', '');
  const aFazer = await poe('E2 · a fazer', 'A fazer', 'Concluída');
  const andando = await poe('E3 · andando', 'Em andamento', '');
  rmSync(join(p, 'Arquivada'), { recursive: true }); // consulta também não recria pasta
  const antes = fotoDoCofre(dir);
  const lista = await ferramentas.listar_tarefas.fn({ projeto: 'AAA' });
  assert.deepEqual(lista.tarefas.map((t) => t.status), ['Concluída', 'A fazer', 'Em andamento']);
  for (const [tar, status] of [['AAA-01', 'Concluída'], ['AAA-02', 'A fazer'], ['AAA-03', 'Em andamento']]) assert.equal((await ferramentas.ler_tarefa.fn({ tar })).status, status);
  assert.equal((await ferramentas.proxima_tarefa.fn({ projeto: 'AAA' })).proxima.tar, 'AAA-03');
  await ferramentas.opcoes_projeto.fn({ projeto: 'AAA' });
  await cofre.progressoDoProjeto('Sistema A');
  assert.deepEqual(fotoDoCofre(dir), antes);
  await iniciar({ tar: 'AAA-02', aprovado: true });
  assert.ok(!existsSync(aFazer) && existsSync(join(p, 'Em andamento', basename(aFazer))));
  await ferramentas.fechar_tarefa.fn({ tar: 'AAA-03', veredito: 'CONCLUIDA', sem_commit: true });
  assert.ok(!existsSync(andando) && existsSync(join(p, 'Concluída', basename(andando))));
  assert.ok(existsSync(feito), 'card sem transição fica onde está');
});

test('iniciar_tarefa recusa dependência pendente, inexistente, de outro projeto ou em ciclo, sem tocar o card', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaProjeto('Sistema B', 'BBB');
  for (const [nome, depende_de] of [['E1 · a', ''], ['E2 · b', 'AAA-01'], ['E3 · c', ''], ['E4 · d', 'AAA-03'], ['E5 · e', ''], ['E6 · f', '']]) await criaCard('AAA', { nome, depende_de });
  const inicia = (tar) => iniciar({ tar, aprovado: true });
  // Edição à mão no Obsidian: criar_tarefa não deixa nascer dependência inexistente nem ciclo.
  const acrescenta = (tar, dep) => appendFileSync(arqDe(dir, 'Sistema A', tar), `\nDepende de: ${dep}\n`);
  const recusa = async (tar, motivo) => {
    const arq = arqDe(dir, 'Sistema A', tar);
    const antes = readFileSync(arq, 'utf8');
    await assert.rejects(inicia(tar), motivo);
    assert.equal(readFileSync(arq, 'utf8'), antes);
  };
  await recusa('AAA-02', /AAA-02 não pode começar: espera AAA-01 \(A fazer\)/);
  acrescenta('AAA-03', 'AAA-04');
  await recusa('AAA-03', /Ciclo: AAA-03 → AAA-04 → AAA-03/);
  acrescenta('AAA-05', 'AAA-09');
  await recusa('AAA-05', /Não existe no projeto: AAA-09/);
  acrescenta('AAA-06', 'BBB-01');
  await recusa('AAA-06', /espera BBB-01 \(outro projeto\)/);
  const { bloqueadas } = await ferramentas.proxima_tarefa.fn({ projeto: 'AAA' });
  const de = (tar) => bloqueadas.find((b) => b.tar === tar);
  assert.deepEqual(de('AAA-03').ciclo, ['AAA-03', 'AAA-04', 'AAA-03']);
  assert.deepEqual(de('AAA-05').inexistentes, ['AAA-09']);
  await inicia('AAA-01');
  await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true });
  assert.ok((await inicia('AAA-02')).prompt);
});

// Repo git temporário com um commit na branch atual; devolve o caminho e o executor.
const repoGit = () => {
  const repo = mkdtempSync(join(tmpdir(), 'tpm-git-'));
  const git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  git('init', '-q');
  return { repo, git, commit: (...m) => git('commit', '-q', '--allow-empty', ...m.flatMap((x) => ['-m', x])) };
};

test('fechar_tarefa CONCLUIDA sem repo nem sem_commit recusa sem editar a nota', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const arq = arqDe(dir, 'Sistema A', 'AAA-01');
  const antes = readFileSync(arq, 'utf8');
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA' }), /Informe repo.*sem_commit: true/s);
  assert.equal(readFileSync(arq, 'utf8'), antes);
});

test('só "fecha ID" alcançável do HEAD fecha o card: outra branch e simples menção não valem', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const { repo, git, commit } = repoGit();
  const arq = arqDe(dir, 'Sistema A', 'AAA-01');
  const antes = readFileSync(arq, 'utf8');
  const confere = () => ferramentas.conferir_tarefa.fn({ tar: 'AAA-01', repo });
  const recusa = async () => {
    await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', repo }), /fecha AAA-01.*sem_commit: true/s);
    assert.equal(readFileSync(arq, 'utf8'), antes);
  };
  assert.deepEqual((await confere()).commits, []); // repo ainda sem nenhum commit
  await recusa();
  commit('base');
  git('checkout', '-q', '-b', 'outra');
  commit('AAA-01 faz', 'fecha AAA-01');
  git('checkout', '-q', '-');
  assert.deepEqual((await confere()).commits, []);
  await recusa();
  commit('AAA-01 só menciona o card');
  const mencao = await confere();
  assert.deepEqual([mencao.commits.length, mencao.tem_commit_de_fechamento], [1, false]);
  await recusa();
  git('merge', '-q', '--no-ff', '--no-edit', 'outra');
  assert.equal((await confere()).tem_commit_de_fechamento, true);
  assert.equal(await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', repo }), 'AAA-01 → Concluída');
});

test('marcadores "Obsidian:" conflitantes recusam ler e gravar, citando arquivos e siglas', async () => {
  const dir = novoCofre();
  await criaProjeto('Sistema A', 'AAA');
  await criaProjeto('Sistema B', 'BBB');
  await criaCard('AAA');
  const repo = mkdtempSync(join(tmpdir(), 'sessao-conflito-'));
  writeFileSync(join(repo, 'CLAUDE.md'), '- Obsidian: AAA\n');
  writeFileSync(join(repo, 'AGENTS.md'), '- Obsidian: aaa\n'); // mesma sigla em caixa diferente não é conflito
  await comSessao(repo, async () => {
    assert.equal((await ferramentas.listar_tarefas.fn({ projeto: 'AAA' })).sigla, 'AAA');
    writeFileSync(join(repo, 'GEMINI.md'), 'Obsidian: BBB\n');
    const antes = fotoDoCofre(dir);
    const conflito = /CLAUDE\.md \(AAA\).*GEMINI\.md \(BBB\)/s;
    for (const [nome, args] of [
      ['iniciar_tarefa', { tar: 'AAA-01', aprovado: true }],
      ['fechar_tarefa', { tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true }],
      ['criar_tarefa', { projeto: 'BBB', ...dadosCard() }],
      ['gravar_diagnostico', { projeto: 'AAA', texto: 'x' }],
      ['mudar_status_projeto', { projeto: 'AAA', status: 'Concluído' }],
      ['projeto_do_repositorio', { repo }],
    ]) await assert.rejects(ferramentas[nome].fn(args), conflito, nome);
    assert.deepEqual(fotoDoCofre(dir), antes);
  });
});

test('sessão sem projeto próprio só grava no projeto selecionado e confirmado', async () => {
  const dir = novoCofre();
  await criaProjeto('Sistema A', 'AAA');
  await criaProjeto('Sistema B', 'BBB');
  const criar = (projeto) => ferramentas.criar_tarefa.fn({ projeto, ...dadosCard() });
  const antes = fotoDoCofre(dir);
  await assert.rejects(criar('AAA'), /selecionar_projeto\("AAA", confirmado: true\)/);
  await assert.rejects(ferramentas.gravar_diagnostico.fn({ projeto: 'AAA', texto: 'x' }), /selecionar_projeto/);
  await assert.rejects(ferramentas.mudar_status_projeto.fn({ projeto: 'AAA', status: 'Concluído' }), /selecionar_projeto/);
  await assert.rejects(ferramentas.selecionar_projeto.fn({ projeto: 'AAA' }), /confirmado: true/);
  assert.deepEqual(fotoDoCofre(dir), antes);
  await seleciona('AAA');
  await criar('AAA');
  await assert.rejects(criar('BBB'), /selecionar_projeto\("BBB"/);
  await seleciona('BBB'); // a nova seleção substitui a anterior
  await assert.rejects(ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true }), /selecionar_projeto\("AAA"/);
  assert.equal((await ferramentas.ler_tarefa.fn({ tar: 'AAA-01' })).tar, 'AAA-01'); // consulta continua livre
  await seleciona('AAA'); // a seleção não basta para iniciar: exige sessão vinculada
  const semInicio = fotoDoCofre(dir);
  await assert.rejects(ferramentas.iniciar_tarefa.fn({ tar: 'AAA-01', aprovado: true }), /Só inicio card em sessão vinculada.*Obsidian: AAA.*cwd/s);
  assert.deepEqual(fotoDoCofre(dir), semInicio);
  const repo = mkdtempSync(join(tmpdir(), 'sessao-vinculada-'));
  writeFileSync(join(repo, 'CLAUDE.md'), '- Obsidian: AAA\n');
  await comSessao(repo, async () => { // sessão vinculada não precisa selecionar, e não seleciona outro projeto
    await ferramentas.gravar_diagnostico.fn({ projeto: 'AAA', texto: 'x' });
    await assert.rejects(seleciona('BBB'), /Esta sessão é do projeto/);
    assert.ok((await iniciar({ tar: 'AAA-01', aprovado: true })).prompt);
  });
});

// Troca uma função de fs/promises só durante fn: simula falha no meio de uma gravação ou de uma movimentação.
const comFalha = async (nome, falha, fn) => {
  const real = fsp[nome];
  fsp[nome] = falha(real);
  syncBuiltinESMExports();
  try { return await fn(); } finally { fsp[nome] = real; syncBuiltinESMExports(); }
};
const erroSimulado = () => Object.assign(new Error('falha simulada'), { code: 'EIO' });
// Grava só o começo e falha, como disco cheio ou processo morto no meio; só nas notas cujo caminho casa.
const meiaEscrita = (alvo) => (real) => async (arq, dados, opcoes) => {
  if (!alvo.test(String(arq))) return real(arq, dados, opcoes);
  await real(arq, String(dados).slice(0, 20), opcoes);
  throw erroSimulado();
};
const NOTA_DE_CARD = /AAA-\d+ - (?!Diagnóstico)/;

test('gravação ou movimentação interrompida mantém a nota íntegra, e repetir não duplica nada', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const inicia = () => iniciar({ tar: 'AAA-01', aprovado: true });
  const fecha = () => ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'PARCIAL', criterios_atendidos: [1], o_que_falta: 'o c2' });
  const conclui = () => ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true });
  // falha ao mover; falha ao gravar sem mover (PARCIAL); falha ao gravar depois de mover (a nota volta)
  for (const [nome, falha, operacao] of [['rename', () => async () => { throw erroSimulado(); }, inicia], ['writeFile', meiaEscrita(NOTA_DE_CARD), fecha], ['writeFile', meiaEscrita(NOTA_DE_CARD), conclui]]) {
    const antes = fotoDoCofre(dir);
    await assert.rejects(comFalha(nome, falha, operacao), /falha simulada/, nome);
    assert.deepEqual(fotoDoCofre(dir), antes, nome); // mesma pasta, mesmo conteúdo e nenhum temporário
    await operacao();
  }
  const md = readFileSync(arqDe(dir, 'Sistema A', 'AAA-01'), 'utf8');
  assert.equal(md.match(/## O que falta/g).length, 1);
  assert.equal(md.match(/- \[[x ]\] c\d/g).length, 2);

  const semCard = fotoDoCofre(dir).filter(([c]) => !c.includes('.reservas'));
  await assert.rejects(comFalha('writeFile', meiaEscrita(NOTA_DE_CARD), () => criaCard('AAA', { nome: 'E2 · b' })), /falha simulada/);
  assert.deepEqual(fotoDoCofre(dir).filter(([c]) => !c.includes('.reservas')), semCard); // nem card pela metade

  const diagnostico = () => readFileSync(join(dir, 'Sistema A', 'AAA-00 - Diagnóstico.md'), 'utf8');
  const historico = diagnostico();
  await assert.rejects(comFalha('writeFile', meiaEscrita(/Diagnóstico/), () => ferramentas.gravar_diagnostico.fn({ projeto: 'AAA', texto: 'novo' })), /falha simulada/);
  assert.equal(diagnostico(), historico);
});

test('card novo reabre o projeto Concluído; se o resumo falhar, o card fica e mudar_status_projeto recalcula', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const proj = () => readFileSync(join(dir, 'Sistema A', '_projeto.md'), 'utf8');
  const diag = () => readFileSync(join(dir, 'Sistema A', 'AAA-00 - Diagnóstico.md'), 'utf8');
  await ferramentas.fechar_tarefa.fn({ tar: 'AAA-01', veredito: 'CONCLUIDA', sem_commit: true });
  assert.match(proj(), /status: "Concluído"/);

  const r = await comFalha('writeFile', meiaEscrita(/_projeto\.md/), () => criaCard('AAA', { nome: 'E2 · b' }));
  assert.equal(r.tar, 'AAA-02');
  assert.match(r.aviso, /mudar_status_projeto\("AAA", "Em correção"\)/);
  assert.match(proj(), /status: "Concluído"/); // o resumo ficou na versão anterior, inteira
  const card = readFileSync(arqDe(dir, 'Sistema A', 'AAA-02'), 'utf8');

  for (let vez = 0; vez < 2; vez++) await ferramentas.mudar_status_projeto.fn({ projeto: 'AAA', status: 'Em correção' });
  assert.match(proj(), /status: "Em correção"/);
  assert.match(proj(), /progresso: "1 de 2"/);
  assert.match(diag(), /\| AAA-02 \| E2 · b \| A fazer \|/);
  assert.equal(diag().split('<!-- andamento:inicio -->').length, 2);
  assert.equal(readFileSync(arqDe(dir, 'Sistema A', 'AAA-02'), 'utf8'), card);
  assert.equal((await cofre.tasksOfProject('Sistema A')).length, 2);
});

test('card novo atualiza o andamento e tira o projeto de Concluído mesmo quando só há card Arquivado', async () => {
  const dir = novoCofre();
  await criaProjeto();
  await criaCard('AAA');
  const arq = arqDe(dir, 'Sistema A', 'AAA-01');
  writeFileSync(arq, readFileSync(arq, 'utf8').replace('status: "A fazer"', 'status: "Arquivada"'));
  await ferramentas.mudar_status_projeto.fn({ projeto: 'AAA', status: 'Concluído' });
  await criaCard('AAA', { nome: 'E2 · b' });
  const md = readFileSync(join(dir, 'Sistema A', '_projeto.md'), 'utf8');
  assert.match(md, /status: "Em correção"/);
  assert.match(md, /progresso: "1 de 2"/);
  assert.match(readFileSync(join(dir, 'Sistema A', 'AAA-00 - Diagnóstico.md'), 'utf8'), /\| AAA-02 \| E2 · b \| A fazer \|/);
});

const lerSkill = (rel) => readFileSync(new URL(`../skill/tarefas-projetos/${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('o esqueleto da skill passa na exigência de títulos do criar_tarefa', () => {
  const skill = lerSkill('references/esqueleto-prompt.md');
  for (const sec of cofre.SECOES_PROMPT) assert.match(skill, new RegExp(`^${sec}\\s*$`, 'm'), sec);
});

test('a skill cabe no limite de descrição e todas as ferramentas que ela cita existem no servidor', async () => {
  const skill = lerSkill('SKILL.md');
  const descricao = skill.match(/^description: (.*)$/m)[1];
  assert.ok(descricao.length < 1024, `descrição com ${descricao.length} caracteres`);
  assert.match(descricao, /SEMPRE/, 'a descrição precisa dizer quando usar, não só o que faz');
  const { ferramentas } = await import('../mcp-tarefas-projetos/tools.js');
  const linha = skill.split('\n').find((l) => l.startsWith('Conduz a fila'));
  const citadas = [...linha.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((m) => m[1]);
  assert.deepEqual(citadas.sort(), Object.keys(ferramentas).sort());
});

test('o instalador separa --quieto do destino e de --codex/--antigravity', async () => {
  const { analisarArgs, destinoPara } = await import('../scripts/instalar-skill.mjs');
  assert.deepEqual(analisarArgs(['--quieto']), { alvo: undefined, quieto: true });
  assert.deepEqual(analisarArgs(['--quieto', '--codex']), { alvo: '--codex', quieto: true });
  assert.deepEqual(analisarArgs(['C:/tmp/skills']), { alvo: 'C:/tmp/skills', quieto: false });
  // endsWith: no Windows o resolve() põe a letra da unidade na frente.
  assert.ok(destinoPara(analisarArgs(['--quieto']).alvo, {}, '/casa').replace(/\\/g, '/').endsWith('/casa/.claude/skills/tarefas-projetos'));
});
