// Ferramentas do MCP "tarefas-projetos": cada uma é {description, shape, fn}. O server.js só registra e conecta no stdio,
// então os testes chamam as funções daqui com um cofre temporário.
import { z } from 'zod';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import * as cofre from './obsidian.js';
import * as plane from './plane.js';
import { pickNext, bloqueios, orientacao, parseIA, detectarCliente } from './queue.js';

const run = promisify(execFile);
// No Windows o Node procura o executável no cwd antes do PATH: um git.exe dentro do repositório seria executado.
// Por isso o cwd é a pasta do próprio Node e o repositório vai no -C (NoDefaultCurrentDirectoryInExePath não serve: o Node 18 a ignora).
const rodaGit = (dir, args, opcoes) => run('git', ['-C', resolve(dir), ...args], { ...opcoes, cwd: dirname(process.execPath) });

let _clienteInfo = null;
// Registrado pelo server.js para ler clientInfo do handshake MCP; testes também podem injetar.
export const definirCliente = (fn) => { _clienteInfo = fn; };
const clienteDaSessao = () => detectarCliente({ clientInfo: _clienteInfo?.(), env: process.env });
const iaDaSessao = (raw) => {
  const c = clienteDaSessao();
  if (!c) return raw;
  const ia = parseIA(raw, c);
  return ia.ok ? ia.texto : raw;
};

export const ferramentas = {};
const tool0 = (name, description, shape, fn) => { ferramentas[name] = { description, shape, fn }; };
// Ferramentas de card que devolvem objeto ganham `aviso_escopo` quando a sessão não tem projeto próprio (ver escopo()).
const COM_AVISO = new Set(['listar_tarefas', 'proxima_tarefa', 'ler_tarefa', 'opcoes_projeto', 'criar_tarefa', 'gravar_diagnostico']);
const AVISO_SEM_PROJETO = 'Esta sessão não tem projeto próprio no cofre: o card pode ser de qualquer projeto. Confirme com o usuário que é o sistema certo antes de executar; para gravar num projeto existente é preciso selecionar_projeto, e iniciar_tarefa só funciona na sessão do repositório.';
const tool = (name, description, shape, fn) => tool0(name, description, shape, !COM_AVISO.has(name) ? fn : async (a) => {
  const r = await fn(a);
  return r && typeof r === 'object' && !Array.isArray(r) && !(await escopo()).projeto ? { ...r, aviso_escopo: AVISO_SEM_PROJETO } : r;
});

// Dependência com sigla que não é de projeto do cofre é ignorada, mas não em silêncio: pode ser sigla digitada errada ou projeto novo.
const avisoIgnoradas = (ids) => (ids.length ? { dependencias_ignoradas: ids } : {});

const iaShape = z.string(); // formato "<Modelo> · <Nível>" (um cliente ou vários separados por " | "), conferido por exigeIA
const formatoIA = 'Use "<Modelo> · <Nível>" para um cliente ou os três separados por " | ", ex.: "Sonnet 5.5 · High | GPT-6.2 Sol · High | Gemini 4 Neon · High" (famílias Claude, GPT e Gemini/Orchestrator; nível: Low, Medium, High, XHigh ou Max).';
const exigeIA = (v) => { if (!parseIA(v).ok) throw new Error(`IA recomendada inválida ("${v ?? ''}"). ${formatoIA}`); };

// Portão: o prompt de um card "A fazer" só sai de iniciar_tarefa (depois do ok do usuário); ler_tarefa e proxima_tarefa devolvem só a orientação.
const BLOQUEIO = 'O prompt só é liberado por iniciar_tarefa, depois que o usuário viu antes_de_executar e deu o ok. Não execute nada deste card antes disso.';
const conteudoDoCard = (t, body) => (t.status === 'A fazer'
  ? { prompt: null, prompt_bloqueado: BLOQUEIO }
  : { prompt: body.prompt, ...(body.promptCompleto ? {} : { corpo: body.texto }) });

tool('listar_projetos', 'Lista os projetos (sistemas) do cofre do Obsidian, com a sigla usada nos IDs das etapas.', {}, () => cofre.listProjects());

// Projeto do cofre de uma pasta de repositório (marcador "Obsidian: SIGLA", Origem, nome da pasta). Recusa se não achar ou houver mais de um.
async function projetoDoRepo(repo) {
  const marcas = [];
  for (const arq of ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md']) {
    const txt = await readFile(join(repo, arq), 'utf8').catch((e) => { if (e.code !== 'ENOENT') throw e; return ''; });
    for (const m of txt.matchAll(/^\s*(?:[-*]\s*)?Obsidian:\s*([A-Za-z][A-Za-z0-9]*)\s*$/gm)) marcas.push({ arq, sigla: m[1] });
  }
  // Falha fechada: com siglas diferentes não há como saber de qual projeto é a pasta.
  if (new Set(marcas.map((m) => m.sigla.toUpperCase())).size > 1) {
    throw new Error(`Marcadores "Obsidian:" conflitantes em ${repo}: ${marcas.map((m) => `${m.arq} (${m.sigla})`).join(', ')}. Deixe uma única sigla e tente de novo.`);
  }
  const { sigla, arq: arquivoSigla } = marcas[0] ?? {};
  const remote = (await rodaGit(repo, ['remote', 'get-url', 'origin']).catch(() => ({ stdout: '' }))).stdout.trim(); // sem remoto não é erro
  return cofre.casarProjeto(await cofre.listProjects(), { sigla, arquivoSigla, pasta: basename(resolve(repo)), remote });
}

