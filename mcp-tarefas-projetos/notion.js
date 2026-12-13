// Acesso ao Notion pela API REST (sem biblioteca). Precisa de NOTION_TOKEN e NOTION_TASKS_DB.
// Bases: "Tarefas de projetos" (obrigatória) e "Projetos analisados" (opcional), do modelo descrito no README.
import { lstat, readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

const API = 'https://api.notion.com/v1';
const VERSION = '2022-06-28';

export const PROJECTS_DB = process.env.NOTION_PROJECTS_DB || '';

export function tasksDb() {
  const id = process.env.NOTION_TASKS_DB;
  if (!id) throw new Error('NOTION_TASKS_DB não definido: informe o ID da base "Tarefas de projetos" na configuração do plugin (veja o README).');
  return id;
}

export const STATUSES = ['A fazer', 'Em andamento', 'Concluída', 'Arquivada'];

const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const MAX_UPLOAD = 20 * 1024 * 1024; // limite do envio simples do Notion

// Confere a assinatura do arquivo: só sobe imagem de verdade, não um arquivo qualquer renomeado.
export function isImageData(data, type) {
  const head = (a, b) => data.subarray(a, b).toString('latin1');
  if (type === 'image/png') return head(0, 8) === '\x89PNG\r\n\x1a\n';
  if (type === 'image/jpeg') return data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (type === 'image/gif') return head(0, 4) === 'GIF8';
  return head(0, 4) === 'RIFF' && head(8, 12) === 'WEBP';
}

let fetchImpl = (...args) => fetch(...args);
export function setFetch(fn) { fetchImpl = fn; schemaCache = null; } // só para teste

const TIMEOUT_MS = 30_000;
const TENTATIVAS = 3;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Repetir só é seguro em leitura: uma escrita com 5xx ou timeout pode ter sido gravada (card duplicado).
// 429 é seguro em qualquer método: o Notion recusou sem processar.
const isRead = (method, path) => method === 'GET' || path.endsWith('/query');
function retryDelay(res, tentativa) {
  const h = res?.headers?.get?.('retry-after');
  const s = h == null ? NaN : Number(h);
  return Number.isFinite(s) && s >= 0 ? Math.min(s, 30) * 1000 : 1000 * 2 ** (tentativa - 1);
}

async function call(method, path, body) {
  const token = process.env.NOTION_TOKEN;
  if (!token) throw new Error('NOTION_TOKEN não definido. Configure o token do Notion na instalação do plugin (veja o README).');
  const multipart = body instanceof FormData; // upload de arquivo: o fetch monta o boundary
  let res;
  for (let tentativa = 1; ; tentativa++) {
    try {
      res = await fetchImpl(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Notion-Version': VERSION,
          ...(multipart ? {} : { 'Content-Type': 'application/json' }),
        },
        body: multipart ? body : body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      if (tentativa < TENTATIVAS && isRead(method, path)) { await wait(retryDelay(null, tentativa)); continue; }
      const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new Error(timeout ? `O Notion não respondeu em ${TIMEOUT_MS / 1000} s.` : `Falha de rede ao chamar o Notion: ${err?.message}`);
    }
    const retry = res.status === 429 || (res.status >= 500 && isRead(method, path));
    if (!retry || tentativa >= TENTATIVAS) break;
    await wait(retryDelay(res, tentativa));
  }
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { message: text.slice(0, 300) }; }
  if (!res.ok) {
    const hint = res.status === 404
      ? ' (a integração do Notion foi conectada à página que contém as bases?)'
      : '';
    throw new Error(`Notion ${res.status}: ${json.message || 'erro'}${hint}`);
  }
  return json;
}

let schemaCache = null;
export async function tasksSchema() {
  if (!schemaCache) schemaCache = (await call('GET', `/databases/${tasksDb()}`)).properties;
  return schemaCache;
}

const plain = (rich) => (rich || []).map((r) => r.plain_text ?? r.text?.content ?? '').join('');

export function readProp(prop) {
  if (!prop) return null;
  switch (prop.type) {
    case 'title': return plain(prop.title);
    case 'rich_text': return plain(prop.rich_text);
    case 'select': return prop.select?.name ?? null;
    case 'status': return prop.status?.name ?? null;
    case 'unique_id': return prop.unique_id?.number ?? null;
    case 'relation': return (prop.relation || []).map((r) => r.id);
    case 'people': return (prop.people || []).map((p) => p.id);
    default: return null;
  }
}

