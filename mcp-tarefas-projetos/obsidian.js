// Acesso ao cofre do Obsidian: arquivos .md, sem API nem rede. Precisa de OBSIDIAN_VAULT (a pasta do cofre).
// Um projeto por sistema = uma pasta com o nome dele, com `_projeto.md` (sigla, status, origem...) e um `SIGLA-N.md` por etapa.
import { randomUUID } from 'node:crypto';
import { link, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { setTimeout as espera } from 'node:timers/promises';

export const STATUSES = ['A fazer', 'Em andamento', 'Concluída', 'Arquivada'];

const ehPasta = async (d) => !!(await stat(d).catch(() => null))?.isDirectory();

// Cofre aberto no Obsidian: o app lista os cofres em obsidian.json (Windows %APPDATA%, macOS Library, Linux ~/.config).
// Preferência: o que bate com o nome informado, o marcado como aberto, o único, o mais recente.
// shortcut: lê o obsidian.json do app; se o Obsidian mudar esse arquivo, informe OBSIDIAN_VAULT.
async function cofreDoObsidian(nome) {
  const base = process.env.APPDATA || (process.platform === 'darwin' ? join(homedir(), 'Library/Application Support') : join(homedir(), '.config'));
  const cfg = JSON.parse((await lerSeExiste(join(base, 'obsidian', 'obsidian.json'))) || '{}');
  const lista = [];
  for (const v of Object.values(cfg.vaults || {})) if (v?.path && (await ehPasta(v.path))) lista.push(v);
  const n = norm(nome);
  const v = (n && lista.find((x) => norm(basename(x.path)) === n)) || lista.find((x) => x.open) || (lista.length === 1 && lista[0]) || lista.sort((a, b) => (b.ts || 0) - (a.ts || 0))[0];
  return v?.path ?? null;
}

export async function vault() {
  const raw = String(process.env.OBSIDIAN_VAULT ?? '').trim();
  if (raw && (await ehPasta(resolve(raw)))) return resolve(raw);
  const achado = await cofreDoObsidian(raw && basename(raw)).catch(() => null);
  if (achado) return achado;
  throw new Error(raw
    ? `OBSIDIAN_VAULT não é uma pasta que existe (${resolve(raw)}) e não achei cofre no Obsidian: informe o caminho completo na configuração do plugin.`
    : 'Não achei cofre do Obsidian: abra um cofre no Obsidian ou informe OBSIDIAN_VAULT (caminho completo) na configuração do plugin.');
}

const SIGLA_VALIDA = /^[A-Z][A-Z0-9]{1,11}$/;
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const lerSeExiste = (p) => readFile(p, 'utf8').catch((e) => { if (e.code !== 'ENOENT') throw e; return null; });
const uri = (p) => `obsidian://open?path=${encodeURIComponent(p)}`;

// ---------- gravação ----------

// No Windows, o Obsidian ou o antivírus podem segurar um arquivo por instantes: tenta de novo antes de desistir.
async function renomeia(de, para) {
  for (let i = 0; ; i++) {
    try { return await rename(de, para); }
    catch (e) { if (i >= 4 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; await espera(50 * 2 ** i); }
  }
}
// Temporário na mesma pasta, sem terminar em ".md" (não vira card nem aparece no Obsidian).
async function comTemporario(arq, conteudo, publica) {
  const tmp = `${arq}.${randomUUID().slice(0, 8)}.tmp`;
  try {
    await writeFile(tmp, conteudo, { flag: 'wx' });
    await publica(tmp);
  } finally {
    await rm(tmp, { force: true });
  }
}
// Substitui a nota inteira de uma vez: interrupção nunca a deixa pela metade.
const gravaNota = (arq, conteudo) => comTemporario(arq, conteudo, (tmp) => renomeia(tmp, arq));
// Nota nova, sem sobrescrever (EEXIST se já existe). Sem hard link no sistema de arquivos, cai na criação direta e apaga o que ficar pela metade.
const criaNota = (arq, conteudo) => comTemporario(arq, conteudo, (tmp) => link(tmp, arq).catch(async (e) => {
  if (e.code === 'EEXIST') throw e;
  try { await writeFile(arq, conteudo, { flag: 'wx' }); }
  catch (e2) { if (e2.code !== 'EEXIST') await rm(arq, { force: true }); throw e2; }
}));

// _projeto.md e SIGLA-00 são lidos e regravados inteiros: uma gravação por vez dentro deste processo, para uma não apagar a outra.
let fila = Promise.resolve();
const emFila = (fn) => (...args) => {
  const vez = fila.then(() => fn(...args));
  fila = vez.catch(() => {}); // o erro chega a quem chamou por "vez"; a fila segue
  return vez;
};

// ---------- frontmatter ----------
// Cada linha é `chave: valor` com o valor em JSON (aspas, número): é YAML válido e o Obsidian mostra como propriedade.
// Valor escrito à mão sem aspas (`status: A fazer`) também vale.

export function fmEscreve(obj) {
  const linhas = Object.entries(obj).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  return `---\n${linhas.join('\n')}\n---\n`;
}

const FM = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function fmLe(md) {
  const m = String(md ?? '').match(FM);
  const fm = {};
  if (!m) return { fm, corpo: String(md ?? '') };
  for (const l of m[1].split(/\r?\n/)) {
    const kv = l.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!kv) continue;
    try { fm[kv[1]] = JSON.parse(kv[2]); } catch { fm[kv[1]] = kv[2].trim(); }
  }
  return { fm, corpo: String(md).slice(m[0].length) };
}

// Troca só as linhas das chaves de `mudancas` (a que falta entra no fim); o resto da nota volta idêntico.
// Chave que não é uma linha `chave: valor` só dela (valor em várias linhas, repetida, entre aspas, com comentário): recusa, para não perder nem corromper nada.
function fmTroca(md, mudancas, arquivo) {
  const m = md.match(FM);
  if (!m) return `${fmEscreve(mudancas)}\n${md}`;
  const eol = md.startsWith('---\r\n') ? '\r\n' : '\n';
  const linhas = m[1].split(/\r?\n/);
  for (const [chave, valor] of Object.entries(mudancas)) {
    if (valor == null || valor === '') continue;
    const nova = `${chave}: ${JSON.stringify(valor)}`;
    const achadas = linhas.flatMap((l, i) => (new RegExp(`^(["']?)${chave}\\1\\s*:`).test(l) ? [i] : []));
    if (!achadas.length) { linhas.push(nova); continue; }
    const [i] = achadas;
    const atual = linhas[i].slice(chave.length + 1).trim();
    const seguinte = linhas.slice(i + 1).find((l) => !/^\s*(#|$)/.test(l));
    const continua = seguinte != null && !/^(?!\s|-\s).+?:(\s|$)/.test(seguinte); // a próxima linha não é outra chave
    const comentario = /\s#/.test(atual) && !/^(["']).*\1$/.test(atual);
    if (achadas.length > 1 || !linhas[i].startsWith(`${chave}:`) || continua || comentario) {
      throw new Error(`${basename(arquivo)}: a propriedade "${chave}" está num formato que não sei trocar com segurança (várias linhas, repetida, nome entre aspas ou comentário na linha). Não alterei a nota; deixe-a como \`${chave}: valor\` numa linha só e tente de novo.`);
    }
    linhas[i] = nova;
  }
  const ini = 3 + eol.length;
  return md.slice(0, ini) + linhas.join(eol) + md.slice(ini + m[1].length);
}

// ---------- projetos ----------

const descricaoDe = (fm) => [
  fm.status && `Status: ${fm.status}`, fm.origem && `Origem: ${fm.origem}`, fm.stack && `Stack: ${fm.stack}`,
  fm.ferramenta_destino && `Ferramenta de destino: ${fm.ferramenta_destino}`, fm.analisado_em && `Analisado em: ${fm.analisado_em}`,
].filter(Boolean).join('\n');

export async function listProjects() {
  const raiz = await vault();
  const out = [];
  for (const d of await readdir(raiz, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith('.')) continue;
    const arq = join(raiz, d.name, '_projeto.md');
    const md = await lerSeExiste(arq);
    if (md == null) continue;
    const { fm } = fmLe(md);
    // A sigla vira nome de arquivo (SIGLA-N.md): só a forma que criar_projeto aceita; o resto é ignorado (evita ../ num _projeto.md editado).
    if (!SIGLA_VALIDA.test(String(fm.sigla ?? '').toUpperCase())) continue;
    out.push({ id: d.name, nome: fm.nome ?? d.name, sigla: String(fm.sigla).toUpperCase(), status: fm.status ?? null, descricao: descricaoDe(fm), pasta: join(raiz, d.name), url: uri(arq) });
  }
  return out;
}

export async function resolveProject(nameOrId) {
  const raw = String(nameOrId || '').trim();
  if (!raw) throw new Error('Informe o projeto (nome ou sigla).');
  const all = await listProjects();
  const exato = all.find((p) => p.id === raw || norm(p.sigla) === norm(raw)) ?? all.find((p) => norm(p.nome) === norm(raw));
  if (exato) return exato;
  const hits = all.filter((p) => norm(p.nome).includes(norm(raw)));
  if (hits.length === 1) return hits[0];
  const names = all.map((p) => `${p.nome} (${p.sigla})`).join('; ');
  throw new Error(hits.length ? `Mais de um projeto combina com "${raw}": ${hits.map((p) => p.nome).join('; ')}` : `Projeto "${raw}" não encontrado. Existentes: ${names}`);
}

// Projeto de um repositório. Cada repositório abre card só no projeto dele, nunca em outro.
// Ordem: sigla marcada no CLAUDE.md/AGENTS.md/GEMINI.md ("Obsidian: APP"); linha "Origem:" do projeto com a pasta
// ou o remoto (owner/repo); nome ou sigla igual ao da pasta. Mais de um no mesmo passo é ambíguo: pergunta, não escolhe.
export function casarProjeto(projetos, { sigla, arquivoSigla = 'CLAUDE.md', pasta, remote }) {
  const lista = () => projetos.map((p) => `${p.nome} (${p.sigla})`).join('; ');
  const slug = String(remote || '').match(/[:/]([^/:]+\/[^/]+?)(?:\.git)?\/?$/)?.[1];
  const unico = (hits, como) => {
    if (hits.length > 1) throw new Error(`Mais de um projeto combina com este repositório (${como}): ${hits.map((p) => p.nome).join('; ')}. Marque "Obsidian: SIGLA" no CLAUDE.md, AGENTS.md ou GEMINI.md do repositório.`);
    return hits.length ? { projeto: hits[0], como } : null;
  };
  if (sigla) {
    const hit = unico(projetos.filter((p) => norm(p.sigla) === norm(sigla)), `"Obsidian: ${sigla}" no ${arquivoSigla}`);
    if (!hit) throw new Error(`O ${arquivoSigla} do repositório aponta para a sigla "${sigla}", que não existe no cofre. Existentes: ${lista()}`);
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
  if (!achado) throw Object.assign(new Error(`Nenhum projeto do cofre é deste repositório (pasta "${pasta}"). Não crie o card em outro projeto: escolha entre ${lista()}, ou crie o projeto deste sistema.`), { code: 'SEM_PROJETO' });
  return achado;
}

export async function projectById(id) {
  const p = (await listProjects()).find((x) => x.id === id);
  if (!p) throw new Error(`Projeto ${id} não encontrado no cofre.`);
  return p;
}

export async function siglasDoCofre() {
  return new Set((await listProjects()).map((p) => p.sigla.toUpperCase()));
}

// Pasta nova com o nome do projeto. Nome do sistema com caractere que o sistema de arquivos não aceita vira "-".
const RESERVADO_WIN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
// ponto no início escondia a pasta (.obsidian, .git); nome reservado do Windows (CON, NUL, COM1...) ganha sufixo, com ou sem extensão
export const nomeDePasta = (nome) => {
  const n = String(nome).replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().replace(/^[. ]+|[. ]+$/g, '');
  return RESERVADO_WIN.test(n.split('.')[0].trim()) ? `${n} (projeto)` : n;
};

export async function createProject({ nome, sigla, origem, stack, ferramenta_destino, hoje = new Date().toISOString().slice(0, 10) }) {
  const id = String(sigla || '').trim().toUpperCase();
  if (!SIGLA_VALIDA.test(id)) throw new Error(`Sigla inválida: "${sigla}". Use de 2 a 12 letras ou números maiúsculos, começando por letra.`);
  const name = String(nome || '').trim();
  const pastaNome = nomeDePasta(name);
  if (!pastaNome) throw new Error('Informe o nome do projeto.');
  const igual = (await listProjects()).find((p) => norm(p.sigla) === norm(id) || norm(p.nome) === norm(name) || norm(p.id) === norm(pastaNome));
  if (igual) throw new Error(`Já existe o projeto ${igual.nome} (${igual.sigla}): use-o em vez de criar outro.`);
  const pasta = join(await vault(), pastaNome);
  await mkdir(pasta, { recursive: true });
  const arq = join(pasta, '_projeto.md');
  await criaNota(arq, `${fmEscreve({ nome: name, sigla: id, status: 'Em análise', origem, stack, ferramenta_destino, analisado_em: hoje })}\n# ${name}\n`);
  await criaNota(arqDiagnostico({ pasta, sigla: id }), `# Diagnóstico — ${name}\n`);
  for (const d of Object.values(PASTA_DO_STATUS)) await mkdir(join(pasta, d), { recursive: true });
  return { projeto: name, sigla: id, id: pastaNome, url: uri(arq) };
}

export const STATUS_PROJETO = ['Em análise', 'Prompts entregues', 'Em correção', 'Concluído'];

// Status do sistema no frontmatter do _projeto.md (o resto do arquivo fica como está).
export const setProjectStatus = emFila(async (projectId, status) => {
  if (!STATUS_PROJETO.includes(status)) throw new Error(`Status de projeto inválido: "${status}". Use um de: ${STATUS_PROJETO.join(' | ')}.`);
  const p = await projectById(projectId);
  const arq = join(p.pasta, '_projeto.md');
  await gravaNota(arq, fmTroca(await readFile(arq, 'utf8'), { status }, arq));
  return { projeto: p.nome, sigla: p.sigla, status };
});

// Nota Diagnostico.md do projeto: resumo, cobertura e tabela. Reanálise acrescenta uma seção datada; nunca apaga o que já está.
export const writeDiagnostico = emFila(async (projectId, texto, hoje = new Date().toISOString().slice(0, 10)) => {
  const conteudo = String(texto ?? '').trim();
  if (!conteudo) throw new Error('Informe o texto do diagnóstico.');
  const p = await projectById(projectId);
  const arq = arqDiagnostico(p);
  const atual = await lerSeExiste(arq);
  const secao = `## ${hoje}\n\n${conteudo}\n`;
  await gravaNota(arq, atual == null ? `# Diagnóstico — ${p.nome}\n\n${secao}` : `${atual.replace(/\s+$/, '')}\n\n${secao}`);
  return { projeto: p.nome, sigla: p.sigla, arquivo: `${p.id}/${basename(arq)}`, url: uri(arq), secao: hoje, nova: atual == null };
});

// ---------- opções de card ----------

export const OPCOES_PADRAO = {
  area: ['Código', 'Visual'],
  especialista: ['Arquitetura', 'Front-end', 'Back-end', 'Banco de dados', 'Segurança', 'Performance', 'UI/UX', 'Acessibilidade', 'QA', 'DevOps'],
  prompt_tipo: ['Prompt 1 - Críticas', 'Prompt 2 - Código', 'Prompt 3 - Visual', 'Prompt 4 - Ajustes'],
};

// O padrão mais os valores que os cards do projeto já usam. Valor novo é aceito: o frontmatter é texto livre.
export async function opcoesDoProjeto(projectId) {
  const tasks = await tasksOfProject(projectId);
  const out = {};
  for (const campo of Object.keys(OPCOES_PADRAO)) {
    const usados = [...new Set(tasks.map((t) => t[campo]).filter(Boolean))];
    const extras = usados.filter((v) => !OPCOES_PADRAO[campo].some((p) => norm(p) === norm(v)));
    out[campo] = { valores: [...OPCOES_PADRAO[campo], ...extras], do_projeto: extras };
  }
  return out;
}

// ---------- markdown do card ----------

const CERCA = /^\s*(`{3,}|~{3,})/;

// Títulos "## ..." fora de blocos de código (o prompt é um bloco e traz "#" por dentro).
function titulos(linhas) {
  const out = [];
  let cerca = null;
  linhas.forEach((l, i) => {
    const c = l.match(CERCA)?.[1];
    if (cerca) { if (c && c[0] === cerca[0] && c.length >= cerca.length && l.trim() === c) cerca = null; return; }
    if (c) { cerca = c; return; }
    const h = l.match(/^##\s+(.+?)\s*$/);
    if (h) out.push({ i, texto: h[1] });
  });
  return out;
}

function secao(linhas, titulo) {
  const hs = titulos(linhas);
  const k = hs.findIndex((h) => norm(h.texto) === norm(titulo));
  return k < 0 ? null : { ini: hs[k].i, fim: hs[k + 1]?.i ?? linhas.length };
}

// Texto de uma seção "## Título" do corpo, sem o título.
export function textoDaSecao(corpo, titulo) {
  const linhas = String(corpo || '').split(/\r?\n/);
  const s = secao(linhas, titulo);
  return s ? linhas.slice(s.ini + 1, s.fim).join("\n").trim() : "";
}

// Ondas e partes para o Orca, guardadas no card como um bloco JSON (é daqui que o envio ao Plane lê).
const SECAO_ORCA = "Partes para o Orca";
function lerOrca(corpo) {
  const json = textoDaSecao(corpo, SECAO_ORCA).match(/^(`{3,})json\n([\s\S]*?)\n\1$/m)?.[2];
  try { return json ? JSON.parse(json) : null; } catch { throw new Error(`A seção "${SECAO_ORCA}" do card não é um JSON válido: corrija a nota.`); }
}

const cercaPara = (texto) => '`'.repeat(Math.max(3, ...[...String(texto).matchAll(/`+/g)].map((m) => m[0].length + 1)));

export function lePrompt(corpo) {
  const linhas = String(corpo || '').split(/\r?\n/);
  const s = secao(linhas, 'Prompt');
  if (!s) return null;
  const abre = linhas.findIndex((l, i) => i > s.ini && i < s.fim && CERCA.test(l));
  if (abre < 0) return null;
  const marca = linhas[abre].match(CERCA)[1];
  const fecha = linhas.findIndex((l, i) => i > abre && l.trim() === marca);
  return linhas.slice(abre + 1, fecha < 0 ? undefined : fecha).join('\n');
}

const ITEM = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/;

export function parseCriterios(corpo) {
  const linhas = String(corpo || '').split(/\r?\n/);
  const s = secao(linhas, 'Critérios de aceite');
  if (!s) return [];
  return linhas.slice(s.ini + 1, s.fim).map((l) => l.match(ITEM)).filter(Boolean).map((m) => ({ texto: m[2].trim(), feito: m[1] !== ' ' }));
}

export const criteriosMd = (criterios) => criterios.map(({ texto, feito }) => `- [${feito ? 'x' : ' '}] ${texto}`).join('\n');

// Troca a lista de critérios dentro do corpo já gravado, sem mexer no resto.
export function trocaCriterios(corpo, criterios) {
  const linhas = String(corpo || '').split(/\r?\n/);
  const s = secao(linhas, 'Critérios de aceite');
  if (!s) return String(corpo || '');
  // Troca só as linhas de critério, na ordem; observações e sub-itens da seção ficam como estão.
  let k = 0;
  const meio = linhas.slice(s.ini + 1, s.fim).map((l) => (ITEM.test(l) && k < criterios.length ? criteriosMd([criterios[k++]]) : l));
  return [...linhas.slice(0, s.ini + 1), ...meio, ...linhas.slice(s.fim)].join('\n');
}

export function appendNote(corpo, titulo, texto) {
  const itens = String(texto).split('\n').map((l) => l.trim().replace(/^[-•]\s*/, '')).filter(Boolean);
  return `${String(corpo || '').replace(/\s+$/, '')}\n\n## ${titulo}\n\n${itens.map((l) => `- ${l}`).join('\n')}\n`;
}

export function buildBody({ nome, problema, depende_de, prompt, criterios, validacao, orca }) {
  const p = String(prompt).replace(/\r\n/g, '\n').replace(/\s+$/, '');
  const c = cercaPara(p);
  return [
    `# ${nome}`, '',
    '## Problema e impacto', '', String(problema).trim(), '',
    `Depende de: ${depende_de || 'nenhuma'}.`, '',
    '## Prompt', '', c, p, c, '',
    '## Critérios de aceite', '', criteriosMd(criterios.map((texto) => ({ texto, feito: false }))), '',
    '## Validação', '', String(validacao).trim(), '',
    ...(orca ? (() => { const json = JSON.stringify(orca, null, 2); const cerca = cercaPara(json); return [`## ${SECAO_ORCA}`, '', `${cerca}json`, json, cerca, '']; })() : []),
  ].join('\n');
}

// ---------- cards ----------

// "APP-12" → { sigla: 'APP', numero: 12 }
export function parseTar(value) {
  const m = String(value ?? '').trim().match(/^([A-Za-z][A-Za-z0-9]*?)[-\s]?(\d+)$/); // não guloso: "A12" é A-12; "A1-2" segue sendo A1-2
  if (!m) throw new Error(`Informe a etapa como SIGLA-N, ex.: "APP-12" (recebido: "${value}")`);
  return { sigla: m[1].toUpperCase(), numero: Number(m[2]) };
}

// Arquivo do card: "TR-01 - Título.md" (ou só "TR-1.md", escrito à mão). O 00 é o diagnóstico do projeto, não um card.
const ARQ_CARD = /^([A-Za-z][A-Za-z0-9]*)-(\d+)(?: - .*)?\.md$/;
export const idDe = (sigla, numero) => `${String(sigla).toUpperCase()}-${String(numero).padStart(2, '0')}`;
const titulo = (nome) => nomeDePasta(nome).slice(0, 80).trim() || 'sem título';
const arqCard = (pasta, sigla, numero, nome) => join(pasta, `${idDe(sigla, numero)} - ${titulo(nome)}.md`);
// Cada status tem a sua subpasta (A fazer, Em andamento, Concluída, Arquivada), criada com o projeto; a raiz fica só com _projeto.md e o SIGLA-00.
// O status do frontmatter é a fonte da verdade: card movido à mão para outra pasta continua com o status que está no arquivo.
// Só a transição de status (reescreve) move a nota; consultar não move nem cria nada.
export const PASTA_DO_STATUS = { 'A fazer': 'A fazer', 'Em andamento': 'Em andamento', 'Concluída': 'Concluída', Arquivada: 'Arquivada' };
const pastaDoCard = (projeto, status) => join(projeto.pasta, PASTA_DO_STATUS[status] ?? PASTA_DO_STATUS['A fazer']);
// Todos os arquivos de card do projeto (raiz + subpastas de status), com o caminho completo.
async function arquivosDeCards(projeto) {
  const dirs = [projeto.pasta, ...Object.values(PASTA_DO_STATUS).map((d) => join(projeto.pasta, d))];
  const achados = [];
  for (const dir of dirs) for (const f of await readdir(dir).catch((e) => { if (e.code !== 'ENOENT') throw e; return []; })) if (ARQ_CARD.test(f)) achados.push({ f, caminho: join(dir, f) });
  return achados;
}
// Arquivo do card pelo ID. Dois arquivos com o mesmo número: recusa, em vez de escolher um.
async function arquivoDoCard(projeto, tar) {
  const { sigla, numero } = parseTar(tar);
  const doId = async () => (await arquivosDeCards(projeto)).filter(({ f }) => { const m = f.match(ARQ_CARD); return m[1].toUpperCase() === sigla && Number(m[2]) === numero; });
  let achados = await doId();
  if (achados.length > 1) achados = await doId(); // relê: card que outra sessão está movendo pode aparecer nas duas pastas
  if (achados.length > 1) throw new Error(`${idDe(sigla, numero)} está duplicado: ${achados.map(({ caminho }) => `"${relative(projeto.pasta, caminho).split('\\').join('/')}"`).join(' e ')}. Não alterei nada; deixe só um arquivo com esse número e tente de novo.`);
  return achados[0]?.caminho;
}

// Reserva um número de card só para quem chamou, entre processos: cria "<projeto>/.reservas/<número>" com 'wx', que só um consegue.
// A reserva nunca é apagada: quem morre no meio só deixa um número pulado, então não há trava órfã para recuperar.
export async function reservaNumero(projeto) {
  const dir = join(projeto.pasta, '.reservas');
  await mkdir(dir, { recursive: true });
  const numeros = async () => (await arquivosDeCards(projeto)).map(({ f }) => Number(f.match(ARQ_CARD)[2]));
  for (let numero = 0; ;) {
    const reservados = (await readdir(dir)).map(Number).filter(Number.isInteger);
    numero = Math.max(numero, ...reservados, ...(await numeros())) + 1;
    try { await writeFile(join(dir, String(numero)), '', { flag: 'wx' }); } catch (e) { if (e.code === 'EEXIST') continue; throw e; }
    // Card sem reserva (versão antiga, criado à mão) pode ter surgido depois da leitura acima.
    if (!(await numeros()).includes(numero)) return numero;
  }
}

const arqDiagnostico = (p) => join(p.pasta, `${idDe(p.sigla, 0)} - Diagnóstico.md`);

export function shapeTask(md, arquivo, projeto) {
  const { fm } = fmLe(md);
  const [, sigla, num] = basename(arquivo).match(ARQ_CARD);
  const t = {
    tar: idDe(sigla, Number(num)),
    numero: Number(num),
    nome: fm.nome ?? null,
    status: STATUSES.includes(fm.status) ? fm.status : null,
    severidade: fm.severidade ?? null,
    area: fm.area ?? null,
    especialista: fm.especialista ?? null,
    prompt_tipo: fm.prompt_tipo ?? null,
    ia_recomendada: fm.ia_recomendada ?? null,
    onde: fm.onde ?? null,
    projeto: projeto.nome,
    arquivo: `${projeto.id}/${relative(projeto.pasta, arquivo).split('\\').join('/')}`,
    url: uri(arquivo),
  };
  // O texto cru e o projeto viajam junto com o card, sem aparecer na resposta das ferramentas.
  Object.defineProperty(t, 'item', { value: { arquivo, md, projeto }, enumerable: false, writable: true });
  Object.defineProperty(t, 'projetoCompleto', { value: projeto, enumerable: false });
  return t;
}

export async function tasksOfProject(projectId) {
  const projeto = await projectById(projectId);
  const cards = (await arquivosDeCards(projeto)).filter(({ f }) => Number(f.match(ARQ_CARD)[2]) > 0);
  return Promise.all(cards.map(async ({ caminho }) => shapeTask(await readFile(caminho, 'utf8'), caminho, projeto)));
}

export async function findTask(tar) {
  const { sigla, numero } = parseTar(tar);
  const projeto = (await listProjects()).find((p) => norm(p.sigla) === norm(sigla));
  if (!projeto) throw new Error(`Nenhum projeto com a sigla "${sigla}" no cofre.`);
  const arq = numero > 0 && (await arquivoDoCard(projeto, tar));
  if (!arq) throw new Error(`${idDe(sigla, numero)} não encontrado no projeto "${projeto.nome}".`);
  return shapeTask(await readFile(arq, 'utf8'), arq, projeto);
}

// Seções que o esqueleto do prompt exige; criar_tarefa recusa o que não tiver, e ler_tarefa desconfia do que voltar sem elas.
export const SECOES_PROMPT = ['# PAPEL', '# CONTEXTO', '# OBJETIVO', '# TAREFAS', '# ESCOPO E PARADA', '# CRITÉRIOS DE ACEITE', '# VALIDAÇÃO', '# COMMITS', '# AVISO NO CHAT'];

export const orcaDoCard = (task) => lerOrca(fmLe(task.item.md).corpo);

export function readBody(task) {
  const { corpo } = fmLe(task.item.md);
  const prompt = lePrompt(corpo);
  // As partes do Orca ficam fora do texto: não contam como "Depende de:" nem vazam o conteúdo de card ainda não aprovado.
  const linhas = corpo.split(/\r?\n/);
  const s = secao(linhas, SECAO_ORCA);
  const texto = s ? [...linhas.slice(0, s.ini), ...linhas.slice(s.fim)].join('\n') : corpo;
  return { texto, prompt, promptCompleto: prompt != null && SECOES_PROMPT.every((s) => prompt.includes(s)), criterios: parseCriterios(corpo) };
}

// "Depende de: APP-1 e APP-2" → ['APP-1', 'APP-2']. Lê o cabeçalho do corpo e o do prompt.
// `siglas` (Set em maiúsculas, de siglasDoCofre) descarta o que parece ID mas não é de projeto nosso, como "UTF-8" ou "SHA-256".
export function parseDeps(text, siglas) {
  const deps = new Set();
  for (const m of String(text || '').matchAll(/Depende de:?\**:?\s*([^\n]*)/gi)) {
    for (const n of m[1].matchAll(/\b([A-Z][A-Z0-9]*)-(\d+)\b/g)) if (!siglas || siglas.has(n[1])) deps.add(siglas ? idDe(n[1], Number(n[2])) : n[0]);
  }
  return [...deps];
}

async function reescreve(task, status, corpo, extra = {}) {
  let md = fmTroca(task.item.md, { ...extra, status }, task.item.arquivo);
  if (corpo != null) md = md.slice(0, md.length - fmLe(md).corpo.length) + (md.startsWith('---\r\n') ? corpo.replace(/\r?\n/g, '\r\n') : corpo);
  const destino = join(pastaDoCard(task.item.projeto, status), basename(task.item.arquivo));
  // Nada é gravado com o ID duplicado. Cobre também o arquivo de mesmo nome no destino, que o rename sobrescreveria.
  await arquivoDoCard(task.item.projeto, task.tar);
  // Move antes de gravar: se um dos passos falhar, a nota fica íntegra com o status anterior, e repetir a operação funciona.
  const origem = task.item.arquivo;
  if (destino !== origem) {
    await mkdir(pastaDoCard(task.item.projeto, status), { recursive: true });
    await renomeia(origem, destino);
  }
  try {
    await gravaNota(destino, md);
  } catch (e) {
    if (destino !== origem) await renomeia(destino, origem).catch((volta) => { e.message += ` (a nota ficou em "${destino}" com o status anterior: ${volta.message})`; });
    throw e;
  }
  if (destino !== origem) {
    task.item.arquivo = destino;
    task.arquivo = `${task.item.projeto.id}/${relative(task.item.projeto.pasta, destino).split('\\').join('/')}`;
    task.url = uri(destino);
  }
  task.item.md = md;
  task.status = status;
}

export async function setStatus(task, status, extra = {}) {
  if (!STATUSES.includes(status)) throw new Error(`Status inválido: "${status}". Use um de: ${STATUSES.join(' | ')}.`);
  await reescreve(task, status, undefined, extra);
  Object.assign(task, extra);
  return status;
}

// Grava só propriedades do frontmatter, sem mover a nota; não regrava o que já está igual.
export async function gravaCampos(task, campos) {
  // Relê agora: quem chama pode ter esperado a rede, e a nota pode ter sido editada nesse meio.
  const atual = await readFile(task.item.arquivo, 'utf8');
  const { fm } = fmLe(atual);
  if (Object.entries(campos).every(([k, v]) => v == null || fm[k] === v)) return;
  const md = fmTroca(atual, campos, task.item.arquivo);
  await gravaNota(task.item.arquivo, md);
  task.item.md = md;
}

// Status mudado no Plane: vale no cofre sem o "fecha SIGLA-N", e fica registrado no card de onde veio.
export async function aplicaStatusDoPlane(task, status, hoje = new Date().toISOString().slice(0, 10)) {
  const corpo = appendNote(fmLe(task.item.md).corpo, `Status vindo do Plane (${hoje})`, `${task.status} → ${status}`);
  await reescreve(task, status, corpo);
}

export async function createTask({ projectId, nome, severidade, area, especialista, prompt_tipo, onde, ia_recomendada, corpo }) {
  const projeto = await projectById(projectId);
  // Card Arquivada não conta: o nome pode ser reaproveitado.
  const repetido = (await tasksOfProject(projectId)).find((t) => t.status !== 'Arquivada' && norm(t.nome) === norm(nome));
  if (repetido) throw new Error(`Já existe o card ${repetido.tar} (${repetido.status}) com este nome ("${repetido.nome}") no projeto ${projeto.nome}: use-o em vez de criar outro.`);
  const numero = await reservaNumero(projeto);
  const tar = idDe(projeto.sigla, numero);
  // O SIGLA-N só existe depois de reservado o número: troca o marcador "TAR-N" do prompt pelo ID real.
  const fix = (s) => String(s).replace(/\bTAR-N\b/g, tar);
  const md = `${fmEscreve({ nome, status: 'A fazer', severidade, area, especialista, prompt_tipo, ia_recomendada, onde })}\n${buildBody({
    nome, problema: fix(corpo.problema), depende_de: corpo.depende_de, prompt: fix(corpo.prompt), criterios: corpo.criterios.map(fix), validacao: fix(corpo.validacao), orca: corpo.orca && JSON.parse(fix(JSON.stringify(corpo.orca))),
  })}`;
  await mkdir(pastaDoCard(projeto, 'A fazer'), { recursive: true });
  const arq = arqCard(pastaDoCard(projeto, 'A fazer'), projeto.sigla, numero, nome);
  await criaNota(arq, md);
  return { tar, url: uri(arq), arquivo: `${projeto.id}/${basename(arq)}` };
}

const VEREDITO_STATUS = { CONCLUIDA: 'Concluída', PARCIAL: 'Em andamento', NAO_CONCLUIDA: 'A fazer' };

// Valida tudo antes de gravar. Uma só escrita: critérios, nota e status vão juntos, então repetir depois de uma falha não duplica nada.
export async function closeTask(task, criterios, { veredito, atendidos = [], oQueFalta }) {
  const status = VEREDITO_STATUS[veredito];
  if (!status) throw new Error(`Veredito inválido: "${veredito}".`);
  if (veredito !== 'CONCLUIDA' && !oQueFalta?.trim()) throw new Error('Informe o_que_falta.');
  if (veredito === 'PARCIAL' && !atendidos.length) throw new Error('Em PARCIAL, informe criterios_atendidos (nenhum atendido é NAO_CONCLUIDA).');
  if (veredito === 'CONCLUIDA' && !criterios.length) throw new Error('O card não tem critérios legíveis, então não dá para conferir nem fechar como CONCLUIDA: no arquivo do card, refaça os critérios como lista "- [ ]" na seção "Critérios de aceite" e tente de novo.');
  const fora = atendidos.filter((n) => n > criterios.length);
  if (fora.length) throw new Error(`Critério ${fora.join(', ')} não existe: o card tem ${criterios.length}.`);
  const done = veredito === 'CONCLUIDA' ? criterios.map((_, i) => i + 1) : atendidos;
  let corpo = trocaCriterios(fmLe(task.item.md).corpo, criterios.map((c, i) => ({ texto: c.texto, feito: done.includes(i + 1) })));
  if (oQueFalta?.trim()) corpo = appendNote(corpo, `O que falta (${new Date().toISOString().slice(0, 10)})`, oQueFalta);
  await reescreve(task, status, corpo);
  return status;
}

const MARCA_INI = '<!-- andamento:inicio -->';
const MARCA_FIM = '<!-- andamento:fim -->';

// Placar do projeto: Concluída e Arquivada contam como feitas.
export async function progressoDoProjeto(projectId) {
  const tasks = (await tasksOfProject(projectId)).sort((a, b) => a.numero - b.numero);
  const feitos = tasks.filter((t) => t.status === 'Concluída' || t.status === 'Arquivada').length;
  return { feitos, total: tasks.length, texto: `${feitos} de ${tasks.length}`, tasks };
}

// Status que o sistema deve ter pelos cards. "Concluído" não sobrevive a card pendente.
function statusPelosCards(tasks, atual) {
  if (tasks.length && tasks.every((t) => t.status === 'Concluída' || t.status === 'Arquivada')) return 'Concluído';
  if (atual === 'Concluído' || tasks.some((t) => t.status === 'Em andamento' || t.status === 'Concluída')) return 'Em correção';
  return atual;
}
export async function statusDoProjeto(projectId) {
  const p = await projectById(projectId);
  return statusPelosCards(await tasksOfProject(projectId), fmLe(await readFile(join(p.pasta, '_projeto.md'), 'utf8')).fm.status);
}

// Depois de criar ou fechar um card: acerta status, progresso e data no _projeto.md e reescreve o bloco "Andamento" do SIGLA-00 (o resto da nota fica
// como está). Recompõe tudo a partir dos cards, então repetir não duplica nada. statusFixo mantém o status que o usuário acabou de escolher.
export const atualizaProjeto = emFila(async (projectId, statusFixo, hoje = new Date().toISOString().slice(0, 10)) => {
  const p = await projectById(projectId);
  const { feitos, total, texto, tasks } = await progressoDoProjeto(projectId);
  const arq = join(p.pasta, '_projeto.md');
  const md = await readFile(arq, 'utf8');
  const status = statusFixo ?? statusPelosCards(tasks, fmLe(md).fm.status);
  if (!total) return { status, progresso: texto }; // sem card não há andamento a mostrar
  await gravaNota(arq, fmTroca(md, { status, progresso: texto, atualizado_em: hoje }, arq));
  const linhas = tasks.map((t) => `| ${t.tar} | ${String(t.nome ?? '').replace(/\|/g, '\\|')} | ${t.status} |`);
  const bloco = `${MARCA_INI}\n## Andamento\n\n${texto} etapas feitas · atualizado em ${hoje}\n\n| ID | Etapa | Status |\n| --- | --- | --- |\n${linhas.join('\n')}\n${MARCA_FIM}`;
  const diag = arqDiagnostico(p);
  const atual = (await lerSeExiste(diag)) ?? `# Diagnóstico — ${p.nome}\n`;
  const i = atual.indexOf(MARCA_INI), f = atual.indexOf(MARCA_FIM);
  await gravaNota(diag, i >= 0 && f > i ? `${atual.slice(0, i)}${bloco}${atual.slice(f + MARCA_FIM.length)}` : `${atual.replace(/\s+$/, '')}\n\n${bloco}\n`);
  return { status, progresso: texto };
});

// Sigla sugerida: iniciais das palavras do nome (2+ palavras) ou 3 primeiras letras; sufixo numérico se já existe.
export function siglaSugerida(nome, usadas = new Set()) {
  const pal = norm(nome).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  let base = (pal.length > 1 ? pal.map((p) => p[0]).join('') : (pal[0] || '')).toUpperCase().slice(0, 5);
  if (base.length < 2) base = (pal.join('').toUpperCase() + 'XX').slice(0, 3);
  if (!/^[A-Z]/.test(base)) base = `P${base}`.slice(0, 5);
  let s = base;
  for (let i = 2; usadas.has(s); i++) s = `${base.slice(0, 4)}${i}`;
  return s;
}