// Escopo da sessão: o projeto do repositório onde o cliente está aberto (raiz do git, ou a pasta de trabalho).
// Com escopo, nenhuma ferramenta lê nem grava card de outro projeto.
// Sessão SEM projeto próprio (pasta de análise, sistema novo) é permitida de propósito, porque é o fluxo de analisar vários sistemas a partir de
// uma pasta comum; nesse caso as ferramentas de card devolvem `aviso_escopo` e gravar em projeto existente exige selecionar_projeto, e iniciar card exige sessão vinculada.
// Falha FECHADA: se o projeto da sessão não puder ser determinado (mais de um projeto combina, sigla do CLAUDE.md que não existe no cofre,
// erro de leitura), a ferramenta recusa em vez de liberar tudo.
// O Claude Code pode passar CLAUDE_PROJECT_DIR; no Codex e no Antigravity vale o cwd do servidor.
const raizGit = async (dir) => (await rodaGit(dir, ['rev-parse', '--show-toplevel']).catch(() => ({ stdout: '' }))).stdout.trim() || resolve(dir);
const pastaDaSessao = () => (process.env.CLAUDE_PROJECT_DIR ? { dir: process.env.CLAUDE_PROJECT_DIR, de: 'CLAUDE_PROJECT_DIR' } : { dir: process.cwd(), de: 'cwd do servidor' });

async function escopo() {
  const { dir, de } = pastaDaSessao();
  const raiz = await raizGit(dir);
  try {
    return { projeto: (await projetoDoRepo(raiz)).projeto, raiz, de };
  } catch (e) {
    if (e.code === 'SEM_PROJETO') return { projeto: null, raiz, de };
    throw new Error(`Não consegui determinar o projeto desta sessão (${raiz}, via ${de}): ${e.message}`);
  }
}

async function recusaSeForaDoEscopo(sigla, nome) {
  const esc = await escopo();
  if (esc.projeto && esc.projeto.sigla.toUpperCase() !== String(sigla).toUpperCase()) {
    throw new Error(`Esta sessão é do projeto ${esc.projeto.nome} (${esc.projeto.sigla}); não leio nem gravo card de ${nome ?? sigla}. Abra o cliente na pasta do outro sistema.`);
  }
  return esc;
}
const projetoDoEscopo = async (nome) => { const p = await cofre.resolveProject(nome); await recusaSeForaDoEscopo(p.sigla, p.nome); return p; };
const cardDoEscopo = async (tar) => { await recusaSeForaDoEscopo(cofre.parseTar(tar).sigla); return cofre.findTask(tar); };

// Sessão sem projeto próprio só grava no projeto escolhido por selecionar_projeto. A escolha vive neste processo (um por sessão do cliente),
// guardada pela pasta do projeto no cofre. Como o aprovado: true, o servidor não prova que foi o usuário quem confirmou.
let pastaSelecionada = null;
async function exigeSelecao(p) {
  if ((await escopo()).projeto || pastaSelecionada === p.pasta) return; // sessão vinculada já é restrita ao próprio projeto
  throw new Error(`Esta sessão não tem projeto próprio no cofre: antes de gravar em ${p.nome} (${p.sigla}), confirme o projeto com o usuário e chame selecionar_projeto("${p.sigla}", confirmado: true).`);
}
const projetoParaGravar = async (nome) => { const p = await projetoDoEscopo(nome); await exigeSelecao(p); return p; };

// Cópia no Plane (opcional). O status que vem de lá só é gravado no projeto da sessão (ou no selecionado).
async function podeGravar(p) {
  const { projeto } = await escopo();
  return projeto ? projeto.sigla === p.sigla : pastaSelecionada === p.pasta;
}
async function sincroniza(p) {
  if (!plane.configurado()) return plane.avisoDeConfiguracao();
  if (!(await podeGravar(p))) return `Status do Plane não conferido: esta sessão não tem projeto próprio (selecionar_projeto("${p.sigla}", confirmado: true)).`;
  return plane.sincronizar(p);
}
const comPlane = (r, aviso) => (aviso ? { ...r, aviso_plane: aviso } : r);

// Arquivo não pode se repetir entre partes abertas da mesma onda: agentes em paralelo escreveriam um por cima do outro.
// shortcut: compara o caminho exato; pasta ou glob que englobe o arquivo não é detectado.
async function recusaConflitoDeArquivos(p, partes) {
  if (!partes.length) return;
  const ocupado = new Map();
  for (const t of await cofre.tasksOfProject(p.id)) {
    if (t.status !== 'A fazer' && t.status !== 'Em andamento') continue;
    let orca;
    try { orca = cofre.orcaDoCard(t); } catch (e) { throw new Error(`${t.tar}: ${e.message}`); }
    for (const x of orca?.partes ?? []) for (const a of x.arquivos) ocupado.set(`${x.onda}|${a}`, `${t.tar}-${x.tipo}`);
  }
  for (const x of partes) {
    for (const a of x.arquivos) {
      const chave = `${x.onda}|${a}`;
      if (ocupado.has(chave)) throw new Error(`A parte ${x.tipo} usa "${a}", que já é de ${ocupado.get(chave)} na onda ${x.onda}: mude a onda ou o arquivo.`);
      ocupado.set(chave, `este card (${x.tipo})`);
    }
  }
}

