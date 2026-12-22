// Ferramentas do MCP "tarefas-projetos": cada uma é {description, shape, fn}. O server.js só registra e conecta no stdio,
// então os testes chamam as funções daqui direto, com o fetch do plane.js simulado.
import { z } from 'zod';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import * as plane from './plane.js';
import { pickNext, orientacao } from './queue.js';

const run = promisify(execFile);

export const ferramentas = {};
const tool = (name, description, shape, fn) => { ferramentas[name] = { description, shape, fn }; };

// Dependência com sigla que não é de projeto do workspace é ignorada, mas não em silêncio: pode ser sigla digitada errada ou projeto novo.
const avisoIgnoradas = (ids) => (ids.length ? { dependencias_ignoradas: ids } : {});

// Card "A fazer" vira "Em andamento" ao começar; outros status ficam como estão.
async function startIfTodo(t) {
  if (t.status !== 'A fazer') return t.status;
  return plane.setStatus(t, 'Em andamento');
}

tool('listar_projetos', 'Lista os projetos (sistemas) do workspace do Plane, com a sigla usada nos IDs das etapas.', {}, () => plane.listProjects());

// Projeto do Plane de uma pasta de repositório (marcador "Plane: SIGLA", Origem, nome da pasta). Recusa se não achar ou houver mais de um.
async function projetoDoRepo(repo) {
  let sigla;
  for (const arq of ['CLAUDE.md', 'AGENTS.md']) {
    const txt = await readFile(join(repo, arq), 'utf8').catch((e) => { if (e.code !== 'ENOENT') throw e; return ''; });
    sigla = txt.match(/^\s*(?:[-*]\s*)?Plane:\s*([A-Za-z][A-Za-z0-9]*)\s*$/m)?.[1];
    if (sigla) break;
  }
  const remote = (await run('git', ['-C', repo, 'remote', 'get-url', 'origin']).catch(() => ({ stdout: '' }))).stdout.trim(); // sem remoto não é erro
  return plane.casarProjeto(await plane.listProjects(), { sigla, pasta: basename(resolve(repo)), remote });
}

// Escopo da sessão: o projeto do repositório onde o Claude Code está aberto (raiz do git, ou a pasta de trabalho).
// Com escopo, nenhuma ferramenta lê nem grava card de outro projeto. Sem escopo (pasta sem projeto, ou fora de repositório),
// não bloqueia: projeto_do_repositorio e criar_projeto tratam o sistema novo.
// shortcut: lê a pasta da sessão do ambiente do servidor (CLAUDE_PROJECT_DIR ou cwd); troque se o Claude Code deixar de passá-la.
async function escopo() {
  const dir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const raiz = (await run('git', ['-C', dir, 'rev-parse', '--show-toplevel']).catch(() => ({ stdout: '' }))).stdout.trim() || dir;
  return (await projetoDoRepo(raiz).catch(() => null))?.projeto ?? null;
}

async function recusaSeForaDoEscopo(sigla, nome) {
  const esc = await escopo();
  if (esc && esc.sigla.toUpperCase() !== String(sigla).toUpperCase()) {
    throw new Error(`Esta sessão é do projeto ${esc.nome} (${esc.sigla}); não leio nem gravo card de ${nome ?? sigla}. Abra o Claude Code na pasta do outro sistema.`);
  }
}
const projetoDoEscopo = async (nome) => { const p = await plane.resolveProject(nome); await recusaSeForaDoEscopo(p.sigla, p.nome); return p; };
const cardDoEscopo = async (tar) => { await recusaSeForaDoEscopo(plane.parseTar(tar).sigla); return plane.findTask(tar); };

tool('projeto_do_repositorio', 'Descobre o projeto do Plane do repositório aberto, para criar e listar cards só nele. Procura a sigla marcada no CLAUDE.md/AGENTS.md ("Plane: APP"), depois a linha Origem da descrição do projeto (pasta ou remoto git), depois nome ou sigla igual ao da pasta. Se não achar ou houver mais de um, recusa: pergunte ao usuário, não escolha.', {
  repo: z.string().describe('Caminho absoluto da pasta do repositório (a pasta de trabalho da sessão)'),
}, async ({ repo }) => {
  const { projeto, como } = await projetoDoRepo(repo);
  return { projeto: projeto.nome, sigla: projeto.sigla, achado_por: como, use_em: 'listar_tarefas, proxima_tarefa, opcoes_projeto e criar_tarefa deste repositório' };
});