export function shapeTask(page) {
  const p = page.properties;
  const id = readProp(p.ID);
  return {
    tar: id == null ? null : `TAR-${id}`,
    numero: id,
    nome: readProp(p['Nome da tarefa']),
    status: readProp(p.Status),
    severidade: readProp(p.Severidade),
    area: readProp(p['Área']),
    especialista: readProp(p.Especialista),
    prompt_tipo: readProp(p.Prompt),
    ia_recomendada: readProp(p['IA recomendada']),
    onde: readProp(p.Onde),
    projeto_ids: readProp(p.Projeto) || [],
    page_id: page.id,
    url: page.url,
  };
}

export function parseTar(value) {
  const m = String(value ?? '').match(/(\d+)/);
  if (!m) throw new Error(`Informe a tarefa como TAR-N (recebido: "${value}")`);
  return Number(m[1]);
}

async function queryAll(db, body) {
  const out = [];
  let cursor;
  do {
    const r = await call('POST', `/databases/${db}/query`, { ...body, page_size: 100, start_cursor: cursor });
    out.push(...r.results);
    cursor = r.has_more ? r.next_cursor : undefined;
  } while (cursor);
  return out;
}

export async function findTask(tar) {
  const n = parseTar(tar);
  const r = await call('POST', `/databases/${tasksDb()}/query`, {
    filter: { property: 'ID', unique_id: { equals: n } }, page_size: 1,
  });
  if (!r.results.length) throw new Error(`TAR-${n} não encontrado`);
  return r.results[0];
}

export async function getPage(id) { return call('GET', `/pages/${id}`); }

// Envia uma captura local ao Notion e devolve o id para um bloco de imagem.
export async function uploadImage(file) {
  // Caminho de rede (\\host, //host, \\?\, \??\UNC) faria o Windows enviar a credencial NTLM ao abrir:
  // só aceita letra de unidade (Windows) ou /raiz (demais), recusando antes de tocar no disco.
  const local = process.platform === 'win32' ? /^[A-Za-z]:[\\/]/ : /^\/(?!\/)/;
  if (!local.test(file)) throw new Error(`Print "${file}" precisa ser um caminho absoluto local (sem caminho de rede).`);
  const type = IMAGE_TYPES[extname(file).toLowerCase()];
  if (!type) throw new Error(`Print "${file}" não é imagem (png, jpg, webp ou gif).`);
  const info = await lstat(file).catch(() => { throw new Error(`Print "${file}" não encontrado.`); });
  if (!info.isFile()) throw new Error(`Print "${file}" não é um arquivo comum (atalhos e pastas são recusados).`);
  if (info.size > MAX_UPLOAD) throw new Error(`Print "${file}" passa de 20 MB.`);
  const data = await readFile(file);
  if (!isImageData(data, type)) throw new Error(`Print "${file}" não é uma imagem válida.`);
  const up = await call('POST', '/file_uploads', {});
  const form = new FormData();
  form.append('file', new Blob([data], { type }), basename(file));
  await call('POST', `/file_uploads/${up.id}/send`, form);
  return { id: up.id, nome: basename(file) };
}