// Iniciar libera o prompt para execução: só na sessão do próprio repositório, mesmo com projeto selecionado.
async function exigeVinculo(p) {
  const { projeto, raiz, de } = await escopo();
  if (projeto) return;
  throw new Error(`Só inicio card em sessão vinculada ao projeto ${p.nome} (${p.sigla}): esta (${raiz}, via ${de}) não tem projeto próprio. Abra o cliente na pasta do repositório do sistema, com "Obsidian: ${p.sigla}" no CLAUDE.md, AGENTS.md ou GEMINI.md; no Codex e no Antigravity, aponte o cwd do MCP para essa pasta.`);
}

tool('projeto_do_repositorio', 'Descobre o projeto do cofre do Obsidian do repositório aberto, para criar e listar cards só nele. Procura a sigla marcada no CLAUDE.md/AGENTS.md/GEMINI.md ("Obsidian: APP"), depois a linha Origem da descrição do projeto (pasta ou remoto git), depois nome ou sigla igual ao da pasta. Se não achar ou houver mais de um, recusa: pergunte ao usuário, não escolha.', {
  repo: z.string().describe('Caminho absoluto da pasta do repositório (a pasta de trabalho da sessão)'),
}, async ({ repo }) => {
  const { projeto, como } = await projetoDoRepo(repo);
  const { raiz, de } = await escopo().catch(() => ({}));
  return { projeto: projeto.nome, sigla: projeto.sigla, progresso: (await cofre.progressoDoProjeto(projeto.id)).texto, achado_por: como, pasta_da_sessao: raiz ?? null, pasta_da_sessao_vem_de: de ?? null, use_em: 'listar_tarefas, proxima_tarefa, opcoes_projeto e criar_tarefa deste repositório' };
});

tool('sugerir_projeto', 'Deriva do repositório o nome, a sigla, a origem e a stack de um projeto novo, sem gravar nada. Use quando projeto_do_repositorio não achou projeto: mostre ao usuário UMA linha ("Nome: X · Sigla: Y · Origem: Z") e só chame criar_projeto depois do ok dele (ele pode trocar nome ou sigla).', {
  repo: z.string().describe('Caminho absoluto da pasta do repositório'),
}, async ({ repo }) => {
  const pkg = JSON.parse(await readFile(join(repo, 'package.json'), 'utf8').catch(() => '{}'));
  const remote = (await rodaGit(repo, ['remote', 'get-url', 'origin']).catch(() => ({ stdout: '' }))).stdout.trim();
  const bruto = String(pkg.name || basename(remote).replace(/\.git$/, '') || basename(resolve(repo))).replace(/^@[^/]+\//, '');
  const nome = bruto.replace(/[-_.]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  const projetos = await cofre.listProjects();
  const dep = { ...pkg.dependencies, ...pkg.devDependencies };
  const stack = [pkg.name && 'Node', ...['react', 'next', 'vue', 'express', 'typescript'].filter((d) => dep[d]).map((d) => d[0].toUpperCase() + d.slice(1))].filter(Boolean).join(', ') || undefined;
  return {
    nome, sigla: cofre.siglaSugerida(nome, new Set(projetos.map((p) => p.sigla.toUpperCase()))), origem: remote || resolve(repo), stack,
    proximo_passo: 'Confirme nome e sigla com o usuário em uma linha; depois chame criar_projeto com estes valores. Ofereça acrescentar "Obsidian: SIGLA" ao arquivo de instruções do cliente no repositório (AGENTS.md, GEMINI.md ou CLAUDE.md).',
  };
});

tool('criar_projeto', 'Cria o projeto de um sistema novo no cofre do Obsidian: uma pasta com o nome do sistema e a nota _projeto.md (Status, Origem, Stack, Ferramenta de destino). Use só quando projeto_do_repositorio não achou projeto e o usuário confirmou nome, sigla e origem. Recusa nome ou sigla que já existem.', {
  nome: z.string().describe('Nome do sistema, ex.: "Pagamentos IAAMO"'),
  sigla: z.string().describe('Sigla do projeto: de 2 a 12 letras ou números maiúsculos (o ideal é 2 a 5). Vira o prefixo dos cards (APP-12) e não muda depois.'),
  origem: z.string().describe('Caminho absoluto da pasta do repositório (ou URL do remoto): é por ela que projeto_do_repositorio acha o projeto depois'),
  stack: z.string().optional(),
  ferramenta_destino: z.string().optional().describe('Onde os prompts vão rodar, ex.: "Claude Code", "Codex", "Antigravity", "Lovable"'),
}, async (a) => {
  const r = await cofre.createProject(a);
  if (!plane.configurado()) return comPlane(r, plane.avisoDeConfiguracao());
  try {
    return { ...r, ...(await plane.criarProjeto(await cofre.projectById(r.id))) };
  } catch (e) {
    return comPlane(r, `O projeto foi criado no cofre, mas não no Plane: ${e.message}. O envio do primeiro card tenta de novo.`);
  }
});

// O resumo (_projeto.md e Andamento) vem depois do card: se falhar, o card fica como está e a resposta diz como recalcular.
async function recalculaAndamento(p, feito) {
  try {
    await cofre.atualizaProjeto(p.id);
    return '';
  } catch (e) {
    const status = await cofre.statusDoProjeto(p.id).catch(() => 'o status atual do projeto');
    return `${feito}, mas não consegui atualizar o projeto: ${e.message}. Corrija a causa e chame mudar_status_projeto("${p.sigla}", "${status}"): ele recalcula o andamento pelos cards, sem recriar nem mudar nenhum.`;
  }
}

tool('selecionar_projeto', 'Escolhe, em sessão sem projeto próprio (pasta de análise), o único projeto do cofre em que se pode gravar card, diagnóstico e status. Mostre nome e sigla ao usuário e espere o ok antes de chamar. Vale até outra seleção ou o fim da sessão. Sessão vinculada a um projeto não precisa dela.', {
  projeto: z.string().describe('Nome, parte do nome ou sigla do projeto'),
  confirmado: z.boolean().describe('true só depois que o usuário confirmou este projeto; sem isso a ferramenta recusa.'),
}, async ({ projeto, confirmado }) => {
  if (confirmado !== true) throw new Error('Sem confirmado: true não seleciono. Mostre ao usuário o nome e a sigla do projeto e espere o ok.');
  const p = await projetoDoEscopo(projeto);
  pastaSelecionada = p.pasta;
  return { projeto: p.nome, sigla: p.sigla, gravacoes: `Liberadas só para ${p.sigla} nesta sessão.` };
});

tool('mudar_status_projeto', 'Muda o status do sistema no _projeto.md do projeto: Em análise, Prompts entregues, Em correção ou Concluído, e recalcula o progresso e o bloco Andamento do SIGLA-00 pelos cards (use também para recompor o andamento depois de uma falha). Não mexe nos cards.', {
  projeto: z.string().describe('Nome, parte do nome ou sigla do projeto'),
  status: z.enum(cofre.STATUS_PROJETO),
}, async ({ projeto, status }) => {
  const p = await projetoParaGravar(projeto);
  const r = await cofre.setProjectStatus(p.id, status);
  try {
    await cofre.atualizaProjeto(p.id, status);
    return r;
  } catch (e) {
    return { ...r, aviso: `O status mudou, mas não consegui atualizar o andamento: ${e.message}. Corrija a causa e chame de novo.` };
  }
});

tool('gravar_diagnostico', 'Grava o diagnóstico do sistema na nota SIGLA-00 - Diagnóstico.md do projeto (criada junto com o projeto) (resumo, cobertura e tabela de diagnóstico, em markdown). A primeira vez cria a nota; reanálise acrescenta uma seção datada e não apaga o que já está.', {
  projeto: z.string().describe('Nome, parte do nome ou sigla do projeto'),
  texto: z.string().min(1).describe('Markdown: resumo do sistema, cobertura (o que foi e o que não foi analisado) e a tabela ID | Severidade | Achado | Evidência | Etapa'),
}, async ({ projeto, texto }) => cofre.writeDiagnostico((await projetoParaGravar(projeto)).id, texto));

tool('listar_tarefas', 'Lista os cards de um projeto, com o ID (SIGLA-N), status e dependências. Use para ver a fila.', {
  projeto: z.string().describe('Nome, parte do nome ou sigla do projeto, ex.: "Pagamentos IAAMO" ou "APP"'),
  status: z.enum(cofre.STATUSES).optional().describe('Filtra por status'),
}, async ({ projeto, status }) => {
  const p = await projetoDoEscopo(projeto);
  const aviso = await sincroniza(p);
  const tasks = (await cofre.tasksOfProject(p.id)).filter((t) => !status || t.status === status);
  tasks.sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { numeric: true }));
  return comPlane({ projeto: p.nome, sigla: p.sigla, total: tasks.length, tarefas: tasks.map(({ tar, nome, status: s, severidade, url }) => ({ tar, nome, status: s, severidade, url })) }, aviso);
});

