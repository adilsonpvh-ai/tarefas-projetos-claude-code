// Acesso ao Plane pela API REST (sem biblioteca). Precisa de PLANE_API_KEY, PLANE_BASE_URL e PLANE_WORKSPACE.
// Um Project por sistema analisado; um work item por etapa. O ID da etapa é o do Plane (SIGLA-N), por projeto.

export const STATUSES = ['A fazer', 'Em andamento', 'Concluída', 'Arquivada'];

// O status do card vem do GRUPO do state, não do nome: o usuário pode renomear "Todo" sem quebrar a fila.
const STATUS_GROUP = { 'A fazer': 'unstarted', 'Em andamento': 'started', 'Concluída': 'completed', 'Arquivada': 'cancelled' };
const GROUP_STATUS = { backlog: 'A fazer', unstarted: 'A fazer', started: 'Em andamento', completed: 'Concluída', cancelled: 'Arquivada' };
const SEVERIDADE_PRIORITY = { 'Crítico': 'urgent', Alto: 'high', 'Médio': 'medium', Baixo: 'low' };
const PRIORITY_SEVERIDADE = Object.fromEntries(Object.entries(SEVERIDADE_PRIORITY).map(([k, v]) => [v, k]));

// A chave vai num cabeçalho próprio (X-API-Key), que o fetch NÃO remove ao seguir redirecionamento,
// nem para outro domínio. Por isso a instância tem de ser https (fora de localhost) e o call() recusa redirecionamento.
export function baseUrl() {
  const raw = process.env.PLANE_BASE_URL;
  if (!raw) throw new Error('PLANE_BASE_URL não definido: informe a URL da sua instância do Plane (ex.: https://plane.exemplo.org) na configuração do plugin.');
  let url;
  try { url = new URL(raw.trim()); } catch { throw new Error(`PLANE_BASE_URL não é uma URL válida: ${raw}`); }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error(`PLANE_BASE_URL precisa usar https (a chave da API viaja no cabeçalho da requisição): ${raw}`);
  }
  return raw.trim().replace(/\/+$/, '');
}

