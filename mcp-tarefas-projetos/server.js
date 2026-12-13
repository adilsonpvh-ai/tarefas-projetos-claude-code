#!/usr/bin/env node
// MCP "tarefas-projetos": fila de tarefas de projetos no Notion para o Claude Code.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as notion from './notion.js';
import { pickNext } from './queue.js';

const run = promisify(execFile);
const server = new McpServer({ name: 'tarefas-projetos', version: '2.2.0' });

const ok = (data) => ({ content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
const fail = (err) => ({ isError: true, content: [{ type: 'text', text: `Erro: ${err.message}` }] });
const tool = (name, description, shape, fn) => server.registerTool(name, { description, inputSchema: shape },
  async (args) => { try { return ok(await fn(args)); } catch (err) { return fail(err); } });

// Card "A fazer" vira "Em andamento" ao começar; outros status ficam como estão.
async function startIfTodo(t) {
  if (t.status !== 'A fazer') return t.status;
  await notion.setStatus(t.page_id, 'Em andamento');
  return 'Em andamento';
}

tool('listar_projetos', 'Lista os projetos (sistemas) registrados no Notion.', {}, () => notion.listProjects());

tool('listar_tarefas', 'Lista os cards de um projeto, com TAR-N, status e dependências, e diz se a revisão pelo Codex está ativada (revisao_codex). Use para ver a fila.', {
  projeto: z.string().describe('Nome (ou parte do nome) do projeto, ex.: "Pagamentos IAAMO"'),
  status: z.enum(notion.STATUSES).optional().describe('Filtra por status'),
}, async ({ projeto, status }) => {
  const p = await notion.resolveProject(projeto);
  const tasks = (await notion.tasksOfProject(p.id)).filter((t) => !status || t.status === status);
  tasks.sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { numeric: true }));
  return { projeto: p.nome, revisao_codex: codexReviewOn(), total: tasks.length, tarefas: tasks.map(({ tar, nome, status: s, severidade, url }) => ({ tar, nome, status: s, severidade, url })) };
});

tool('proxima_tarefa', 'Devolve a próxima tarefa liberada de um projeto: status "A fazer" e todas as dependências "Concluída" ou "Arquivada". Traz o prompt completo do card e já o marca "Em andamento" (iniciar: false só para espiar a fila).', {
  projeto: z.string().describe('Nome (ou parte do nome) do projeto'),
  iniciar: z.boolean().optional().describe('Padrão true: marca a tarefa devolvida como "Em andamento". false só quando o usuário quer apenas ver, sem executar.'),
}, async ({ projeto, iniciar = true }) => {
  const p = await notion.resolveProject(projeto);
  const tasks = await notion.tasksOfProject(p.id);
  const todo = tasks.filter((t) => t.status === 'A fazer');
  const bodies = new Map();
  for (const t of todo) bodies.set(t.numero, await notion.readBody(t.page_id));
  const depsOf = (t) => notion.parseDeps(bodies.get(t.numero).texto).filter((n) => n !== t.numero);
  const { next, blocked } = pickNext(tasks, depsOf);
  if (!next) return { projeto: p.nome, proxima: null, motivo: todo.length ? 'Todas as tarefas "A fazer" esperam dependências.' : 'Nenhuma tarefa "A fazer".', bloqueadas: blocked };
  const body = bodies.get(next.numero);
  if (iniciar) next.status = await startIfTodo(next);
  return { projeto: p.nome, proxima: { ...next, depende_de: depsOf(next).map((n) => `TAR-${n}`), prompt: body.prompt, criterios: body.criterios.map((c) => c.texto) }, bloqueadas: blocked,
    como_seguir: 'Siga o prompt; ao terminar chame conferir_tarefa e depois fechar_tarefa, sem esperar pedido do usuário.' };
});

tool('ler_tarefa', 'Lê um card pelo TAR-N: propriedades, prompt completo e critérios de aceite. Com iniciar: true (para executar o card), um card "A fazer" vira "Em andamento".', {
  tar: z.string().describe('Ex.: "TAR-216"'),
  iniciar: z.boolean().optional().describe('true quando o card vai ser executado agora; omita para só ler ou conferir.'),
}, async ({ tar, iniciar = false }) => {
  const page = await notion.findTask(tar);
  const body = await notion.readBody(page.id);
  const t = notion.shapeTask(page);
  if (iniciar) t.status = await startIfTodo(t);
  return { ...t, depende_de: notion.parseDeps(body.texto).map((n) => `TAR-${n}`), prompt: body.prompt, criterios: body.criterios.map(({ texto, feito }) => ({ texto, feito })), corpo: body.prompt ? undefined : body.texto };
});