// Lê as dependências de um card do corpo da nota; o próprio ID não conta.
async function leitorDeDeps() {
  const siglas = await cofre.siglasDoCofre();
  return (t) => cofre.parseDeps(cofre.readBody(t).texto, siglas).filter((id) => id !== t.tar);
}

// Recusa iniciar card que a fila também não liberaria, dizendo o que fazer.
async function exigePronto(t) {
  const byTar = new Map((await cofre.tasksOfProject(t.item.projeto.id)).map((x) => [x.tar, x]));
  const preso = bloqueios(t, byTar, await leitorDeDeps());
  if (!preso) return;
  const { espera, inexistentes = [], ciclo } = preso;
  const pendentes = espera.filter((id) => !inexistentes.includes(id)).map((id) => `${id} (${byTar.get(id)?.status ?? 'outro projeto'})`);
  throw new Error([
    `${t.tar} não pode começar${pendentes.length ? `: espera ${pendentes.join(', ')}` : ''}.`,
    inexistentes.length && `Não existe no projeto: ${inexistentes.join(', ')}.`,
    ciclo && `Ciclo: ${ciclo.join(' → ')}.`,
    'Conclua ou arquive as pendentes, ou corrija a linha "Depende de:" do card, e tente de novo.',
  ].filter(Boolean).join(' '));
}