export function workspace() {
  // Barra ou espaço no slug gerava links com "//" (https://host//slug/...).
  const slug = String(process.env.PLANE_WORKSPACE ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (!slug) throw new Error('PLANE_WORKSPACE não definido: informe o slug do workspace do Plane na configuração do plugin.');
  return slug;
}

let fetchImpl = (...args) => fetch(...args);
export function setFetch(fn) { fetchImpl = fn; resetCache(); } // só para teste

let projectCache = null;
let itemsPath = null;
export function resetCache() { projectCache = null; itemsPath = null; stateCache.clear(); labelCache.clear(); }

const TIMEOUT_MS = 30_000;
const TENTATIVAS = 3;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Repetir só é seguro em leitura: um POST com 5xx ou timeout pode ter sido gravado (card duplicado).
// 429 é seguro em qualquer método: o Plane recusou sem processar.
const isRead = (method) => method === 'GET';
function retryDelay(res, tentativa) {
  const h = res?.headers?.get?.('retry-after');
  const s = h == null ? NaN : Number(h);
  return Number.isFinite(s) && s >= 0 ? Math.min(s, 30) * 1000 : 1000 * 2 ** (tentativa - 1);
}

async function call(method, path, body) {
  const token = process.env.PLANE_API_KEY;
  if (!token) throw new Error('PLANE_API_KEY não definido. Configure a chave da API do Plane na instalação do plugin (veja o README).');
  const url = `${baseUrl()}/api/v1/workspaces/${workspace()}${path}`;
  let res;
  for (let tentativa = 1; ; tentativa++) {
    try {
      res = await fetchImpl(url, {
        method,
        headers: { 'X-API-Key': token, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error', // seguir redirecionamento levaria a chave para outro domínio
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      if (tentativa < TENTATIVAS && isRead(method)) { await wait(retryDelay(null, tentativa)); continue; }
      const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new Error(timeout ? `O Plane não respondeu em ${TIMEOUT_MS / 1000} s.` : `Falha de rede ao chamar o Plane: ${err?.message}`);
    }
    const retry = res.status === 429 || (res.status >= 500 && isRead(method));
    if (!retry || tentativa >= TENTATIVAS) break;
    await wait(retryDelay(res, tentativa));
  }
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : {}; } catch { json = res.ok ? null : { error: text.slice(0, 300) }; } // 204 vazio é sucesso
  if (json === null) throw new Error(`O Plane respondeu ${res.status} com algo que não é JSON (proxy, tela de login ou URL errada?): "${text.slice(0, 100)}"`);
  if (!res.ok) {
    const hint = res.status === 401 || res.status === 403
      ? ' (a chave da API do Plane é válida e tem acesso a este workspace?)'
      : '';
    throw new Error(`Plane ${res.status}: ${json.error || json.detail || json.message || 'erro'}${hint}`);
  }
  return json;
}

// Plane renomeou "issues" para "work-items"; instância antiga só tem o caminho velho.
// shortcut: descobre o caminho na primeira chamada, cai para /issues/ no 404; remover quando só houver Plane novo.
async function items(projectId, method, suffix = '', body) {
  const tentar = itemsPath ? [itemsPath] : ['work-items', 'issues'];
  for (const [i, nome] of tentar.entries()) {
    try {
      const r = await call(method, `/projects/${projectId}/${nome}/${suffix}`, body);
      itemsPath = nome;
      return r;
    } catch (err) {
      if (i === tentar.length - 1 || !/Plane 404/.test(err.message)) throw err;
    }
  }
}

// O Plane pagina por cursor: next_page_results diz se falta página.
async function listAll(get) {
  const out = [];
  let cursor;
  do {
    const r = await get(cursor);
    out.push(...(r.results ?? r.data ?? []));
    cursor = (r.next_page_results || r.has_more) ? (r.next_cursor ?? undefined) : undefined;
  } while (cursor);
  return out;
}

const qs = (o) => Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

// ---------- projetos ----------

export async function listProjects(recarregar = false) {
  if (recarregar) projectCache = null;
  if (!projectCache) {
    const all = await listAll((cursor) => call('GET', `/projects/?${qs({ per_page: 100, cursor })}`));
    projectCache = all.map((p) => ({
      id: p.id, nome: p.name, sigla: p.identifier, status: statusDaDescricao(p.description), descricao: String(p.description || ''),
      url: `${baseUrl()}/${workspace()}/projects/${p.id}/issues/`,
    }));
  }
  return projectCache;
}

// A primeira linha da descrição do projeto guarda o status do sistema ("Status: Em correção").
export function statusDaDescricao(desc) {
  return String(desc || '').match(/^\s*Status:\s*([^\n]+)/i)?.[1].trim() ?? null;
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// O processo vive a sessão inteira: um projeto criado na interface depois da primeira listagem não estaria no cache.
// Por isso um "não achei" relê a lista uma vez (só se ela já estava em cache; lista recém-lida não precisa de releitura).
async function buscarProjeto(achar) {
  const emCache = !!projectCache;
  let r = achar(await listProjects());
  if (!r.found && emCache) r = achar(await listProjects(true));
  return r;
}

export async function resolveProject(nameOrId) {
  const raw = String(nameOrId || '').trim();
  const r = await buscarProjeto((all) => {
    const exato = all.find((p) => p.id === raw || norm(p.sigla) === norm(raw)) ?? all.find((p) => norm(p.nome) === norm(raw));
    const hits = exato ? [] : all.filter((p) => norm(p.nome).includes(norm(raw)));
    return { all, exato, hits, found: !!exato || hits.length > 0 };
  });
  if (r.exato) return r.exato;
  if (r.hits.length === 1) return r.hits[0];
  const names = r.all.map((p) => `${p.nome} (${p.sigla})`).join('; ');
  throw new Error(r.hits.length ? `Mais de um projeto combina com "${raw}": ${r.hits.map((p) => p.nome).join('; ')}` : `Projeto "${raw}" não encontrado. Existentes: ${names}`);
}

const projetoQue = async (pred) => (await buscarProjeto((all) => { const p = all.find(pred); return { p, found: !!p }; })).p;

// Projeto do Plane de um repositório. Cada repositório abre card só no projeto dele, nunca em outro.
// Ordem: sigla marcada no CLAUDE.md/AGENTS.md ("Plane: APP"); linha "Origem:" da descrição do projeto com a pasta
// ou o remoto (owner/repo); nome ou sigla igual ao da pasta. Mais de um no mesmo passo é ambíguo: pergunta, não escolhe.
export function casarProjeto(projetos, { sigla, pasta, remote }) {
  const lista = () => projetos.map((p) => `${p.nome} (${p.sigla})`).join('; ');
  const slug = String(remote || '').match(/[:/]([^/:]+\/[^/]+?)(?:\.git)?\/?$/)?.[1];
  const unico = (hits, como) => {
    if (hits.length > 1) throw new Error(`Mais de um projeto combina com este repositório (${como}): ${hits.map((p) => p.nome).join('; ')}. Marque "Plane: SIGLA" no CLAUDE.md do repositório.`);
    return hits.length ? { projeto: hits[0], como } : null;
  };
  if (sigla) {
    const hit = unico(projetos.filter((p) => norm(p.sigla) === norm(sigla)), `"Plane: ${sigla}" no CLAUDE.md`);
    if (!hit) throw new Error(`O CLAUDE.md do repositório aponta para a sigla "${sigla}", que não existe no workspace. Existentes: ${lista()}`);
    return hit;
  }
  const origem = (p) => norm(String(p.descricao || '').match(/^\s*Origem:\s*(.+)$/im)?.[1]);
  // Igualdade de segmento, não substring: "pay" não casa com ...\payments. Cada parte da Origem (fora e dentro dos parênteses)
  // é um caminho ou URL; vale o último segmento igual à pasta, ou os dois últimos (owner/repo) iguais ao do remoto.
  const origemCasa = (o) => o.split(/[()]/).some((parte) => {
    const segs = parte.trim().replace(/(\.git)?\/*$/, '').split(/[\\/:]/).map((s) => s.trim()).filter(Boolean);
    return (norm(pasta) && segs.at(-1) === norm(pasta)) || (slug && segs.slice(-2).join('/') === norm(slug));
  });
  const porOrigem = projetos.filter((p) => origem(p) && origemCasa(origem(p)));
  const achado = unico(porOrigem, 'campo Origem do projeto')
    ?? unico(projetos.filter((p) => norm(pasta) && (norm(p.nome) === norm(pasta) || norm(p.sigla) === norm(pasta))), 'nome ou sigla igual ao da pasta');
  if (!achado) throw new Error(`Nenhum projeto do Plane é deste repositório (pasta "${pasta}"). Não crie o card em outro projeto: escolha entre ${lista()}, ou crie o projeto deste sistema.`);
  return achado;
}

export async function projectById(id) {
  const p = await projetoQue((x) => x.id === id);
  if (!p) throw new Error(`Projeto ${id} não encontrado no workspace "${workspace()}".`);
  return p;
}

// ---------- states e labels ----------

const stateCache = new Map();
export async function statesOf(projectId) {
  if (!stateCache.has(projectId)) {
    stateCache.set(projectId, await listAll((cursor) => call('GET', `/projects/${projectId}/states/?${qs({ per_page: 100, cursor })}`)));
  }
  return stateCache.get(projectId);
}

// Os 5 states que o plugin espera num projeto. Arquivada e Cancelada dividem o grupo cancelled (o Plane não tem grupo de arquivado).
const STATES_PADRAO = [
  { name: 'A fazer', group: 'unstarted', color: '#60646C' },
  { name: 'Em andamento', group: 'started', color: '#F59E0B' },
  { name: 'Concluída', group: 'completed', color: '#46A758' },
  { name: 'Arquivada', group: 'cancelled', color: '#9AA4BC' },
  { name: 'Cancelada', group: 'cancelled', color: '#DC3E42' },
];

// Cria só o que falta: um state existe quando o grupo já tem um com o mesmo nome (sem acento nem maiúscula). Nunca renomeia nem apaga.
// shortcut: "Todo" não conta como "A fazer" (o nome é outro), então os dois convivem; renomear fica com o usuário.
export async function ensureStates(projectId) {
  stateCache.delete(projectId);
  const existentes = await statesOf(projectId);
  const criados = [];
  try {
    for (const p of STATES_PADRAO) {
      if (existentes.some((s) => s.group === p.group && norm(s.name) === norm(p.name))) continue;
      await call('POST', `/projects/${projectId}/states/`, p);
      criados.push(p.name);
    }
  } finally { stateCache.delete(projectId); } // falha no meio não deixa a lista velha no cache
  return criados;
}

function escolheState(states, status, grupo) {
  const ativos = states.filter((s) => !s.is_triage);
  const doGrupo = ativos.filter((s) => s.group === grupo);
  // "A fazer" aceita backlog quando o projeto não tem state "unstarted".
  const alt = grupo === 'unstarted' ? ativos.filter((s) => s.group === 'backlog') : [];
  // No grupo cancelled convivem Arquivada e Cancelada: o status pedido escolhe pelo nome; nos demais grupos vale o state default.
  const porNome = grupo === 'cancelled' ? doGrupo.find((s) => norm(s.name) === norm(status)) : null;
  return porNome ?? doGrupo.find((s) => s.is_default) ?? doGrupo[0] ?? alt.find((s) => s.is_default) ?? alt[0];
}

export async function stateFor(projectId, status) {
  const grupo = STATUS_GROUP[status];
  if (!grupo) throw new Error(`Status inválido: "${status}". Use um de: ${STATUSES.join(' | ')}.`);
  let escolhido = escolheState(await statesOf(projectId), status, grupo);
  if (!escolhido) {
    const semState = `O projeto não tem nenhum state do grupo "${grupo}" para "${status}".`;
    try { await ensureStates(projectId); } catch (err) { throw new Error(`${semState} Tentei criar os states e falhou: ${err.message}`); }
    escolhido = escolheState(await statesOf(projectId), status, grupo);
    if (!escolhido) throw new Error(`${semState} Crie um no Plane.`);
  }
  return escolhido;
}

// PATCH do work item com o state do status pedido. Se o Plane recusar (400/404) e, relendo os states, o escolhido for outro
// (renomeado ou trocado depois do cache), repete uma única vez. Qualquer outro erro, ou o mesmo state, sobe como veio.
async function patchComState(task, status, extra = {}) {
  const projectId = task.projeto.id;
  const state = await stateFor(projectId, status);
  const patch = (s) => items(projectId, 'PATCH', `${task.item.id}/`, { ...extra, state: s.id });
  try {
    await patch(state);
  } catch (err) {
    if (!/Plane (400|404)\b/.test(err.message)) throw err;
    stateCache.delete(projectId);
    const novo = await stateFor(projectId, status);
    if (novo.id === state.id) throw err;
    await patch(novo);
  }
}

const labelCache = new Map();
async function labelsOf(projectId) {
  if (!labelCache.has(projectId)) {
    labelCache.set(projectId, await listAll((cursor) => call('GET', `/projects/${projectId}/labels/?${qs({ per_page: 100, cursor })}`)));
  }
  return labelCache.get(projectId);
}

// Label "Área: Código", "Esp: QA" e "Prompt: Prompt 2 - Código". Label é por projeto: a que falta é criada no projeto do card.
export async function labelIds(projectId, pares) {
  const todas = await labelsOf(projectId);
  const ids = [];
  for (const [prefixo, valor] of Object.entries(pares)) {
    if (!valor) continue;
    const alvo = `${prefixo}: ${valor}`;
    let hit = todas.find((l) => norm(l.name) === norm(alvo));
    if (!hit) {
      try {
        hit = await call('POST', `/projects/${projectId}/labels/`, { name: alvo });
      } catch (e) {
        // Cache velho: a label foi criada à mão depois que o servidor a listou. Relê e usa a existente.
        labelCache.delete(projectId);
        hit = (await labelsOf(projectId)).find((l) => norm(l.name) === norm(alvo));
        if (!hit) throw e;
        todas.splice(0, todas.length, ...(await labelsOf(projectId)));
        ids.push(hit.id);
        continue;
      }
      todas.push(hit); // o cache vale para os próximos cards do mesmo projeto
    }
    ids.push(hit.id);
  }
  return ids;
}

// Valores de Área, Especialista e Tipo de prompt que o projeto aceita: o padrão mais os das labels dele.
export const OPCOES_PADRAO = {
  area: ['Código', 'Visual'],
  especialista: ['Arquitetura', 'Front-end', 'Back-end', 'Banco de dados', 'Segurança', 'Performance', 'UI/UX', 'Acessibilidade', 'QA', 'DevOps'],
  prompt_tipo: ['Prompt 1 - Críticas', 'Prompt 2 - Código', 'Prompt 3 - Visual', 'Prompt 4 - Ajustes'],
};
const PREFIXO_OPCAO = { area: 'Área', especialista: 'Esp', prompt_tipo: 'Prompt' };

export async function opcoesDoProjeto(projectId) {
  const todas = await labelsOf(projectId);
  const out = {};
  for (const [campo, prefixo] of Object.entries(PREFIXO_OPCAO)) {
    const doProjeto = todas.map((l) => labelValor([l], prefixo)).filter(Boolean);
    const extras = doProjeto.filter((v) => !OPCOES_PADRAO[campo].some((p) => norm(p) === norm(v)));
    out[campo] = { prefixo, valores: [...OPCOES_PADRAO[campo], ...extras], do_projeto: extras };
  }
  return out;
}

export function labelValor(labels, prefixo) {
  const re = new RegExp(`^${prefixo}:\\s*(.+)$`, 'i');
  for (const l of labels || []) {
    const m = String(l.name ?? l).match(re);
    if (m) return m[1].trim();
  }
  return null;
}

// ---------- HTML ----------

export const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
export const unesc = (s) => String(s ?? '')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&');
const semTags = (h) => unesc(String(h).replace(/<[^>]+>/g, ''));

// Formas da lista de critérios que o Plane devolve (vistas no TPM-1/TPM-11 reais): `ul.todo-list` (a que criar_tarefa gravava até a v3.2),
// `ul[data-type=taskList]` (a lista de marcar nativa do editor) e `ul` comum (o editor descarta o checkbox do todo-list ao salvar; o estado
// "feito" se perde, o texto fica). Procura primeiro na seção h2 "Critérios de aceite": o editor também vira taskList o "- [ ]" do prompt.
const LISTA = /<ul\b[^>]*>[\s\S]*?<\/ul>/i;
const LISTA_MARCAVEL = /<ul\b[^>]*(?:todo-list|data-type\s*=\s*"taskList")[^>]*>[\s\S]*?<\/ul>/i;

function listaDeCriterios(html) {
  const h = String(html || '');
  const t = h.match(/<h2\b[^>]*>\s*Crit[ée]rios de aceite\s*<\/h2>/i);
  if (t) {
    const ini = t.index + t[0].length;
    const prox = h.slice(ini).search(/<h2\b/i);
    const m = LISTA.exec(h.slice(ini, prox < 0 ? h.length : ini + prox));
    // Seção sem lista (ex.: virou <ol> ou parágrafos): não cai no taskList do prompt, que não é critério.
    // shortcut: lista aninhada nos critérios não é tratada (o <ul> interno fecha a lista), nenhum card usa; tratar se aparecer.
    return m && { ini: ini + m.index, fim: ini + m.index + m[0].length };
  }
  const m = LISTA_MARCAVEL.exec(h);
  return m && { ini: m.index, fim: m.index + m[0].length };
}

// O "checked" de verdade não pode estar colado em outro nome: data-checked="false" tem "checked" dentro.
const temChecked = (s) => /data-checked\s*=\s*"true"/i.test(s) || /(?<![-\w])checked\b/i.test(s);

export function parseCriterios(html) {
  const l = listaDeCriterios(html);
  if (!l) return [];
  return [...String(html).slice(l.ini, l.fim).matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/gi)].map(([, attrs, corpo]) => {
    const inputs = corpo.match(/<input[^>]*>/gi)?.join(' ') ?? '';
    return { texto: semTags(corpo.replace(/<input[^>]*>/gi, '')).trim(), feito: temChecked(attrs) || temChecked(inputs) };
  });
}

// Forma nativa do editor do Plane (taskList/taskItem): é a que ele mantém como checkbox ao salvar.
export function criteriosHtml(criterios) {
  const li = criterios.map(({ texto, feito }) =>
    `<li data-checked="${feito ? 'true' : 'false'}" data-type="taskItem"><label><input type="checkbox"${feito ? ' checked="checked"' : ''}><span></span></label><div><p>${esc(texto)}</p></div></li>`);
  return `<ul data-type="taskList">${li.join('')}</ul>`;
}

const paras = (texto) => String(texto ?? '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

// O editor do Plane corta o <pre> na primeira linha em branco e o card fica sem o resto do prompt: não grave nenhuma.
// shortcut: linhas em branco dentro de exemplos do prompt também somem; se isso atrapalhar, use uma linha só com "·".
const semLinhasEmBranco = (t) => String(t ?? '').split(/\r?\n/).filter((l) => l.trim()).join('\n');

export function buildDescription({ ia_recomendada, onde, problema, depende_de, prompt, criterios, validacao }) {
  const linha = (rotulo, valor) => (valor ? `<p>${rotulo}: ${esc(valor)}</p>` : '');
  return [
    linha('IA recomendada', ia_recomendada),
    linha('Onde', onde),
    '<h2>Problema e impacto</h2>', paras(problema),
    `<p>Depende de: ${esc(depende_de || 'nenhuma')}.</p>`,
    '<h2>Prompt</h2>', `<pre><code>${esc(semLinhasEmBranco(prompt))}</code></pre>`,
    '<h2>Critérios de aceite</h2>', criteriosHtml(criterios.map((texto) => ({ texto, feito: false }))),
    '<h2>Validação</h2>', paras(validacao),
  ].join('');
}

// Troca a lista de critérios dentro de uma descrição já gravada, sem mexer no resto.
export function trocaCriterios(html, criterios) {
  const h = String(html || '');
  const l = listaDeCriterios(h);
  return l ? h.slice(0, l.ini) + criteriosHtml(criterios) + h.slice(l.fim) : h;
}

export function appendNoteHtml(html, title, text) {
  const itens = String(text).split('\n').map((l) => l.trim().replace(/^[-•]\s*/, '')).filter(Boolean);
  return `${html || ''}<h2>${esc(title)}</h2><ul>${itens.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
}

// Descrição em HTML → texto corrido, para parseDeps e para o corpo que o agente lê.
export function htmlParaTexto(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(h[1-6]|p|li|div|pre)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '- ')
    .replace(/<h[1-6][^>]*>/gi, '## ')
    .split('\n').map((l) => semTags(l).trim()).filter(Boolean).join('\n');
}

// ---------- cards ----------

export function shapeTask(item, projeto) {
  const grupo = item.state_detail?.group ?? item.state?.group ?? null;
  const t = {
    tar: `${projeto.sigla}-${item.sequence_id}`,
    numero: item.sequence_id,
    nome: item.name,
    status: GROUP_STATUS[grupo] ?? null,
    severidade: PRIORITY_SEVERIDADE[item.priority] ?? null,
    area: labelValor(item.label_details ?? item.labels, 'Área'),
    especialista: labelValor(item.label_details ?? item.labels, 'Esp'),
    prompt_tipo: labelValor(item.label_details ?? item.labels, 'Prompt'),
    ia_recomendada: campoDaDescricao(item.description_html, 'IA recomendada'),
    onde: campoDaDescricao(item.description_html, 'Onde'),
    projeto_id: projeto.id,
    page_id: item.id,
    url: `${baseUrl()}/${workspace()}/projects/${projeto.id}/issues/${item.id}`,
  };
  // O work item cru e o projeto viajam junto com o card, sem aparecer na resposta das ferramentas.
  Object.defineProperty(t, 'item', { value: item, enumerable: false });
  Object.defineProperty(t, 'projeto', { value: projeto, enumerable: false });
  return t;
}

export function campoDaDescricao(html, rotulo) {
  const texto = htmlParaTexto(html);
  const re = new RegExp(`^${rotulo}:\\s*(.+)$`, 'im');
  return texto.match(re)?.[1].trim() || null;
}

// "APP-12" → { sigla: 'APP', numero: 12 }
export function parseTar(value) {
  const m = String(value ?? '').trim().match(/^([A-Za-z][A-Za-z0-9]*?)[-\s]?(\d+)$/); // não guloso: "A12" é A-12; "A1-2" segue sendo A1-2
  if (!m) throw new Error(`Informe a etapa como SIGLA-N, ex.: "APP-12" (recebido: "${value}")`);
  return { sigla: m[1].toUpperCase(), numero: Number(m[2]) };
}

export async function tasksOfProject(projectId) {
  const projeto = await projectById(projectId);
  const all = await listAll((cursor) => items(projectId, 'GET', `?${qs({ per_page: 100, cursor, expand: 'state,labels' })}`));
  return all.map((i) => shapeTask(i, projeto));
}

// O Plane não busca work item por sequence_id: resolve o projeto pela sigla e varre a lista dele.
export async function findTask(tar) {
  const { sigla, numero } = parseTar(tar);
  const projeto = await projetoQue((p) => norm(p.sigla) === norm(sigla));
  if (!projeto) throw new Error(`Nenhum projeto com a sigla "${sigla}" no workspace "${workspace()}".`);
  const all = await listAll((cursor) => items(projeto.id, 'GET', `?${qs({ per_page: 100, cursor, expand: 'state,labels' })}`));
  const item = all.find((i) => i.sequence_id === numero);
  if (!item) throw new Error(`${sigla}-${numero} não encontrado no projeto "${projeto.nome}".`);
  return shapeTask(item, projeto);
}

// Seções que o esqueleto do prompt exige; criar_tarefa recusa o que não tiver, e ler_tarefa desconfia do que voltar sem elas.
export const SECOES_PROMPT = ['# PAPEL', '# CONTEXTO', '# OBJETIVO', '# TAREFAS', '# ESCOPO E PARADA', '# CRITÉRIOS DE ACEITE', '# VALIDAÇÃO', '# COMMITS', '# AVISO NO CHAT'];

export function readBody(task) {
  const html = task.item.description_html || '';
  const prompt = lePrompt(html);
  return { texto: htmlParaTexto(html), prompt, promptCompleto: prompt != null && SECOES_PROMPT.every((s) => prompt.includes(s)), criterios: parseCriterios(html), html };
}

const textoDoBloco = (h) => unesc(String(h).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim();

// O editor do Plane reescreve a descrição quando o card é editado e salvo na interface (só abrir não reescreve; confirmado com o TPM-11): o bloco <pre> do prompt é cortado na primeira linha em branco
// e o resto vira títulos, parágrafos e listas soltos (com <code> inline). Reconstrói o texto de tudo entre o título "Prompt" e "Critérios de aceite".
function blocosParaTexto(html) {
  const linhas = [];
  for (const [, tag, attrs, corpo] of html.matchAll(/<(pre|h[1-6]|p|ol|ul)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const t = tag.toLowerCase();
    if (t === 'pre') linhas.push(unesc(corpo.replace(/<[^>]+>/g, '')).replace(/\n+$/, ''));
    else if (t[0] === 'h') linhas.push(`${'#'.repeat(Number(t[1]))} ${textoDoBloco(corpo)}`);
    else if (t === 'p') linhas.push(textoDoBloco(corpo));
    else {
      const tarefas = /data-type\s*=\s*"taskList"/i.test(attrs);
      [...corpo.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/gi)].forEach(([, liAttrs, li], i) => {
        const marca = tarefas ? `- [${temChecked(liAttrs) ? 'x' : ' '}] ` : t === 'ol' ? `${i + 1}. ` : '- ';
        linhas.push(marca + textoDoBloco(li.replace(/<label\b[\s\S]*?<\/label>/gi, '')));
      });
    }
  }
  return linhas.filter((l) => l !== '').join('\n');
}

export function lePrompt(html) {
  const h = String(html || '');
  const ini = h.search(/<h2\b[^>]*>\s*Prompt\s*<\/h2>/i);
  if (ini >= 0) {
    const resto = h.slice(ini).replace(/^<h2\b[^>]*>\s*Prompt\s*<\/h2>/i, '');
    const fim = resto.search(/<h2\b[^>]*>\s*Crit[ée]rios de aceite\s*<\/h2>/i);
    const texto = blocosParaTexto(fim >= 0 ? resto.slice(0, fim) : resto);
    if (texto) return texto;
  }
  const m = h.match(/<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/i);
  return m ? unesc(m[1]) : null;
}

// "Depende de: APP-1 e APP-2" → ['APP-1', 'APP-2']. Lê o cabeçalho do corpo e o do prompt.
// `siglas` (Set em maiúsculas, de siglasDoWorkspace) descarta o que parece ID mas não é de projeto nosso, como "UTF-8" ou "SHA-256".
export function parseDeps(text, siglas) {
  const deps = new Set();
  for (const m of String(text || '').matchAll(/Depende de:?\**:?\s*([^\n]*)/gi)) {
    for (const n of m[1].matchAll(/\b([A-Z][A-Z0-9]*)-(\d+)\b/g)) if (!siglas || siglas.has(n[1])) deps.add(`${n[1]}-${n[2]}`);
  }
  return [...deps];
}

export async function siglasDoWorkspace() {
  return new Set((await listProjects()).map((p) => String(p.sigla).toUpperCase()));
}

export async function setStatus(task, status) {
  await patchComState(task, status);
  task.status = status;
  return status;
}

export async function createTask({ projectId, nome, severidade, area, especialista, prompt_tipo, onde, ia_recomendada, corpo }) {
  const projeto = await projectById(projectId);
  // Card Arquivada (Cancelled) não conta: o nome pode ser reaproveitado. Uma varredura do projeto por criação (sem cache).
  const repetido = (await tasksOfProject(projectId)).find((t) => t.status !== 'Arquivada' && norm(t.nome) === norm(nome));
  if (repetido) throw new Error(`Já existe o card ${repetido.tar} (${repetido.status}) com este nome ("${repetido.nome}") no projeto ${projeto.nome}: use-o em vez de criar outro.`);
  const opcoes = await opcoesDoProjeto(projectId);
  for (const [campo, valor] of Object.entries({ area, especialista, prompt_tipo })) {
    const { prefixo, valores } = opcoes[campo];
    if (!valores.some((v) => norm(v) === norm(valor))) {
      throw new Error(`${prefixo} "${valor}" não existe no projeto ${projeto.nome}. Opções: ${valores.join('; ')}. Para um valor novo, crie a label "${prefixo}: ${valor}" no Plane.`);
    }
  }
  const state = await stateFor(projectId, 'A fazer');
  const labels = await labelIds(projectId, { 'Área': area, Esp: especialista, Prompt: prompt_tipo });
  const criado = await items(projectId, 'POST', '', {
    name: nome,
    state: state.id,
    priority: SEVERIDADE_PRIORITY[severidade] ?? 'none',
    ...(labels.length ? { labels } : {}),
    description_html: '<p>Gravando o corpo…</p>',
  });
  const tar = `${projeto.sigla}-${criado.sequence_id}`;
  try {
    // O SIGLA-N só existe depois de criar: troca o marcador "TAR-N" do prompt pelo ID real.
    const fix = (s) => String(s).replace(/\bTAR-N\b/g, tar);
    const description_html = buildDescription({
      ia_recomendada, onde,
      problema: fix(corpo.problema), depende_de: corpo.depende_de, prompt: fix(corpo.prompt),
      criterios: corpo.criterios.map(fix), validacao: fix(corpo.validacao),
    });
    await items(projectId, 'PATCH', `${criado.id}/`, { description_html });
    return { tar, url: `${baseUrl()}/${workspace()}/projects/${projectId}/issues/${criado.id}`, page_id: criado.id };
  } catch (err) {
    // Card sem corpo entraria na fila como tarefa vazia: some da fila indo para Cancelled.
    const destino = await stateFor(projectId, 'Arquivada')
      .then((s) => items(projectId, 'PATCH', `${criado.id}/`, { state: s.id }))
      .then(() => `o card incompleto ${tar} foi para Cancelled`, () => `apague à mão o card incompleto ${tar}`);
    throw new Error(`Falha ao gravar o card (${err.message}); ${destino}. Crie de novo.`);
  }
}

const VEREDITO_STATUS = { CONCLUIDA: 'Concluída', PARCIAL: 'Em andamento', NAO_CONCLUIDA: 'A fazer' };

// Valida tudo antes de gravar. Uma só escrita: critérios, nota e state vão no mesmo PATCH,
// então repetir depois de uma falha não duplica nada.
export async function closeTask(task, criterios, { veredito, atendidos = [], oQueFalta }) {
  const status = VEREDITO_STATUS[veredito];
  if (!status) throw new Error(`Veredito inválido: "${veredito}".`);
  if (veredito !== 'CONCLUIDA' && !oQueFalta?.trim()) throw new Error('Informe o_que_falta.');
  if (veredito === 'PARCIAL' && !atendidos.length) throw new Error('Em PARCIAL, informe criterios_atendidos (nenhum atendido é NAO_CONCLUIDA).');
  if (veredito === 'CONCLUIDA' && !criterios.length) throw new Error('O card não tem critérios legíveis, então não dá para conferir nem fechar como CONCLUIDA: no Plane, refaça os critérios como lista de marcar na seção "Critérios de aceite" e tente de novo.');
  const fora = atendidos.filter((n) => n > criterios.length);
  if (fora.length) throw new Error(`Critério ${fora.join(', ')} não existe: o card tem ${criterios.length}.`);
  const done = veredito === 'CONCLUIDA' ? criterios.map((_, i) => i + 1) : atendidos;
  let html = trocaCriterios(task.item.description_html || '', criterios.map((c, i) => ({ texto: c.texto, feito: done.includes(i + 1) })));
  if (oQueFalta?.trim()) html = appendNoteHtml(html, `O que falta (${new Date().toISOString().slice(0, 10)})`, oQueFalta);
  await patchComState(task, status, { description_html: html });
  return status;
}

// Projeto novo para um sistema novo. A descrição segue o padrão: Status na primeira linha e Origem,
// que é por onde projeto_do_repositorio acha o projeto depois. Nunca duplica nome nem sigla.
export async function createProject({ nome, sigla, origem, stack, ferramenta_destino, hoje = new Date().toISOString().slice(0, 10) }) {
  const id = String(sigla || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]{1,11}$/.test(id)) throw new Error(`Sigla inválida: "${sigla}". Use de 2 a 12 letras ou números maiúsculos, começando por letra.`);
  const name = String(nome || '').trim();
  if (!name) throw new Error('Informe o nome do projeto.');
  const igual = (await listProjects()).find((p) => norm(p.sigla) === norm(id) || norm(p.nome) === norm(name));
  if (igual) throw new Error(`Já existe o projeto ${igual.nome} (${igual.sigla}): use-o em vez de criar outro.`);
  const description = [
    'Status: Em análise', `Origem: ${origem}`, stack && `Stack: ${stack}`, ferramenta_destino && `Ferramenta de destino: ${ferramenta_destino}`, `Analisado em: ${hoje}`,
  ].filter(Boolean).join('\n');
  const p = await call('POST', '/projects/', { name, identifier: id, description });
  projectCache = null;
  // O projeto já existe: se os states falharem, devolve o erro junto em vez de perder o projeto criado.
  let states_criados = [];
  let states_erro;
  try { states_criados = await ensureStates(p.id); } catch (err) { states_erro = err.message; }
  return { projeto: p.name ?? name, sigla: p.identifier ?? id, id: p.id, url: `${baseUrl()}/${workspace()}/projects/${p.id}/issues/`, states_criados, ...(states_erro ? { states_erro } : {}) };
}

// Status do sistema na primeira linha da descrição do projeto.
export async function setProjectStatus(projectId, status) {
  const p = await projectById(projectId);
  const atual = await call('GET', `/projects/${projectId}/`);
  const resto = String(atual.description || '').replace(/^\s*Status:[^\n]*\n?/i, '');
  await call('PATCH', `/projects/${projectId}/`, { description: `Status: ${status}\n${resto}`.trimEnd() });
  projectCache = null;
  return { projeto: p.nome, status };
}