export async function listProjects() {
  if (!PROJECTS_DB) {
    // Sem a base de projetos configurada: descobre os projetos pelas relações dos cards
    const pages = await queryAll(tasksDb(), {});
    const ids = [...new Set(pages.flatMap((p) => readProp(p.properties.Projeto) || []))];
    const out = [];
    for (const id of ids) {
      const pg = await getPage(id);
      const title = Object.values(pg.properties).find((x) => x.type === 'title');
      out.push({ id, nome: readProp(title), url: pg.url });
    }
    return out;
  }
  const pages = await queryAll(PROJECTS_DB, {});
  return pages.map((pg) => {
    const title = Object.values(pg.properties).find((x) => x.type === 'title');
    return { id: pg.id, nome: readProp(title), status: readProp(pg.properties.Status), url: pg.url };
  });
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export async function resolveProject(nameOrId) {
  const raw = String(nameOrId || '').trim();
  if (/^[0-9a-f-]{32,36}$/i.test(raw)) return { id: raw, nome: raw };
  const all = await listProjects();
  const hits = all.filter((p) => norm(p.nome).includes(norm(raw)));
  if (hits.length === 1) return hits[0];
  const names = all.map((p) => p.nome).join('; ');
  throw new Error(hits.length ? `Mais de um projeto combina com "${raw}": ${hits.map((p) => p.nome).join('; ')}` : `Projeto "${raw}" não encontrado. Existentes: ${names}`);
}

export async function tasksOfProject(projectId) {
  const pages = await queryAll(tasksDb(), { filter: { property: 'Projeto', relation: { contains: projectId } } });
  return pages.map(shapeTask);
}

// ---------- corpo da página ----------
async function children(blockId) {
  const out = [];
  let cursor;
  do {
    const r = await call('GET', `/blocks/${blockId}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`);
    out.push(...r.results);
    cursor = r.has_more ? r.next_cursor : undefined;
  } while (cursor);
  return out;
}

export async function readBody(pageId) {
  const blocks = await children(pageId);
  const lines = [];
  let prompt = null;
  const criterios = [];
  for (const b of blocks) {
    const t = b.type;
    const text = plain(b[t]?.rich_text);
    if (t === 'code') { if (prompt == null) prompt = text; lines.push('```\n' + text + '\n```'); }
    else if (t === 'to_do') { criterios.push({ id: b.id, texto: text, feito: Boolean(b.to_do.checked) }); lines.push(`- [${b.to_do.checked ? 'x' : ' '}] ${text}`); }
    else if (t.startsWith('heading_')) lines.push(`## ${text}`);
    else if (t === 'bulleted_list_item') lines.push(`- ${text}`);
    else if (text) lines.push(text);
  }
  return { texto: lines.join('\n'), prompt, criterios };
}

// "Depende de: TAR-214 e TAR-215" → [214, 215]. Lê o cabeçalho do corpo e o do prompt.
export function parseDeps(text) {
  const deps = new Set();
  for (const m of String(text || '').matchAll(/Depende de:?\**:?\s*([^\n]*)/gi)) {
    for (const n of m[1].matchAll(/TAR-(\d+)/g)) deps.add(Number(n[1]));
  }
  return [...deps];
}

const chunk = (s, n = 1900) => {
  const out = [];
  for (let i = 0; i < s.length; i += n) out.push(s.slice(i, i + n));
  return out.length ? out : [''];
};
const rt = (s) => chunk(String(s)).map((c) => ({ type: 'text', text: { content: c } }));

export function buildBlocks({ problema, depende_de, prompt, criterios, validacao, revisao_codex, imagens = [] }) {
  const evidencia = imagens.length
    ? [{ type: 'heading_2', heading_2: { rich_text: rt('Evidência visual') } },
      ...imagens.map((im) => ({ type: 'image', image: { type: 'file_upload', file_upload: { id: im.id }, caption: rt(im.nome) } }))]
    : [];
  const review = revisao_codex?.trim()
    ? [{ type: 'heading_2', heading_2: { rich_text: rt('Revisão Codex') } },
      ...revisao_codex.split(/\n{2,}/).filter(Boolean).map((p) => ({ type: 'paragraph', paragraph: { rich_text: rt(p) } }))]
    : [];
  const blocks = [
    { type: 'heading_2', heading_2: { rich_text: rt('Problema e impacto') } },
    ...String(problema).split(/\n{2,}/).filter(Boolean).map((p) => ({ type: 'paragraph', paragraph: { rich_text: rt(p) } })),
    { type: 'paragraph', paragraph: { rich_text: rt(`Depende de: ${depende_de || 'nenhuma'}.`) } },
    ...evidencia,
    { type: 'heading_2', heading_2: { rich_text: rt('Prompt') } },
    { type: 'code', code: { language: 'markdown', rich_text: rt(prompt) } },
    { type: 'heading_2', heading_2: { rich_text: rt('Critérios de aceite') } },
    ...criterios.map((c) => ({ type: 'to_do', to_do: { rich_text: rt(c), checked: false } })),
    { type: 'heading_2', heading_2: { rich_text: rt('Validação') } },
    { type: 'paragraph', paragraph: { rich_text: rt(validacao) } },
    ...review,
  ];
  return blocks.map((b) => ({ object: 'block', ...b }));
}

function statusProp(schema, name) {
  const type = schema.Status?.type === 'status' ? 'status' : 'select';
  return { [type]: { name } };
}

export async function createTask({ projectId, nome, severidade, area, especialista, prompt_tipo, onde, ia_recomendada, corpo }) {
  const schema = await tasksSchema();
  const iaCol = schema['IA recomendada'];
  if (ia_recomendada && iaCol?.select) {
    const opcoes = (iaCol.select.options || []).map((o) => o.name);
    // o Notion criaria a opção nova sozinho; a base só aceita as que já existem
    if (!opcoes.includes(ia_recomendada)) throw new Error(`"${ia_recomendada}" não é opção de "IA recomendada". Use uma de: ${opcoes.join(' | ')}.`);
  }
  const props = {
    'Nome da tarefa': { title: rt(nome) },
    Projeto: { relation: [{ id: projectId }] },
    Status: statusProp(schema, 'A fazer'),
    Onde: { rich_text: rt(onde || '') },
  };
  const sel = { Severidade: severidade, 'Área': area, Especialista: especialista, Prompt: prompt_tipo, 'IA recomendada': ia_recomendada };
  for (const [k, v] of Object.entries(sel)) if (v && schema[k]) props[k] = { select: { name: v } };
  if (process.env.NOTION_RESPONSAVEL_ID && schema['Responsável']) {
    props['Responsável'] = { people: [{ id: process.env.NOTION_RESPONSAVEL_ID }] };
  }
  const imagens = [];
  for (const f of corpo.prints || []) imagens.push(await uploadImage(f)); // antes de criar: print inválido não deixa card pela metade
  const page = await call('POST', '/pages', { parent: { database_id: tasksDb() }, properties: props });
  try {
    // O TAR-N só existe depois de criar: lê e troca o marcador "TAR-N" no corpo
    const fresh = await getPage(page.id);
    const n = readProp(fresh.properties.ID);
    if (n == null) throw new Error('a base não tem a propriedade "ID" do tipo ID único (veja o README)');
    const tar = `TAR-${n}`;
    const fix = (s) => String(s).replace(/TAR-N\b/g, tar);
    const blocks = buildBlocks({
      problema: fix(corpo.problema), depende_de: corpo.depende_de, prompt: fix(corpo.prompt),
      criterios: corpo.criterios.map(fix), validacao: fix(corpo.validacao), revisao_codex: corpo.revisao_codex, imagens,
    });
    for (let i = 0; i < blocks.length; i += 90) {
      await call('PATCH', `/blocks/${page.id}/children`, { children: blocks.slice(i, i + 90) });
    }
    return { tar, url: fresh.url, page_id: page.id };
  } catch (err) {
    // Card sem corpo entraria na fila como tarefa vazia: vai para a lixeira do Notion (recuperável).
    const destino = await call('PATCH', `/pages/${page.id}`, { archived: true })
      .then(() => 'o card incompleto foi para a lixeira do Notion', () => `apague à mão o card incompleto: ${page.url || page.id}`);
    throw new Error(`Falha ao gravar o card (${err.message}); ${destino}. Crie de novo.`);
  }
}

export async function setStatus(pageId, name) {
  const schema = await tasksSchema();
  return call('PATCH', `/pages/${pageId}`, { properties: { Status: statusProp(schema, name) } });
}

export async function checkTodo(blockId, checked) {
  return call('PATCH', `/blocks/${blockId}`, { to_do: { checked } });
}

const VEREDITO_STATUS = { CONCLUIDA: 'Concluída', PARCIAL: 'Em andamento', NAO_CONCLUIDA: 'A fazer' };

// Valida tudo antes de gravar. Ordem: critérios e status (repetir é inofensivo) e por último a nota,
// a única gravação que duplica se a chamada for repetida depois de uma falha.
export async function closeTask(pageId, criterios, { veredito, atendidos = [], oQueFalta }) {
  const status = VEREDITO_STATUS[veredito];
  if (!status) throw new Error(`Veredito inválido: "${veredito}".`);
  if (veredito !== 'CONCLUIDA' && !oQueFalta?.trim()) throw new Error('Informe o_que_falta.');
  if (veredito === 'PARCIAL' && !atendidos.length) throw new Error('Em PARCIAL, informe criterios_atendidos (nenhum atendido é NAO_CONCLUIDA).');
  const fora = atendidos.filter((n) => n > criterios.length);
  if (fora.length) throw new Error(`Critério ${fora.join(', ')} não existe: o card tem ${criterios.length}.`);
  const done = veredito === 'CONCLUIDA' ? criterios.map((_, i) => i + 1) : atendidos;
  for (const [i, c] of criterios.entries()) {
    const want = done.includes(i + 1);
    if (c.feito !== want) await checkTodo(c.id, want);
  }
  await setStatus(pageId, status);
  if (oQueFalta?.trim()) await appendNote(pageId, `O que falta (${new Date().toISOString().slice(0, 10)})`, oQueFalta);
  return status;
}

export async function appendNote(pageId, title, text) {
  return call('PATCH', `/blocks/${pageId}/children`, {
    children: [
      { object: 'block', type: 'heading_2', heading_2: { rich_text: rt(title) } },
      ...String(text).split('\n').filter(Boolean).map((l) => ({ object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: rt(l.replace(/^[-•]\s*/, '')) } })),
    ],
  });
}