tool('proxima_tarefa', 'Devolve a próxima tarefa de um projeto, sem mudar o status. Primeiro retoma um card "Em andamento" (interrompido ou PARCIAL, com retomada: true); senão, o primeiro "A fazer" com todas as dependências "Concluída" ou "Arquivada". Não muda o status. De card "A fazer" traz só antes_de_executar (modelo, nível, skills e MCP) a mostrar ao usuário; o prompt só vem de iniciar_tarefa, depois do ok. De card "Em andamento" (retomada) traz o prompt.', {
  projeto: z.string().describe('Nome, parte do nome ou sigla do projeto'),
}, async ({ projeto }) => {
  const p = await projetoDoEscopo(projeto);
  const aviso = await sincroniza(p);
  const tasks = await cofre.tasksOfProject(p.id);
  const todo = tasks.filter((t) => t.status === 'A fazer');
  const bodies = new Map();
  for (const t of tasks.filter((x) => x.status === 'A fazer' || x.status === 'Em andamento')) bodies.set(t.tar, cofre.readBody(t));
  const depsOf = await leitorDeDeps();
  const ignoradasDe = (t, deps) => cofre.parseDeps(bodies.get(t.tar).texto).filter((id) => id !== t.tar && !deps.includes(id));
  const { next, retomada, blocked } = pickNext(tasks, depsOf);
  const progresso = `${tasks.filter((t) => t.status === 'Concluída' || t.status === 'Arquivada').length} de ${tasks.length}`;
  if (!next) return comPlane({ projeto: p.nome, progresso, proxima: null, motivo: todo.length ? 'Todas as tarefas "A fazer" esperam dependências.' : 'Nenhuma tarefa "A fazer".', bloqueadas: blocked }, aviso);
  const body = bodies.get(next.tar);
  const retomar = retomada ? 'Card já estava "Em andamento" (interrompido ou PARCIAL): rode conferir_tarefa para ver o que já foi feito e continue só o que falta. ' : '';
  const executar = 'Siga o prompt; ao terminar chame conferir_tarefa e depois fechar_tarefa, sem esperar pedido do usuário.';
  return comPlane({ projeto: p.nome, progresso, retomada, proxima: { ...next, ia_recomendada: iaDaSessao(next.ia_recomendada), depende_de: depsOf(next), ...avisoIgnoradas(ignoradasDe(next, depsOf(next))), ...conteudoDoCard(next, body), criterios: body.criterios.map((c) => c.texto) }, bloqueadas: blocked,
    antes_de_executar: orientacao(next, body.prompt, { texto: body.texto, deps: depsOf(next), cliente: clienteDaSessao() }), como_seguir: comoSeguirSemIniciar(next, retomar + executar) }, aviso);
});

// Leitura sem iniciar: o card só começa depois do ok do usuário à orientação.
function comoSeguirSemIniciar(t, depois) {
  return 'PARE: mostre antes_de_executar.apresentar ao usuário. Preencha <MODELO ATUAL> e <DISPONIBILIDADE> e ajuste a instrução de troca de modelo ao cliente se necessário. Espere o ok, sem executar nem mudar o status. Depois do ok: '
    + (t.status === 'A fazer' ? `iniciar_tarefa(${t.tar}, aprovado: true), que libera o prompt; ` : '') + depois;
}

tool('ler_tarefa', 'Lê um card pelo ID (SIGLA-N): propriedades, critérios de aceite e o prompt completo, menos o de card "A fazer": esse só sai de iniciar_tarefa, depois do ok do usuário. Para card "A fazer" ou "Em andamento" traz antes_de_executar (modelo, nível, skills e MCP), a mostrar ao usuário antes de executar. Não muda o status.', {
  tar: z.string().describe('Ex.: "APP-12"'),
}, async ({ tar }) => {
  const { item } = await cardDoEscopo(tar);
  const aviso = await sincroniza(item.projeto);
  const t = await cofre.findTask(tar); // relê: o Plane pode ter mudado o status
  const body = cofre.readBody(t);
  const aberto = (t.status === 'A fazer' || t.status === 'Em andamento');
  const deps = cofre.parseDeps(body.texto, await cofre.siglasDoCofre()).filter((id) => id !== t.tar);
  return comPlane({ ...t, ia_recomendada: iaDaSessao(t.ia_recomendada), depende_de: deps, ...avisoIgnoradas(cofre.parseDeps(body.texto).filter((id) => id !== t.tar && !deps.includes(id))), ...conteudoDoCard(t, body), criterios: body.criterios.map(({ texto, feito }) => ({ texto, feito })),
    ...(aberto && { antes_de_executar: orientacao(t, body.prompt ?? body.texto, { texto: body.texto, deps, cliente: clienteDaSessao() }), como_seguir: comoSeguirSemIniciar(t, 'siga o prompt; ao terminar chame conferir_tarefa e depois fechar_tarefa.') }) }, aviso);
});