tool('criar_projeto', 'Cria o projeto do Plane de um sistema novo (um projeto por sistema), com a descrição no padrão: Status, Origem, Stack, Ferramenta de destino. Use só quando projeto_do_repositorio não achou projeto e o usuário confirmou nome, sigla e origem. Cria também os states A fazer, Em andamento, Concluída, Arquivada e Cancelada que o projeto não tiver (devolve os criados em states_criados). Recusa nome ou sigla que já existem.', {
  nome: z.string().describe('Nome do sistema, ex.: "Pagamentos IAAMO"'),
  sigla: z.string().describe('Sigla do projeto: de 2 a 12 letras ou números maiúsculos (o ideal é 2 a 5). Vira o prefixo dos cards (APP-12) e não muda depois.'),
  origem: z.string().describe('Caminho absoluto da pasta do repositório (ou URL do remoto): é por ela que projeto_do_repositorio acha o projeto depois'),
  stack: z.string().optional(),
  ferramenta_destino: z.string().optional().describe('Onde os prompts vão rodar, ex.: "Claude Code", "Lovable"'),
}, (a) => plane.createProject(a));

tool('listar_tarefas', 'Lista os cards de um projeto, com o ID do Plane (SIGLA-N), status e dependências. Use para ver a fila.', {
  projeto: z.string().describe('Nome, parte do nome ou sigla do projeto, ex.: "Pagamentos IAAMO" ou "APP"'),
  status: z.enum(plane.STATUSES).optional().describe('Filtra por status'),
}, async ({ projeto, status }) => {
  const p = await projetoDoEscopo(projeto);
  const tasks = (await plane.tasksOfProject(p.id)).filter((t) => !status || t.status === status);
  tasks.sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { numeric: true }));
  return { projeto: p.nome, sigla: p.sigla, total: tasks.length, tarefas: tasks.map(({ tar, nome, status: s, severidade, url }) => ({ tar, nome, status: s, severidade, url })) };
});

tool('proxima_tarefa', 'Devolve a próxima tarefa de um projeto, sem mudar o status. Primeiro retoma um card "Em andamento" (interrompido ou PARCIAL, com retomada: true); senão, o primeiro "A fazer" com todas as dependências "Concluída" ou "Arquivada". Traz o prompt completo e antes_de_executar (IA recomendada, skills e MCP), que deve ser mostrado ao usuário antes de executar.', {
  projeto: z.string().describe('Nome, parte do nome ou sigla do projeto'),
  iniciar: z.boolean().optional().describe('Padrão false. true marca a tarefa "Em andamento": só depois que o usuário viu antes_de_executar e deu o ok.'),
}, async ({ projeto, iniciar = false }) => {
  const p = await projetoDoEscopo(projeto);
  const tasks = await plane.tasksOfProject(p.id);
  const todo = tasks.filter((t) => t.status === 'A fazer');
  const bodies = new Map();
  for (const t of tasks.filter((x) => x.status === 'A fazer' || x.status === 'Em andamento')) bodies.set(t.tar, plane.readBody(t));
  const siglas = await plane.siglasDoWorkspace();
  const depsOf = (t) => plane.parseDeps(bodies.get(t.tar).texto, siglas).filter((id) => id !== t.tar);
  const ignoradasDe = (t, deps) => plane.parseDeps(bodies.get(t.tar).texto).filter((id) => id !== t.tar && !deps.includes(id));
  const { next, retomada, blocked } = pickNext(tasks, depsOf);
  if (!next) return { projeto: p.nome, proxima: null, motivo: todo.length ? 'Todas as tarefas "A fazer" esperam dependências.' : 'Nenhuma tarefa "A fazer".', bloqueadas: blocked };
  const body = bodies.get(next.tar);
  if (iniciar) await startIfTodo(next);
  const retomar = retomada ? 'Card já estava "Em andamento" (interrompido ou PARCIAL): rode conferir_tarefa para ver o que já foi feito e continue só o que falta. ' : '';
  const executar = 'Siga o prompt; ao terminar chame conferir_tarefa e depois fechar_tarefa, sem esperar pedido do usuário.';
  return { projeto: p.nome, retomada, proxima: { ...next, depende_de: depsOf(next), ...avisoIgnoradas(ignoradasDe(next, depsOf(next))), prompt: body.prompt, ...(body.promptCompleto ? {} : { corpo: body.texto }), criterios: body.criterios.map((c) => c.texto) }, bloqueadas: blocked,
    ...(iniciar ? { como_seguir: retomar + executar } : { antes_de_executar: orientacao(next, body.prompt), como_seguir: comoSeguirSemIniciar(next, retomar + executar) }) };
});