tool('iniciar_tarefa', 'Marca o card como "Em andamento". Só aceita card "A fazer".', {
  tar: z.string(),
}, async ({ tar }) => {
  const page = await notion.findTask(tar);
  const t = notion.shapeTask(page);
  if (t.status !== 'A fazer') throw new Error(`${t.tar} está "${t.status}"; só inicio card "A fazer".`);
  await notion.setStatus(page.id, 'Em andamento');
  return `${t.tar} → Em andamento`;
});

const corpoShape = {
  problema: z.string().describe('Problema e impacto, com evidência (arquivo:linha ou tela)'),
  depende_de: z.string().optional().describe('Ex.: "TAR-214 e TAR-215" ou vazio'),
  prompt: z.string().min(200).describe('Prompt completo no ESQUELETO da skill. Use "TAR-N" onde entra o número do próprio card (COMMITS e AVISO NO CHAT): é trocado pelo número real.'),
  criterios: z.array(z.string()).min(1).describe('Critérios de aceite verificáveis'),
  validacao: z.string().describe('Comandos ou checagens de validação'),
  prints: z.array(z.string()).max(10).optional().describe('Caminhos absolutos de capturas de tela (png, jpg, webp ou gif, até 20 MB cada) do problema; vão anexadas ao card em "Evidência visual".'),
  revisao_codex: z.string().optional().describe('Parecer do Codex (codex-plugin-cc) sobre este card e o que foi ajustado. Obrigatório quando a revisão pelo Codex está ativada no plugin.'),
};

const codexReviewOn = () => process.env.TAREFAS_REVISAO_CODEX === 'true';

tool('criar_tarefa', 'Cria um card em "Tarefas de projetos" com status "A fazer", lê o TAR-N gerado e grava o corpo (problema, prompt em bloco de código, critérios em lista de marcar e validação). Crie na ordem de dependência.', {
  projeto: z.string(),
  nome: z.string().describe('Título no padrão "<código> · <tarefa>", ex.: "DB4 · Visão Geral: acertar espaçamentos"'),
  severidade: z.enum(['Crítico', 'Alto', 'Médio', 'Baixo']),
  area: z.enum(['Código', 'Visual']),
  especialista: z.enum(['Arquitetura', 'Front-end', 'Back-end', 'Banco de dados', 'Segurança', 'Performance', 'UI/UX', 'Acessibilidade', 'QA', 'DevOps']),
  prompt_tipo: z.enum(['Prompt 1 - Críticas', 'Prompt 2 - Código', 'Prompt 3 - Visual', 'Prompt 4 - Ajustes']),
  onde: z.string().describe('Arquivos e linhas, ou telas'),
  ia_recomendada: z.string().optional().describe('Modelo e esforço para executar no Claude Code, igual a uma opção da coluna "IA recomendada" da base (ex.: "Sonnet 5.5 · Medium"). Ignorado se a base não tiver a coluna.'),
  ...corpoShape,
}, async (a) => {
  if (codexReviewOn() && !a.revisao_codex?.trim()) {
    throw new Error('A revisão pelo Codex está ativada: antes de criar, peça ao agente codex:codex-rescue (somente leitura) que revise este card, aplique os ajustes e envie o parecer em "revisao_codex". Sem o codex-plugin-cc, desative a opção na configuração do plugin.');
  }
  const p = await notion.resolveProject(a.projeto);
  for (const sec of ['# PAPEL', '# CONTEXTO', '# OBJETIVO', '# TAREFAS', '# ESCOPO E PARADA', '# CRITÉRIOS DE ACEITE', '# VALIDAÇÃO', '# COMMITS', '# AVISO NO CHAT']) {
    if (!a.prompt.includes(sec)) throw new Error(`O prompt não tem a seção "${sec}" do esqueleto.`);
  }
  const r = await notion.createTask({ projectId: p.id, nome: a.nome, severidade: a.severidade, area: a.area, especialista: a.especialista, prompt_tipo: a.prompt_tipo, onde: a.onde, ia_recomendada: a.ia_recomendada,
    corpo: { problema: a.problema, depende_de: a.depende_de, prompt: a.prompt, criterios: a.criterios, validacao: a.validacao, revisao_codex: a.revisao_codex, prints: a.prints } });
  return { projeto: p.nome, ...r, status: 'A fazer' };
});