tool('iniciar_tarefa', 'Aprova e inicia o card: marca "Em andamento" e devolve o prompt, que nenhuma outra ferramenta libera num card "A fazer". Só aceita card "A fazer", em sessão vinculada ao projeto do card, com aprovado: true (o usuário viu antes_de_executar e deu o ok), com as dependências "Concluída" ou "Arquivada" e com IA recomendada válida (modelo · nível).', {
  tar: z.string(),
  aprovado: z.boolean().describe('true só depois que o usuário deu o ok à orientação; sem isso a ferramenta recusa.'),
  ia_recomendada: iaShape.optional().describe('Só para card sem IA recomendada válida: modelo e nível pela tabela da skill, ex.: "Sonnet 5.5 · High". É gravado no card.'),
}, async ({ tar, aprovado, ia_recomendada }) => {
  if (aprovado !== true) throw new Error('Sem aprovado: true não inicio. Mostre antes_de_executar.apresentar ao usuário e espere o ok.');
  if (ia_recomendada) exigeIA(ia_recomendada);
  const { item } = await cardDoEscopo(tar);
  await exigeVinculo(item.projeto);
  await sincroniza(item.projeto); // card que o Orca já pegou no Plane não é iniciado de novo
  const t = await cofre.findTask(tar);
  if (t.status !== 'A fazer') throw new Error(`${t.tar} está "${t.status}"; só inicio card "A fazer".`);
  if (!parseIA(t.ia_recomendada).ok && !ia_recomendada) throw new Error(`${t.tar} não tem IA recomendada válida (modelo · nível). Defina uma pela tabela da skill, mostre ao usuário e passe em ia_recomendada.`);
  await exigePronto(t);
  const body = cofre.readBody(t);
  await cofre.setStatus(t, 'Em andamento', ia_recomendada ? { ia_recomendada } : {});
  const aviso = await sincroniza(item.projeto);
  return comPlane({ tar: t.tar, status: 'Em andamento', ia_recomendada: iaDaSessao(t.ia_recomendada), prompt: body.prompt, ...(body.promptCompleto ? {} : { corpo: body.texto }), criterios: body.criterios.map((c) => c.texto),
    como_seguir: 'Siga o prompt; ao terminar chame conferir_tarefa e depois fechar_tarefa, sem esperar pedido do usuário.' }, aviso);
});

const parteShape = z.object({
  tipo: z.string().regex(/^[A-Z0-9]{2,10}$/).describe('Sufixo curto da parte, ex.: "API" ou "TELA"'),
  titulo: z.string().optional().describe('Título da parte; em branco, o do card'),
  agente: z.enum(plane.AGENTES),
  onda: z.number().int().min(1),
  branch: z.string().min(1).describe('ex.: "feat/login-api"'),
  contexto: z.string(),
  objetivo: z.string(),
  tarefas: z.array(z.string()).min(1),
  arquivos: z.array(z.string()).min(1).describe('Arquivos que a parte pode mudar'),
  depende_de: z.string().optional(),
  restricoes: z.array(z.string()).optional().describe('Só as extras: as do orquestrador o servidor já acrescenta'),
  criterios: z.array(z.string()).min(1),
  validacao: z.string(),
});

const corpoShape = {
  problema: z.string().describe('Problema e impacto, com evidência (arquivo:linha ou tela)'),
  depende_de: z.string().optional().describe('IDs das etapas anteriores, ex.: "APP-10 e APP-11", ou vazio'),
  prompt: z.string().min(200).describe('Prompt completo no ESQUELETO da skill. Use "TAR-N" onde entra o ID do próprio card (COMMITS e AVISO NO CHAT): é trocado pelo ID real (ex.: APP-12).'),
  criterios: z.array(z.string()).min(1).describe('Critérios de aceite verificáveis'),
  validacao: z.string().describe('Comandos ou checagens de validação'),
};

tool('enviar_plane', 'Copia para o Plane (fila do Orca) os cards abertos, "A fazer" e "Em andamento", que ainda não estão lá; o que já está não é reescrito. Sem confirmado: true só mostra o que iria. Sem projeto, vale para todos os projetos do cofre.', {
  projeto: z.string().optional().describe('Nome, parte do nome ou sigla; em branco, todos'),
  confirmado: z.boolean().optional().describe('true só depois que o usuário viu a prévia e deu o ok'),
}, async ({ projeto, confirmado }) => {
  if (!plane.configurado()) throw new Error(plane.avisoDeConfiguracao() || 'Plane não configurado: informe a chave, a URL e o workspace em /plugin.');
  const projetos = projeto ? [await projetoDoEscopo(projeto)] : await cofre.listProjects();
  const out = [];
  for (const p of projetos) {
    const abertos = (await cofre.tasksOfProject(p.id)).filter((t) => t.status === 'A fazer' || t.status === 'Em andamento');
    if (!abertos.length) continue;
    const base = { projeto: p.nome, sigla: p.sigla, abertos: abertos.length };
    try {
      out.push(confirmado === true
        ? { ...base, ...(await plane.enviar(p, { gravar: await podeGravar(p) })) }
        : { ...base, projeto_no_plane: (await plane.projetoNoPlane(p)) ?? 'será criado' });
    } catch (e) { out.push({ ...base, erro: e.message }); }
  }
  return { enviado: confirmado === true, projetos: out };
});

tool('opcoes_projeto','Mostra o que o projeto aceita num card novo e o contexto dele: descrição do projeto (Origem, Stack, Ferramenta de destino) e os valores de Área, Especialista e Tipo de prompt (o padrão mais os que os cards do próprio projeto já usam). Chame antes de criar_tarefa.', {
  projeto: z.string().describe('Nome, parte do nome ou sigla do projeto'),
}, async ({ projeto }) => {
  const p = await projetoDoEscopo(projeto);
  const o = await cofre.opcoesDoProjeto(p.id);
  return { projeto: p.nome, sigla: p.sigla, descricao: p.descricao, opcoes: { area: o.area.valores, especialista: o.especialista.valores, prompt_tipo: o.prompt_tipo.valores, severidade: ['Crítico', 'Alto', 'Médio', 'Baixo'] }, origem_das_opcoes: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { padrao: cofre.OPCOES_PADRAO[k], extras_do_projeto: v.do_projeto }])) };
});