// Leitura sem iniciar: o card só começa depois do ok do usuário à orientação.
function comoSeguirSemIniciar(t, depois) {
  return 'PARE: mostre antes_de_executar ao usuário e espere o ok, sem executar nem mudar o status. Depois do ok: '
    + (t.status === 'A fazer' ? 'iniciar_tarefa; ' : '') + depois;
}

tool('ler_tarefa', 'Lê um card pelo ID do Plane (SIGLA-N): propriedades, prompt completo, critérios de aceite e, para card "A fazer" ou "Em andamento", antes_de_executar (IA recomendada, skills e MCP), que deve ser mostrado ao usuário antes de executar. Com iniciar: true, um card "A fazer" vira "Em andamento".', {
  tar: z.string().describe('Ex.: "APP-12"'),
  iniciar: z.boolean().optional().describe('true só depois que o usuário viu antes_de_executar e deu o ok; omita para ler, conferir ou mostrar a orientação.'),
}, async ({ tar, iniciar = false }) => {
  const t = await cardDoEscopo(tar);
  const body = plane.readBody(t);
  if (iniciar) await startIfTodo(t);
  const aberto = !iniciar && (t.status === 'A fazer' || t.status === 'Em andamento');
  const deps = plane.parseDeps(body.texto, await plane.siglasDoWorkspace()).filter((id) => id !== t.tar);
  return { ...t, depende_de: deps, ...avisoIgnoradas(plane.parseDeps(body.texto).filter((id) => id !== t.tar && !deps.includes(id))), prompt: body.prompt, criterios: body.criterios.map(({ texto, feito }) => ({ texto, feito })), corpo: body.promptCompleto ? undefined : body.texto,
    ...(aberto && { antes_de_executar: orientacao(t, body.prompt ?? body.texto), como_seguir: comoSeguirSemIniciar(t, 'siga o prompt; ao terminar chame conferir_tarefa e depois fechar_tarefa.') }) };
});

tool('iniciar_tarefa', 'Marca o card como "Em andamento". Só aceita card "A fazer".', {
  tar: z.string(),
}, async ({ tar }) => {
  const t = await cardDoEscopo(tar);
  if (t.status !== 'A fazer') throw new Error(`${t.tar} está "${t.status}"; só inicio card "A fazer".`);
  await plane.setStatus(t, 'Em andamento');
  return `${t.tar} → Em andamento`;
});

const corpoShape = {
  problema: z.string().describe('Problema e impacto, com evidência (arquivo:linha ou tela)'),
  depende_de: z.string().optional().describe('IDs do Plane das etapas anteriores, ex.: "APP-10 e APP-11", ou vazio'),
  prompt: z.string().min(200).describe('Prompt completo no ESQUELETO da skill. Use "TAR-N" onde entra o ID do próprio card (COMMITS e AVISO NO CHAT): é trocado pelo ID real do Plane (ex.: APP-12).'),
  criterios: z.array(z.string()).min(1).describe('Critérios de aceite verificáveis'),
  validacao: z.string().describe('Comandos ou checagens de validação'),
};

tool('opcoes_projeto', 'Mostra o que o projeto aceita num card novo e o contexto dele: descrição do projeto no Plane (Origem, Stack, Ferramenta de destino) e os valores de Área, Especialista e Tipo de prompt (o padrão mais os valores das labels do próprio projeto). Chame antes de criar_tarefa.', {
  projeto: z.string().describe('Nome, parte do nome ou sigla do projeto'),
}, async ({ projeto }) => {
  const p = await projetoDoEscopo(projeto);
  const o = await plane.opcoesDoProjeto(p.id);
  return { projeto: p.nome, sigla: p.sigla, descricao: p.descricao, opcoes: { area: o.area.valores, especialista: o.especialista.valores, prompt_tipo: o.prompt_tipo.valores, severidade: ['Crítico', 'Alto', 'Médio', 'Baixo'] }, origem_das_opcoes: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { padrao: plane.OPCOES_PADRAO[k], extras_do_projeto: v.do_projeto }])) };
});