tool('conferir_tarefa', 'Confere um card contra o repositório (somente leitura): commits que citam o TAR-N, se existe "fecha TAR-N", arquivos tocados e alterações ainda não commitadas. Devolve também os critérios para você verificar um a um no código.', {
  tar: z.string(),
  repo: z.string().describe('Caminho absoluto da pasta do repositório git'),
}, async ({ tar, repo }) => {
  const page = await notion.findTask(tar);
  const t = notion.shapeTask(page);
  const body = await notion.readBody(page.id);
  const git = async (...args) => (await run('git', ['-C', repo, ...args], { maxBuffer: 4e6 })).stdout.trim();
  const log = await git('log', '--all', `--grep=${t.tar}\\b`, '--format=%h|%cI|%s');
  const commits = log ? log.split('\n').map((l) => { const [hash, data, ...m] = l.split('|'); return { hash, data, mensagem: m.join('|') }; }) : [];
  const files = new Set();
  for (const c of commits) (await git('show', '--name-only', '--format=', c.hash)).split('\n').filter(Boolean).forEach((f) => files.add(f));
  const fechado = commits.some((c) => new RegExp(`fecha\\s+${t.tar}\\b`, 'i').test(c.mensagem));
  const pendente = await git('status', '--short');
  return {
    tar: t.tar, nome: t.nome, status_no_notion: t.status,
    commits, tem_commit_de_fechamento: fechado, arquivos_tocados: [...files],
    nao_commitado: pendente ? pendente.split('\n') : [],
    criterios: body.criterios.map(({ texto, feito }) => ({ texto, marcado: feito })),
    leitura: !commits.length ? 'Nenhum commit cita este card: nada foi executado no código.'
      : fechado ? 'Há commit de fechamento. Confira cada critério no código antes de marcar Concluída.'
        : 'Há commits, mas sem "fecha": provavelmente parcial.',
  };
});

tool('fechar_tarefa', 'Registra o veredito da conferência no card. CONCLUIDA: marca todos os critérios e põe "Concluída" (exige que você tenha evidência de 100% dos critérios). PARCIAL: "Em andamento", marca os critérios atendidos e grava "O que falta". NAO_CONCLUIDA: "A fazer" e grava "O que falta".', {
  tar: z.string(),
  veredito: z.enum(['CONCLUIDA', 'PARCIAL', 'NAO_CONCLUIDA']),
  criterios_atendidos: z.array(z.number().int().min(1)).optional().describe('Números (1 = primeiro) dos critérios atendidos; obrigatório em PARCIAL'),
  o_que_falta: z.string().optional().describe('Uma linha por item; obrigatório em PARCIAL e NAO_CONCLUIDA'),
}, async ({ tar, veredito, criterios_atendidos = [], o_que_falta }) => {
  const page = await notion.findTask(tar);
  const t = notion.shapeTask(page);
  if (t.status === 'Arquivada') throw new Error(`${t.tar} está Arquivada; não altero.`);
  const body = await notion.readBody(page.id);
  if (veredito !== 'CONCLUIDA' && !o_que_falta) throw new Error('Informe o_que_falta.');
  const done = veredito === 'CONCLUIDA' ? body.criterios.map((_, i) => i + 1) : criterios_atendidos;
  for (const [i, c] of body.criterios.entries()) {
    const want = done.includes(i + 1);
    if (c.feito !== want && (want || veredito !== 'CONCLUIDA')) await notion.checkTodo(c.id, want);
  }
  const status = { CONCLUIDA: 'Concluída', PARCIAL: 'Em andamento', NAO_CONCLUIDA: 'A fazer' }[veredito];
  if (o_que_falta) await notion.appendNote(page.id, `O que falta (${new Date().toISOString().slice(0, 10)})`, o_que_falta);
  await notion.setStatus(page.id, status);
  return `${t.tar} → ${status}`;
});

await server.connect(new StdioServerTransport());