tool('criar_tarefa', 'Cria o card "SIGLA-NN - título.md" (NN com dois dígitos, a partir de 01) na pasta do projeto, com status "A fazer", e grava o corpo (problema, prompt em bloco de código, critérios em lista de marcar e validação). Crie na ordem de dependência.', {
  projeto: z.string(),
  nome: z.string().describe('Título no padrão "<código> · <tarefa>", ex.: "DB4 · Visão Geral: acertar espaçamentos"'),
  severidade: z.enum(['Crítico', 'Alto', 'Médio', 'Baixo']),
  area: z.string().describe('Uma das áreas do projeto (veja opcoes_projeto), ex.: "Código" ou "Visual"'),
  especialista: z.string().describe('Um dos especialistas do projeto (veja opcoes_projeto), ex.: "QA"'),
  prompt_tipo: z.string().describe('Um dos tipos de prompt do projeto (veja opcoes_projeto), ex.: "Prompt 2 - Código"'),
  onde: z.string().describe('Arquivos e linhas, ou telas'),
  ia_recomendada: iaShape.describe(`Modelo e nível de esforço para executar a tarefa. ${formatoIA} Vai nas propriedades do card.`),
  agente: z.enum(plane.AGENTES).optional().describe('Agente do Orca para o card sem partes (tabela de roteamento do /orquestrar)'),
  onda: z.number().int().min(1).optional().describe('Onda do Orca para o card sem partes'),
  partes: z.array(parteShape).optional().describe('Divisão do card para o Orca: uma parte por agente/worktree (ex.: API e TELA), sem arquivo repetido na mesma onda. Cada uma vira sub-item no Plane.'),
  ...corpoShape,
}, async (a) => {
  exigeIA(a.ia_recomendada);
  const p = await projetoParaGravar(a.projeto);
  // A seção tem de ser um título em início de linha; citar "# PAPEL" no meio de um texto ou comentário não conta.
  for (const sec of cofre.SECOES_PROMPT) {
    if (!new RegExp(`^${sec}\\s*$`, 'm').test(a.prompt.replace(/\r\n/g, '\n'))) throw new Error(`O prompt não tem a seção "${sec}" do esqueleto como título em início de linha.`);
  }
  // Dependência do mesmo projeto tem de existir; de outro projeto só aviso (o card pode esperar um sistema vizinho).
  const siglas = await cofre.siglasDoCofre();
  const existentes = new Set((await cofre.tasksOfProject(p.id)).map((x) => x.tar));
  const deps = cofre.parseDeps(`Depende de: ${a.depende_de ?? ''}`, siglas);
  const faltam = deps.filter((id) => id.startsWith(`${p.sigla}-`) && !existentes.has(id));
  if (faltam.length) throw new Error(`depende_de cita ${faltam.join(', ')}, que não existe no projeto ${p.nome}. Crie os cards na ordem (a dependência primeiro) ou corrija o ID.`);
  const outros = deps.filter((id) => !id.startsWith(`${p.sigla}-`));
  const partes = a.partes ?? [];
  if (new Set(partes.map((x) => x.tipo)).size !== partes.length) throw new Error('Cada parte precisa de um "tipo" diferente.');
  await recusaConflitoDeArquivos(p, partes);
  const orca = a.agente || a.onda || partes.length ? { agente: a.agente, onda: a.onda, partes } : undefined;
  const r = await cofre.createTask({ projectId: p.id, nome: a.nome, severidade: a.severidade, area: a.area, especialista: a.especialista, prompt_tipo: a.prompt_tipo, onde: a.onde, ia_recomendada: a.ia_recomendada,
    corpo: { problema: a.problema, depende_de: a.depende_de, prompt: a.prompt, criterios: a.criterios, validacao: a.validacao, orca } });
  const aviso = await recalculaAndamento(p, 'O card foi criado');
  const noPlane = plane.configurado() ? await plane.enviar(p, { tars: [r.tar] }).catch((e) => ({ erros: [e.message] })) : undefined;
  return comPlane({ projeto: p.nome, ...r, status: 'A fazer', ...(noPlane && { plane: noPlane }), ...(aviso && { aviso }), ...(outros.length ? { aviso_dependencia: `${outros.join(', ')} é de outro projeto: não conferi se existe.` } : {}) }, plane.avisoDeConfiguracao());
});

// Commits alcançáveis do HEAD (a linha de trabalho atual) que citam o ID do card (assunto ou corpo). ID inteiro: não precedido de letra, número ou hífen (WEBAPP-1) e não seguido de dígito (APP-12).
async function commitsQueCitam(repo, tar) {
  // Repo sem nenhum commit não é erro (código 1, sem saída); pasta que não é git continua sendo (código 128).
  const temHead = await rodaGit(repo, ['rev-parse', '-q', '--verify', 'HEAD']).then(() => true, (e) => { if (e.code === 1) return false; throw e; });
  if (!temHead) return [];
  const log = (await rodaGit(repo, ['log', '--extended-regexp', `--grep=(^|[^A-Za-z0-9-])${tar}([^0-9]|$)`, '--format=%h%x1f%cI%x1f%s%x1f%b%x1e'], { maxBuffer: 4e6 })).stdout.trim(); // %x1f/%x1e separam campos e commits; o corpo (%b) entra para achar o "fecha"
  return log.split('\x1e').map((r) => r.trim()).filter(Boolean).map((r) => { const [hash, data, mensagem, corpo = ''] = r.split('\x1f'); return { hash, data, mensagem, corpo }; });
}
const temFecha = (commits, tar) => commits.some((c) => new RegExp(`fecha\\s+${tar}\\b`, 'i').test(`${c.mensagem}\n${c.corpo}`));
// Com projeto na sessão, o repo informado tem de ser o da sessão.
async function repoDaSessao(repo) {
  const esc = await escopo();
  if (esc.projeto && (await raizGit(repo)).toLowerCase() !== esc.raiz.toLowerCase()) throw new Error(`O repo informado (${repo}) não é o da sessão (${esc.raiz}); só confiro o card contra o repositório do projeto ${esc.projeto.nome}.`);
}