tool('criar_tarefa', 'Cria um work item no projeto do Plane com state do grupo "unstarted" (A fazer), lê o ID gerado (SIGLA-N) e grava o corpo (problema, prompt em bloco de código, critérios em lista de marcar e validação). Crie na ordem de dependência.', {
  projeto: z.string(),
  nome: z.string().describe('Título no padrão "<código> · <tarefa>", ex.: "DB4 · Visão Geral: acertar espaçamentos"'),
  severidade: z.enum(['Crítico', 'Alto', 'Médio', 'Baixo']),
  area: z.string().describe('Uma das áreas do projeto (veja opcoes_projeto), ex.: "Código" ou "Visual"'),
  especialista: z.string().describe('Um dos especialistas do projeto (veja opcoes_projeto), ex.: "QA"'),
  prompt_tipo: z.string().describe('Um dos tipos de prompt do projeto (veja opcoes_projeto), ex.: "Prompt 2 - Código"'),
  onde: z.string().describe('Arquivos e linhas, ou telas'),
  ia_recomendada: z.string().optional().describe('Modelo e esforço para executar no Claude Code, ex.: "Sonnet 5.5 · Medium". Vai numa linha da descrição do work item.'),
  ...corpoShape,
}, async (a) => {
  const p = await projetoDoEscopo(a.projeto);
  for (const sec of plane.SECOES_PROMPT) {
    if (!a.prompt.includes(sec)) throw new Error(`O prompt não tem a seção "${sec}" do esqueleto.`);
  }
  const r = await plane.createTask({ projectId: p.id, nome: a.nome, severidade: a.severidade, area: a.area, especialista: a.especialista, prompt_tipo: a.prompt_tipo, onde: a.onde, ia_recomendada: a.ia_recomendada,
    corpo: { problema: a.problema, depende_de: a.depende_de, prompt: a.prompt, criterios: a.criterios, validacao: a.validacao } });
  return { projeto: p.nome, ...r, status: 'A fazer' };
});

tool('conferir_tarefa', 'Confere um card contra o repositório (somente leitura): commits que citam o ID do Plane, se existe "fecha SIGLA-N", arquivos tocados e alterações ainda não commitadas. Devolve também os critérios para você verificar um a um no código.', {
  tar: z.string(),
  repo: z.string().describe('Caminho absoluto da pasta do repositório git'),
}, async ({ tar, repo }) => {
  const t = await cardDoEscopo(tar);
  const body = plane.readBody(t);
  const gitRaw = async (...args) => (await run('git', ['-C', repo, ...args], { maxBuffer: 4e6 })).stdout;
  const git = async (...args) => (await gitRaw(...args)).trim();
  // ID inteiro: não precedido de letra, número ou hífen (WEBAPP-1) e não seguido de dígito (APP-12).
  const log = await git('log', '--all', '--extended-regexp', `--grep=(^|[^A-Za-z0-9-])${t.tar}([^0-9]|$)`, '--format=%h|%cI|%s');
  const commits = log ? log.split('\n').map((l) => { const [hash, data, ...m] = l.split('|'); return { hash, data, mensagem: m.join('|') }; }) : [];
  const files = new Set();
  for (const c of commits) (await git('show', '--name-only', '--format=', c.hash)).split('\n').filter(Boolean).forEach((f) => files.add(f));
  const fechado = commits.some((c) => new RegExp(`fecha\\s+${t.tar}\\b`, 'i').test(c.mensagem));
  const pendente = (await gitRaw('status', '--short')).replace(/\s+$/, ''); // sem trim() no início: " M arquivo" perderia o espaço da 1ª linha
  return {
    tar: t.tar, nome: t.nome, status_no_plane: t.status,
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
  reabrir: z.boolean().optional().describe('true só com pedido explícito do usuário: permite mexer num card já Concluída.'),
}, async ({ tar, veredito, criterios_atendidos = [], o_que_falta, reabrir = false }) => {
  const t = await cardDoEscopo(tar);
  if (t.status === 'Arquivada') throw new Error(`${t.tar} está Arquivada (Cancelled); não altero.`);
  if (t.status === 'Concluída' && !reabrir) throw new Error(`${t.tar} já está Concluída; só reabro com reabrir: true, a pedido explícito do usuário.`);
  const body = plane.readBody(t);
  const status = await plane.closeTask(t, body.criterios, { veredito, atendidos: criterios_atendidos, oQueFalta: o_que_falta });
  return `${t.tar} → ${status}`;
});
