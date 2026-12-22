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
  try { url = new URL(raw); } catch { throw new Error(`PLANE_BASE_URL não é uma URL válida: ${raw}`); }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error(`PLANE_BASE_URL precisa usar https (a chave da API viaja no cabeçalho da requisição): ${raw}`);
  }
  return raw.replace(/\/+$/, '');
}

export function workspace() {
  const slug = process.env.PLANE_WORKSPACE;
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
  try { json = JSON.parse(text); } catch { json = { error: text.slice(0, 300) }; }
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

export async function listProjects() {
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

export async function resolveProject(nameOrId) {
  const raw = String(nameOrId || '').trim();
  const all = await listProjects();
  const exato = all.find((p) => p.id === raw || norm(p.sigla) === norm(raw));
  if (exato) return exato;
  const hits = all.filter((p) => norm(p.nome).includes(norm(raw)));
  if (hits.length === 1) return hits[0];
  const names = all.map((p) => `${p.nome} (${p.sigla})`).join('; ');
  throw new Error(hits.length ? `Mais de um projeto combina com "${raw}": ${hits.map((p) => p.nome).join('; ')}` : `Projeto "${raw}" não encontrado. Existentes: ${names}`);
}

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
  const porOrigem = projetos.filter((p) => origem(p) && ((norm(pasta).length >= 3 && origem(p).includes(norm(pasta))) || (slug && origem(p).includes(norm(slug)))));
  const achado = unico(porOrigem, 'campo Origem do projeto')
    ?? unico(projetos.filter((p) => norm(pasta) && (norm(p.nome) === norm(pasta) || norm(p.sigla) === norm(pasta))), 'nome ou sigla igual ao da pasta');
  if (!achado) throw new Error(`Nenhum projeto do Plane é deste repositório (pasta "${pasta}"). Não crie o card em outro projeto: escolha entre ${lista()}, ou crie o projeto deste sistema.`);
  return achado;
}

export async function projectById(id) {
  const p = (await listProjects()).find((x) => x.id === id);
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

export async function stateFor(projectId, status) {
  const grupo = STATUS_GROUP[status];
  if (!grupo) throw new Error(`Status inválido: "${status}". Use um de: ${STATUSES.join(' | ')}.`);
  const states = (await statesOf(projectId)).filter((s) => !s.is_triage);
  const doGrupo = states.filter((s) => s.group === grupo);
  // "A fazer" aceita backlog quando o projeto não tem state "unstarted".
  const alt = grupo === 'unstarted' ? states.filter((s) => s.group === 'backlog') : [];
  const escolhido = doGrupo.find((s) => s.is_default) ?? doGrupo[0] ?? alt.find((s) => s.is_default) ?? alt[0];
  if (!escolhido) throw new Error(`O projeto não tem nenhum state do grupo "${grupo}" para "${status}". Crie um no Plane.`);
  return escolhido;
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

// O Plane reescreve a lista ao salvar: class="todo-list" vira classes de layout; data-type="taskList" fica.
const TODO_LIST = /<ul[^>]*(?:class="[^"]*todo-list[^"]*"|data-type="taskList")[^>]*>([\s\S]*?)<\/ul>/i;

// shortcut: o Plane normaliza o HTML do editor, então a leitura aceita as formas conhecidas de checkbox
// (atributo checked no <li> ou no <input>, e data-checked="true"); confirmar numa ida e volta real e simplificar.
// O "checked" de verdade não pode estar colado em outro nome: data-checked="false" tem "checked" dentro.
const temChecked = (s) => /data-checked\s*=\s*"true"/i.test(s) || /(?<![-\w])checked\b/i.test(s);

export function parseCriterios(html) {
  const bloco = String(html || '').match(TODO_LIST)?.[1];
  if (!bloco) return [];
  return [...bloco.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/gi)].map(([, attrs, corpo]) => {
    const inputs = corpo.match(/<input[^>]*>/gi)?.join(' ') ?? '';
    return { texto: semTags(corpo.replace(/<input[^>]*>/gi, '')).trim(), feito: temChecked(attrs) || temChecked(inputs) };
  });
}

export function criteriosHtml(criterios) {
  const li = criterios.map(({ texto, feito }) =>
    `<li class="todo-list-item" data-checked="${feito ? 'true' : 'false'}"><input type="checkbox"${feito ? ' checked' : ''}><span>${esc(texto)}</span></li>`);
  return `<ul class="todo-list">${li.join('')}</ul>`;
}

const paras = (texto) => String(texto ?? '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

export function buildDescription({ ia_recomendada, onde, problema, depende_de, prompt, criterios, validacao }) {
  const linha = (rotulo, valor) => (valor ? `<p>${rotulo}: ${esc(valor)}</p>` : '');
  return [
    linha('IA recomendada', ia_recomendada),
    linha('Onde', onde),
    '<h2>Problema e impacto</h2>', paras(problema),
    `<p>Depende de: ${esc(depende_de || 'nenhuma')}.</p>`,
    '<h2>Prompt</h2>', `<pre><code>${esc(prompt)}</code></pre>`,
    '<h2>Critérios de aceite</h2>', criteriosHtml(criterios.map((texto) => ({ texto, feito: false }))),
    '<h2>Validação</h2>', paras(validacao),
  ].join('');
}

// Troca a lista de critérios dentro de uma descrição já gravada, sem mexer no resto.
export function trocaCriterios(html, criterios) {
  return String(html || '').replace(TODO_LIST, () => criteriosHtml(criterios));
}

export function appendNoteHtml(html, title, text) {
  const itens = String(text).split('\n').map((l) => l.trim().replace(/^[-•]\s*/, '')).filter(Boolean);
  return `${html || ''}<h2>${esc(title)}</h2><ul>${itens.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
}

// Descrição em HTML → texto corrido, para parseDeps e para o corpo que o agente lê.
export function htmlParaTexto(html) {
  return String(html || '')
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
  const m = String(value ?? '').trim().match(/^([A-Za-z][A-Za-z0-9]*)[-\s]?(\d+)$/);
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
  const projeto = (await listProjects()).find((p) => norm(p.sigla) === norm(sigla));
  if (!projeto) throw new Error(`Nenhum projeto com a sigla "${sigla}" no workspace "${workspace()}".`);
  const all = await listAll((cursor) => items(projeto.id, 'GET', `?${qs({ per_page: 100, cursor, expand: 'state,labels' })}`));
  const item = all.find((i) => i.sequence_id === numero);
  if (!item) throw new Error(`${sigla}-${numero} não encontrado no projeto "${projeto.nome}".`);
  return shapeTask(item, projeto);
}

export function readBody(task) {
  const html = task.item.description_html || '';
  return { texto: htmlParaTexto(html), prompt: lePrompt(html), criterios: parseCriterios(html), html };
}

export function lePrompt(html) {
  const m = String(html || '').match(/<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/i);
  return m ? unesc(m[1]) : null;
}

// "Depende de: APP-1 e APP-2" → ['APP-1', 'APP-2']. Lê o cabeçalho do corpo e o do prompt.
export function parseDeps(text) {
  const deps = new Set();
  for (const m of String(text || '').matchAll(/Depende de:?\**:?\s*([^\n]*)/gi)) {
    for (const n of m[1].matchAll(/\b([A-Z][A-Z0-9]*-\d+)\b/g)) deps.add(n[1].toUpperCase());
  }
  return [...deps];
}

export async function setStatus(task, status) {
  const state = await stateFor(task.projeto.id, status);
  await items(task.projeto.id, 'PATCH', `${task.item.id}/`, { state: state.id });
  task.status = status;
  return status;
}

export async function createTask({ projectId, nome, severidade, area, especialista, prompt_tipo, onde, ia_recomendada, corpo }) {
  if (corpo.prints?.length) {
    throw new Error('Anexar prints ainda não está disponível no Plane: crie o card sem "prints" e anexe a imagem à mão no work item.');
  }
  const projeto = await projectById(projectId);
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
  const fora = atendidos.filter((n) => n > criterios.length);
  if (fora.length) throw new Error(`Critério ${fora.join(', ')} não existe: o card tem ${criterios.length}.`);
  const done = veredito === 'CONCLUIDA' ? criterios.map((_, i) => i + 1) : atendidos;
  const state = await stateFor(task.projeto.id, status);
  let html = trocaCriterios(task.item.description_html || '', criterios.map((c, i) => ({ texto: c.texto, feito: done.includes(i + 1) })));
  if (oQueFalta?.trim()) html = appendNoteHtml(html, `O que falta (${new Date().toISOString().slice(0, 10)})`, oQueFalta);
  await items(task.projeto.id, 'PATCH', `${task.item.id}/`, { description_html: html, state: state.id });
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
  return { projeto: p.name ?? name, sigla: p.identifier ?? id, id: p.id, url: `${baseUrl()}/${workspace()}/projects/${p.id}/issues/` };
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