tool('conferir_tarefa', 'Confere um card contra o repositório (somente leitura): commits do HEAD que citam o ID do card, se existe "fecha SIGLA-N", arquivos tocados e alterações ainda não commitadas. Devolve também os critérios para você verificar um a um no código.', {
  tar: z.string(),
  repo: z.string().describe('Caminho absoluto da pasta do repositório git'),
}, async ({ tar, repo }) => {
  const t = await cardDoEscopo(tar);
  await repoDaSessao(repo);
  const body = cofre.readBody(t);
  const gitRaw = async (...args) => (await rodaGit(repo, args, { maxBuffer: 4e6 })).stdout;
  const git = async (...args) => (await gitRaw(...args)).trim();
  const commits = await commitsQueCitam(repo, t.tar);
  const files = new Set();
  for (const c of commits) (await git('show', '--name-only', '--format=', c.hash)).split('\n').filter(Boolean).forEach((f) => files.add(f));
  const fechado = temFecha(commits, t.tar);
  const pendente = (await gitRaw('status', '--short')).replace(/\s+$/, ''); // sem trim() no início: " M arquivo" perderia o espaço da 1ª linha
  return {
    tar: t.tar, nome: t.nome, status: t.status,
    commits: commits.map(({ corpo, ...c }) => c), tem_commit_de_fechamento: fechado, arquivos_tocados: [...files],
    nao_commitado: pendente ? pendente.split('\n') : [],
    criterios: body.criterios.map(({ texto, feito }) => ({ texto, marcado: feito })),
    leitura: !commits.length ? 'Nenhum commit do HEAD cita este card: nada commitado nesta linha de trabalho.'
      : fechado ? 'Há commit de fechamento. Confira cada critério no código antes de marcar Concluída.'
        : 'Há commits, mas sem "fecha": provavelmente parcial.',
  };
});

tool('fechar_tarefa', 'Registra o veredito da conferência no card. CONCLUIDA: marca todos os critérios e põe "Concluída" (exige que você tenha evidência de 100% dos critérios). PARCIAL: "Em andamento", marca os critérios atendidos e grava "O que falta". NAO_CONCLUIDA: "A fazer" e grava "O que falta". Em CONCLUIDA informe `repo`: sem um commit do HEAD com "fecha SIGLA-N" eu recuso (use sem_commit: true só se o card não gera código).', {
  tar: z.string(),
  veredito: z.enum(['CONCLUIDA', 'PARCIAL', 'NAO_CONCLUIDA']),
  criterios_atendidos: z.array(z.number().int().min(1)).optional().describe('Números (1 = primeiro) dos critérios atendidos; obrigatório em PARCIAL'),
  o_que_falta: z.string().optional().describe('Uma linha por item; obrigatório em PARCIAL e NAO_CONCLUIDA'),
  reabrir: z.boolean().optional().describe('true só com pedido explícito do usuário: permite mexer num card já Concluída.'),
  repo: z.string().optional().describe('Caminho absoluto do repositório git. Obrigatório em CONCLUIDA sem sem_commit: recuso se nenhum commit do HEAD tiver "fecha SIGLA-N".'),
  sem_commit: z.boolean().optional().describe('true só quando o card não gera código e o usuário confirmou; dispensa repo e a checagem do git.'),
}, async ({ tar, veredito, criterios_atendidos = [], o_que_falta, reabrir = false, repo, sem_commit = false }) => {
  const { item } = await cardDoEscopo(tar);
  await exigeSelecao(item.projeto);
  await sincroniza(item.projeto);
  const t = await cofre.findTask(tar);
  if (t.status === 'Arquivada') throw new Error(`${t.tar} está Arquivada; não altero.`);
  if (t.status === 'Concluída' && !reabrir) throw new Error(`${t.tar} já está Concluída; só reabro com reabrir: true, a pedido explícito do usuário.`);
  const body = cofre.readBody(t);
  let aviso = '';
  if (veredito === 'CONCLUIDA' && !sem_commit) {
    if (!repo) throw new Error(`Informe repo para fechar ${t.tar} como Concluída: sem ele não confiro o git. Se o card não gera código e o usuário confirmou, use sem_commit: true.`);
    await repoDaSessao(repo);
    if (!temFecha(await commitsQueCitam(repo, t.tar), t.tar)) throw new Error(`Nenhum commit do HEAD em ${repo} tem "fecha ${t.tar}": não fecho como Concluída sem evidência no git. Commite com "fecha ${t.tar}" na branch atual (menção ao ID ou commit só em outra branch não valem), ou, se o card não gera código e o usuário confirmou, use sem_commit: true.`);
  }
  const status = await cofre.closeTask(t, body.criterios, { veredito, atendidos: criterios_atendidos, oQueFalta: o_que_falta });
  const semResumo = await recalculaAndamento(t.item.projeto, 'o card fechou');
  if (semResumo) aviso += ` (aviso: ${semResumo})`;
  const doPlane = await sincroniza(item.projeto);
  if (doPlane) aviso += ` (aviso: ${doPlane})`;
  return `${t.tar} → ${status}${aviso}`;
});
