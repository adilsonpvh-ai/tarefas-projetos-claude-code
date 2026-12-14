#!/usr/bin/env node
// MCP "tarefas-projetos": fila de tarefas de projetos no Notion para o Claude Code.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as notion from './notion.js';
import { pickNext, orientacao } from './queue.js';

const run = promisify(execFile);
// O Claude Code põe estas instruções no system prompt de toda sessão com o plugin, mesmo sem a skill carregada.
const INSTRUCOES = [
  'Antes de executar qualquer card ("faça o TAR-N", "o próximo", "os em andamento"), leia sem iniciar: ler_tarefa(tar) ou proxima_tarefa(projeto), que por padrão não mudam o status.',
  'Mostre ao usuário o antes_de_executar devolvido: a linha, terminada com "Esta sessão está em <modelo atual>.", e as skills e MCP do card, dizendo quais não estão disponíveis nesta sessão e precisam ser instalados ou conectados.',
  'Pare e espere o ok do usuário, mesmo que a sessão já esteja no modelo recomendado. Não inicie, não marque "Em andamento" e não edite nada antes disso.',
  'Depois do ok: iniciar_tarefa(tar) se o card estiver "A fazer", e então execute o prompt. Vários cards pedidos: uma orientação por card, na ordem de execução, e espere o ok para o primeiro.',
].join('\n');
const server = new McpServer({ name: 'tarefas-projetos', version: '2.4.0' }, { instructions: INSTRUCOES });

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

tool('proxima_tarefa', 'Devolve a próxima tarefa de um projeto, sem mudar o status. Primeiro retoma um card "Em andamento" (interrompido ou PARCIAL, com retomada: true); senão, o primeiro "A fazer" com todas as dependências "Concluída" ou "Arquivada". Traz o prompt completo e antes_de_executar (IA recomendada, skills e MCP), que deve ser mostrado ao usuário antes de executar.', {
  projeto: z.string().describe('Nome (ou parte do nome) do projeto'),
  iniciar: z.boolean().optional().describe('Padrão false. true marca a tarefa "Em andamento": só depois que o usuário viu antes_de_executar e deu o ok.'),
}, async ({ projeto, iniciar = false }) => {
  const p = await notion.resolveProject(projeto);
  const tasks = await notion.tasksOfProject(p.id);
  const todo = tasks.filter((t) => t.status === 'A fazer');
  const bodies = new Map();
  for (const t of tasks.filter((x) => x.status === 'A fazer' || x.status === 'Em andamento')) bodies.set(t.numero, await notion.readBody(t.page_id));
  const depsOf = (t) => notion.parseDeps(bodies.get(t.numero).texto).filter((n) => n !== t.numero);
  const { next, retomada, blocked } = pickNext(tasks, depsOf);
  if (!next) return { projeto: p.nome, proxima: null, motivo: todo.length ? 'Todas as tarefas "A fazer" esperam dependências.' : 'Nenhuma tarefa "A fazer".', bloqueadas: blocked };
  const body = bodies.get(next.numero);
  if (iniciar) next.status = await startIfTodo(next);
  const retomar = retomada ? 'Card já estava "Em andamento" (interrompido ou PARCIAL): rode conferir_tarefa para ver o que já foi feito e continue só o que falta. ' : '';
  const executar = 'Siga o prompt; ao terminar chame conferir_tarefa e depois fechar_tarefa, sem esperar pedido do usuário.';
  return { projeto: p.nome, retomada, proxima: { ...next, depende_de: depsOf(next).map((n) => `TAR-${n}`), prompt: body.prompt, criterios: body.criterios.map((c) => c.texto) }, bloqueadas: blocked,
    ...(iniciar ? { como_seguir: retomar + executar } : { antes_de_executar: orientacao(next, body.prompt), como_seguir: comoSeguirSemIniciar(next, retomar + executar) }) };
});

// Leitura sem iniciar: o card só começa depois do ok do usuário à orientação.
function comoSeguirSemIniciar(t, depois) {
  return 'PARE: mostre antes_de_executar ao usuário e espere o ok, sem executar nem mudar o status. Depois do ok: '
    + (t.status === 'A fazer' ? 'iniciar_tarefa; ' : '') + depois;
}

tool('ler_tarefa', 'Lê um card pelo TAR-N: propriedades, prompt completo, critérios de aceite e, para card "A fazer" ou "Em andamento", antes_de_executar (IA recomendada, skills e MCP), que deve ser mostrado ao usuário antes de executar. Com iniciar: true, um card "A fazer" vira "Em andamento".', {
  tar: z.string().describe('Ex.: "TAR-216"'),
  iniciar: z.boolean().optional().describe('true só depois que o usuário viu antes_de_executar e deu o ok; omita para ler, conferir ou mostrar a orientação.'),
}, async ({ tar, iniciar = false }) => {
  const page = await notion.findTask(tar);
  const body = await notion.readBody(page.id);
  const t = notion.shapeTask(page);
  if (iniciar) t.status = await startIfTodo(t);
  const aberto = !iniciar && (t.status === 'A fazer' || t.status === 'Em andamento');
  return { ...t, depende_de: notion.parseDeps(body.texto).map((n) => `TAR-${n}`), prompt: body.prompt, criterios: body.criterios.map(({ texto, feito }) => ({ texto, feito })), corpo: body.prompt ? undefined : body.texto,
    ...(aberto && { antes_de_executar: orientacao(t, body.prompt ?? body.texto), como_seguir: comoSeguirSemIniciar(t, 'siga o prompt; ao terminar chame conferir_tarefa e depois fechar_tarefa.') }) };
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
  const status = await notion.closeTask(page.id, body.criterios, { veredito, atendidos: criterios_atendidos, oQueFalta: o_que_falta });
  return `${t.tar} → ${status}`;
});

await server.connect(new StdioServerTransport());
