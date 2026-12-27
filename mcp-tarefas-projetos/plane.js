// Cópia opcional dos cards no Plane, para o Orca (ADR 0005). O cofre segue sendo a fonte; do Plane só volta o status.
// Sem PLANE_API_KEY, PLANE_BASE_URL e PLANE_WORKSPACE nada daqui roda. Itens são achados por external_source/external_id,
// então repetir um envio cria só o que falta e nunca reescreve o que já está lá.
import { z } from 'zod';
import * as cofre from './obsidian.js';

const FONTE = 'obsidian';
export const AGENTES = ['claude', 'cursor', 'antigravity', 'codex'];

export const parteShape = z.object({
  tipo: z.string().regex(/^[A-Z0-9]{2,10}$/).describe('Sufixo curto da parte, ex.: "API" ou "TELA"'),
  titulo: z.string().optional().describe('Título da parte; em branco, o do card'),
  agente: z.enum(AGENTES),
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

// O bloco JSON do card pode ser editado à mão: só passa adiante o que tem o formato que criar_tarefa grava.
const orcaShape = z.object({ agente: z.enum(AGENTES).optional(), onda: z.number().int().min(1).optional(), partes: z.array(parteShape).optional() });
export function orcaDoCard(t) {
  const orca = cofre.orcaDoCard(t);
  if (!orca) return null;
  const r = orcaShape.safeParse(orca);
  if (!r.success) throw new Error(`A seção "Partes para o Orca" do card tem campo inválido (${r.error.issues[0].path.join('.')}): corrija a nota.`);
  return r.data;
}
const STATUS_DO_GRUPO = { backlog: 'A fazer', unstarted: 'A fazer', started: 'Em andamento', completed: 'Concluída', cancelled: 'Arquivada' };
const GRUPOS = { backlog: ['backlog', 'unstarted'], todo: ['unstarted', 'backlog'], 'Em andamento': ['started'], 'Concluída': ['completed'], Arquivada: ['cancelled'] };
const PRIORIDADE = { 'Crítico': 'urgent', Alto: 'high', 'Médio': 'medium', Baixo: 'low' };
const PESO = { 'A fazer': 0, 'Em andamento': 1, 'Concluída': 2, Arquivada: 2 };
const fechado = (status) => PESO[status] === 2;
const REVISAO = /revis|review/i;

// Variável não preenchida no userConfig pode chegar como o texto "${...}".
const env = (nome) => { const v = String(process.env[nome] ?? '').trim(); return v.startsWith('${') ? '' : v; };
const VARIAVEIS = ['PLANE_API_KEY', 'PLANE_BASE_URL', 'PLANE_WORKSPACE'];
export const configurado = () => VARIAVEIS.every(env);
export const avisoDeConfiguracao = () => (VARIAVEIS.some(env) && !configurado() ? `Plane desligado: falta ${VARIAVEIS.filter((v) => !env(v)).join(' e ')}.` : '');

// ---------- API ----------

let fetchImpl = (...args) => fetch(...args);
export function setFetch(fn) { fetchImpl = fn; } // só para teste

// A chave vai num cabeçalho que o fetch não remove ao seguir redirecionamento: https obrigatório (fora de localhost) e redirect recusado.
function raizDaApi() {
  let url;
  try { url = new URL(env('PLANE_BASE_URL')); } catch { throw new Error('PLANE_BASE_URL não é uma URL válida.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) throw new Error('PLANE_BASE_URL precisa usar https: a chave da API viaja no cabeçalho.');
  return `${url.href.replace(/\/+$/, '')}/api/v1/workspaces/${encodeURIComponent(env('PLANE_WORKSPACE').replace(/^\/+|\/+$/g, ''))}`;
}

async function call(method, path, body) {
  const url = `${raizDaApi()}${path}`;
  // Chave com espaço ou quebra de linha no meio faz o fetch citar o valor no erro: recusa antes, sem mostrá-lo.
  if (!/^[\x21-\x7e]+$/.test(env('PLANE_API_KEY'))) throw new Error('PLANE_API_KEY tem caractere inválido (espaço ou quebra de linha?): cole a chave de novo em /plugin.');
  for (let tentativa = 1; ; tentativa++) {
    let res;
    try {
      // Sem repetição em falha de rede: um POST sem resposta pode ter sido gravado, e o envio é idempotente.
      res = await fetchImpl(url, { method, headers: { 'X-API-Key': env('PLANE_API_KEY'), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, redirect: 'error', signal: AbortSignal.timeout(10_000) });
    } catch (e) {
      throw new Error(`Falha de rede ao chamar o Plane: ${e?.message}`);
    }
    // 429 não foi processado, então qualquer método pode repetir (o envio em lote passa do limite por minuto).
    if (res.status === 429 && tentativa < 3) {
      const s = Number(res.headers?.get?.('retry-after') ?? NaN);
      await new Promise((r) => setTimeout(r, (Number.isFinite(s) ? Math.min(s, 60) : 10) * 1000));
      continue;
    }
    const texto = await res.text();
    let json;
    try { json = texto ? JSON.parse(texto) : {}; } catch { throw new Error(`O Plane respondeu ${res.status} com algo que não é JSON (URL errada, proxy ou tela de login?).`); }
    if (!res.ok) throw new Error(`Plane ${res.status}: ${String(json.error || json.detail || json.message || 'erro').slice(0, 200)}`);
    return json;
  }
}

async function listar(path) {
  const out = [];
  let cursor = '';
  do {
    const r = await call('GET', `${path}?per_page=100${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
    out.push(...(Array.isArray(r) ? r : r.results ?? []));
    cursor = r.next_page_results ? r.next_cursor : '';
  } while (cursor);
  return out;
}

// ---------- projeto e quadro ----------

async function projetoPlane(p, criar) {
  const todos = await listar('/projects/');
  const meu = todos.find((x) => x.external_source === FONTE && x.external_id === p.sigla);
  if (meu) return meu;
  // Criado à mão: casa pela linha "Origem:", que é a mesma que o /puxar-plane usa.
  const livres = todos.filter((x) => x.external_source !== FONTE);
  const origem = String(p.descricao).match(/^Origem:\s*(.+)$/im)?.[1].trim() ?? '';
  const pasta = origem.replace(/(\.git)?[\\/]*$/, '').split(/[\\/:]/).pop();
  if (pasta) {
    try {
      const lista = livres.map((x) => ({ nome: x.name, sigla: x.identifier, descricao: String(x.description || ''), x }));
      return cofre.casarProjeto(lista, { pasta, remote: /^(https?:|git@|ssh:)/.test(origem) ? origem : '' }).projeto.x;
    } catch (e) { if (e.code !== 'SEM_PROJETO') throw e; }
  }
  const mesmaSigla = livres.find((x) => x.identifier === p.sigla && !/^\s*Origem:/im.test(x.description || ''));
  if (mesmaSigla || !criar) return mesmaSigla ?? null;
  const novo = await call('POST', '/projects/', { name: p.nome, identifier: p.sigla, description: p.descricao, external_source: FONTE, external_id: p.sigla });
  // O /puxar-plane move para revisão ao terminar; os states padrão do Plane não têm esse.
  const states = await listar(`/projects/${novo.id}/states/`);
  if (!states.some((s) => REVISAO.test(s.name))) await call('POST', `/projects/${novo.id}/states/`, { name: 'Em revisão', group: 'started', color: '#8B5CF6' });
  return novo;
}

function estado(states, alvo) {
  for (const grupo of GRUPOS[alvo]) {
    const doGrupo = states.filter((s) => s.group === grupo);
    const comuns = doGrupo.filter((s) => !REVISAO.test(s.name));
    const s = comuns.find((x) => x.default) ?? comuns[0] ?? doGrupo[0];
    if (s) return s.id;
  }
  throw new Error(`O projeto no Plane não tem state para "${alvo}".`);
}

// Status do card visto pelo Plane: o pai fechado vale; senão os sub-itens (partes) dizem se começou ou terminou.
export function efetivo(pai, partes) {
  if (fechado(pai) || !partes.length) return pai;
  if (partes.every(fechado)) return partes.includes('Concluída') ? 'Concluída' : pai;
  return partes.some((s) => s === 'Em andamento' || s === 'Concluída') ? 'Em andamento' : pai;
}

async function quadro(pid) {
  const states = await listar(`/projects/${pid}/states/`);
  const caminho = `/projects/${pid}/work-items/`;
  const itens = await listar(caminho);
  const statusDe = (item) => STATUS_DO_GRUPO[states.find((s) => s.id === item.state)?.group];
  const partesDe = (pai) => itens.filter((i) => i.parent === pai.id);
  return {
    states, itens, statusDe, partesDe,
    porId: new Map(itens.filter((i) => i.external_source === FONTE).map((i) => [i.external_id, i])),
    efetivoDe: (pai) => efetivo(statusDe(pai), partesDe(pai).map(statusDe).filter(Boolean)),
    async criar(dados) {
      const novo = { ...dados, ...(await call('POST', caminho, dados)) };
      itens.push(novo);
      return novo;
    },
    async mover(item, alvo) {
      const state = estado(states, alvo);
      await call('PATCH', `${caminho}${item.id}/`, { state });
      item.state = state;
    },
  };
}

// ---------- HTML ----------

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const paragrafos = (t) => String(t ?? '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
const h3 = (titulo, html) => (html ? `<h3>${titulo}</h3>${html}` : '');
const lista = (itens) => (itens?.length ? `<ul>${itens.map((i) => `<li><p>${esc(i)}</p></li>`).join('')}</ul>` : '');
// Forma nativa do editor do Plane: é a que continua sendo checkbox depois de salvar na interface.
const marcaveis = (itens) => `<ul data-type="taskList">${itens.map(({ texto, feito }) => `<li data-checked="${!!feito}" data-type="taskItem"><label><input type="checkbox"${feito ? ' checked="checked"' : ''}><span></span></label><div><p>${esc(texto)}</p></div></li>`).join('')}</ul>`;

// Restrições do /orquestrar: valem para quem o Orca disparar, acima do que o prompt do card disser sobre commit.
const RESTRICOES = [
  'Mude só os arquivos permitidos, em diff pontual; não reescreva arquivo inteiro.',
  'Sem commit, push ou PR: o orquestrador audita o diff.',
  'Não leia nem edite .env, chaves ou segredos; só .env.example.',
  'Dados fictícios em testes; nunca produção nem banco compartilhado.',
  'Após 2 falhas pela mesma causa, pare e reporte.',
];

const dependencia = (corpo) => String(corpo).match(/^Depende de:\s*(.+?)\.?\s*$/im)?.[1] ?? 'nenhuma';

function descricaoDoCard(t, body, orca) {
  const problema = cofre.textoDaSecao(body.texto, 'Problema e impacto').replace(/^Depende de:.*$/im, '');
  // O editor do Plane corta o bloco de código na primeira linha em branco: não grave nenhuma.
  const prompt = String(body.prompt ?? '').split('\n').filter((l) => l.trim()).join('\n');
  return [
    `<p><strong>Origem:</strong> ${esc(t.tar)} · <strong>IA recomendada:</strong> ${esc(t.ia_recomendada ?? '-')}${orca?.agente ? ` · <strong>Agente:</strong> ${esc(orca.agente)}` : ''}</p>`,
    t.onde ? `<p><strong>Onde:</strong> ${esc(t.onde)}</p>` : '',
    `<p><strong>Depende de:</strong> ${esc(dependencia(body.texto))}</p>`,
    orca?.partes?.length ? '<p>Execute pelos sub-itens; aqui fica o texto completo do card.</p>' : h3('Restrições no Orca', lista(RESTRICOES)),
    h3('Problema e impacto', paragrafos(problema)),
    h3('Prompt', prompt && `<pre><code>${esc(prompt)}</code></pre>`),
    h3('Critérios de aceite', body.criterios.length ? marcaveis(body.criterios) : ''),
    h3('Validação', paragrafos(cofre.textoDaSecao(body.texto, 'Validação'))),
  ].join('');
}

function descricaoDaParte(t, body, parte) {
  return [
    `<p><strong>Agente:</strong> ${esc(parte.agente)} · <strong>Onda:</strong> ${esc(parte.onda)} · <strong>Branch:</strong> ${esc(parte.branch)} · <strong>Origem:</strong> ${esc(t.tar)} (texto completo no card-pai)</p>`,
    `<p><strong>Depende de:</strong> ${esc(parte.depende_de || dependencia(body.texto))}</p>`,
    h3('Contexto', paragrafos(parte.contexto)),
    h3('Objetivo', paragrafos(parte.objetivo)),
    h3('Tarefas', lista(parte.tarefas)),
    h3('Arquivos permitidos', lista(parte.arquivos)),
    h3('Restrições', lista([...RESTRICOES, ...(parte.restricoes ?? [])])),
    h3('Critérios de aceite', marcaveis(parte.criterios.map((texto) => ({ texto })))),
    h3('Validação', paragrafos(parte.validacao)),
  ].join('');
}

const prefixoOnda = (onda) => (onda ? `Onda ${String(onda).padStart(2, '0')} · ` : '');

// ---------- envio ----------

export const projetoNoPlane = async (p) => (await projetoPlane(p, false))?.identifier ?? null;

// Cria no Plane o que falta dos cards pedidos (`tars`) ou de todos os abertos do projeto.
// Fica em Todo (a fila do Orca) só o que já pode rodar: na menor onda ainda aberta e sem dependência pendente. Sem onda, Backlog.
export async function enviar(p, { tars, gravar = true } = {}) {
  const pp = await projetoPlane(p, true);
  const q = await quadro(pp.id);
  const todos = await cofre.tasksOfProject(p.id);
  const porTar = new Map(todos.map((t) => [t.tar, t]));
  const siglas = await cofre.siglasDoCofre();
  const erros = [], sumiram = [], criados = [];
  let existentes = 0;
  const lote = [];
  for (const t of todos.filter((t) => (tars ? tars.includes(t.tar) : t.status === 'A fazer' || t.status === 'Em andamento')).sort((a, b) => a.numero - b.numero)) {
    try {
      // Já esteve no Plane e não está mais (apagado ou arquivado lá): não recria.
      if (!q.porId.has(t.tar) && cofre.fmLe(t.item.md).fm.plane_status) { sumiram.push(t.tar); continue; }
      lote.push({ t, body: cofre.readBody(t), orca: orcaDoCard(t) });
    } catch (e) { erros.push(`${t.tar}: ${e.message}`); }
  }
  const ondasAbertas = q.itens.filter((i) => !fechado(q.statusDe(i))).map((i) => Number(i.name?.match(/^Onda (\d+)/)?.[1]));
  const ondasDoLote = lote.flatMap(({ orca }) => [orca?.onda, ...(orca?.partes ?? []).map((x) => x.onda)]);
  const menor = Math.min(...[...ondasAbertas, ...ondasDoLote].filter(Boolean));

  const etiquetas = new Map((await listar(`/projects/${pp.id}/labels/`)).map((l) => [l.name.toLowerCase(), l.id]));
  const etiqueta = async (nome) => {
    if (!nome) return {};
    if (!etiquetas.has(nome)) etiquetas.set(nome, (await call('POST', `/projects/${pp.id}/labels/`, { name: nome })).id);
    return { labels: [etiquetas.get(nome)] };
  };

  for (const { t, body, orca } of lote) {
    try {
      const partes = orca?.partes ?? [];
      const pronto = cofre.parseDeps(body.texto, siglas).filter((id) => id !== t.tar).every((id) => fechado(porTar.get(id)?.status));
      const fila = (onda) => (pronto && onda && onda <= menor ? 'todo' : 'backlog');
      const comum = { external_source: FONTE, priority: PRIORIDADE[t.severidade] ?? 'none' };
      let pai = q.porId.get(t.tar);
      const novoPai = !pai;
      if (novoPai) {
        const alvo = t.status !== 'A fazer' ? t.status : partes.length ? 'backlog' : fila(orca?.onda);
        pai = await q.criar({ ...comum, external_id: t.tar, name: `${partes.length ? '' : prefixoOnda(orca?.onda)}${t.nome}`, state: estado(q.states, alvo), description_html: descricaoDoCard(t, body, orca), ...(await etiqueta(orca?.agente)) });
        criados.push(t.tar);
      } else existentes++;
      const [codigo, ...resto] = String(t.nome).split(' · ');
      // Parte já enviada e apagada no Plane não volta (e não é redisparada pelo Orca).
      const enviadas = new Set(String(cofre.fmLe(t.item.md).fm.plane_partes ?? '').split(',').filter(Boolean));
      for (const parte of partes) {
        const external_id = `${t.tar}-${parte.tipo}`;
        if (q.porId.has(external_id)) { existentes++; enviadas.add(external_id); continue; }
        if (enviadas.has(external_id)) { sumiram.push(external_id); continue; }
        const name = `${prefixoOnda(parte.onda)}${resto.length ? codigo : t.tar}-${parte.tipo} · ${parte.titulo || resto.join(' · ') || codigo}`;
        await q.criar({ ...comum, external_id, name, parent: pai.id, state: estado(q.states, fila(parte.onda)), description_html: descricaoDaParte(t, body, parte), ...(await etiqueta(parte.agente)) });
        criados.push(external_id);
        enviadas.add(external_id);
        // Marca parte a parte: envio interrompido não perde o que já foi.
        if (gravar) await cofre.gravaCampos(t, { plane_partes: [...enviadas].join(',') });
      }
      if (novoPai && gravar) await cofre.gravaCampos(t, { plane_status: `${q.statusDe(pai)}|${q.efetivoDe(pai)}` });
    } catch (e) { erros.push(`${t.tar}: ${e.message}`); }
  }
  return { projeto_plane: pp.identifier, criados, ja_existiam: existentes, ...(sumiram.length && { sumiram_do_plane: sumiram }), ...(erros.length && { erros }) };
}

// ---------- sincronização de status ----------

// Três vias. `plane_status` guarda "status do pai|status efetivo" vistos no Plane: mudou um dos dois, o Plane manda;
// não mudou, o cofre é empurrado (assim um envio que falhou não desfaz o card).
async function sincronizaCard(q, t) {
  const pai = q.porId.get(t.tar);
  const doPai = () => q.statusDe(pai);
  if (!doPai() || !t.status) return false;
  const partes = q.partesDe(pai);
  // Parte declarada no card e ausente no Plane (envio pela metade) conta como aberta.
  const faltam = (orcaDoCard(t)?.partes ?? []).filter((x) => !q.porId.has(`${t.tar}-${x.tipo}`)).map(() => 'A fazer');
  const geral = () => efetivo(doPai(), [...partes.map(q.statusDe).filter(Boolean), ...faltam]);
  const visto = cofre.fmLe(t.item.md).fm.plane_status;
  // Pai reaberto no Plane vale mais que as partes fechadas.
  const noPlane = fechado(String(visto ?? '').split('|')[0]) && !fechado(doPai()) ? doPai() : geral();
  let mudou = false;
  if (noPlane !== t.status) {
    // Sem plane_status (item criado à mão), no primeiro contato vence o lado mais adiantado.
    if (visto ? `${doPai()}|${geral()}` !== visto : PESO[noPlane] > PESO[t.status]) {
      await cofre.aplicaStatusDoPlane(t, noPlane);
      mudou = true;
    } else if (doPai() !== t.status) {
      await q.mover(pai, t.status !== 'A fazer' ? t.status : !partes.length && orcaDoCard(t)?.onda ? 'todo' : 'backlog');
    }
  }
  // Card recém-fechado não pode deixar pai nem parte na fila do Orca. Reabrir uma parte depois disso é respeitado.
  if (fechado(t.status) && visto !== `${t.status}|${t.status}`) {
    if (!fechado(doPai())) await q.mover(pai, t.status);
    for (const parte of partes) if (!fechado(q.statusDe(parte))) await q.mover(parte, t.status);
  }
  await cofre.gravaCampos(t, { plane_status: `${doPai()}|${geral()}` });
  return mudou;
}

async function sincronizaProjeto(p) {
  const pp = await projetoPlane(p, false);
  if (!pp) return '';
  const q = await quadro(pp.id);
  const erros = [];
  let mudou = false;
  for (const { tar } of await cofre.tasksOfProject(p.id)) {
    if (!q.porId.has(tar)) continue;
    // Relê o card agora: não regrava por cima do que mudou enquanto falava com o Plane.
    try { mudou = (await sincronizaCard(q, await cofre.findTask(tar))) || mudou; } catch (e) { erros.push(`${tar}: ${e.message}`); }
  }
  if (mudou) await cofre.atualizaProjeto(p.id);
  return erros.length ? `Não sincronizei com o Plane: ${erros.join('; ')}` : '';
}

// Nunca derruba a operação do cofre: devolve o aviso (ou ''). Uma sincronização por vez neste processo.
let vez = Promise.resolve();
export function sincronizar(p) {
  vez = vez.then(() => sincronizaProjeto(p)).catch((e) => `Não sincronizei com o Plane: ${e.message}`);
  return vez;
}

export const criarProjeto = async (p) => ({ projeto_plane: (await projetoPlane(p, true)).identifier });
