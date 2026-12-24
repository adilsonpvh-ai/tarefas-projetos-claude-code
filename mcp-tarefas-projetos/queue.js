// Escolhe a próxima tarefa liberada. Função pura, testável sem o cofre.
const DONE = new Set(['Concluída', 'Arquivada']);

const byName = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { numeric: true }) || a.numero - b.numero;

// Primeiro ciclo alcançável pelas dependências ainda abertas, ex.: ['APP-1', 'APP-2', 'APP-1'].
function acharCiclo(t, byTar, depsOf, caminho = [t.tar], vistos = new Set()) {
  for (const id of depsOf(t)) {
    const dep = byTar.get(id);
    if (!dep || DONE.has(dep.status)) continue;
    const i = caminho.indexOf(id);
    if (i >= 0) return [...caminho.slice(i), id];
    if (vistos.has(id)) continue;
    vistos.add(id);
    const ciclo = acharCiclo(dep, byTar, depsOf, [...caminho, id], vistos);
    if (ciclo) return ciclo;
  }
  return null;
}

// Prontidão de um card, a mesma na fila e no início pelo ID: null se pode começar, senão o que o segura.
// Dependência de outro projeto não está em byTar: conta como pendente, não some da conta.
export function bloqueios(t, byTar, depsOf) {
  const espera = depsOf(t).filter((id) => !DONE.has(byTar.get(id)?.status));
  if (!espera.length) return null;
  const sigla = (tar) => tar.slice(0, tar.lastIndexOf('-'));
  const inexistentes = espera.filter((id) => !byTar.has(id) && sigla(id) === sigla(t.tar));
  const ciclo = acharCiclo(t, byTar, depsOf);
  return { espera, ...(inexistentes.length && { inexistentes }), ...(ciclo && { ciclo }) };
}

// Card "Em andamento" (interrompido ou PARCIAL) vem antes de abrir um novo: senão nunca volta à fila.
export function pickNext(tasks, depsOf) {
  // Chaveado pelo ID (SIGLA-N): o número é por projeto, só o ID completo é único.
  const byTar = new Map(tasks.map((t) => [t.tar, t]));
  const doing = tasks.filter((t) => t.status === 'Em andamento').sort(byName);
  const todo = tasks.filter((t) => t.status === 'A fazer').sort(byName);
  const blocked = [];
  let next = null;
  for (const t of todo) {
    const preso = bloqueios(t, byTar, depsOf);
    if (preso) blocked.push({ tar: t.tar, nome: t.nome, ...preso });
    else if (!next) next = t;
  }
  return { next: doing[0] ?? next, retomada: doing.length > 0, blocked };
}

// Valida a recomendação gravada no card (um cliente ou vários separados por "|", ";" ou ",")
// e devolve a entrada do cliente atual (com equivalência automática para cards antigos de 1 cliente).
const MODELOS = ['haiku', 'sonnet', 'opus', 'fable'];
export const NIVEIS = ['low', 'medium', 'high', 'xhigh', 'max'];
const FAIXA_MODELO = {
  rapido: { claude: 'Haiku 5.5', codex: 'GPT-6.2 Mini', antigravity: 'Gemini 4 Hydrogen' },
  padrao: { claude: 'Sonnet 5.5', codex: 'GPT-6.2 Sol', antigravity: 'Gemini 4 Carbon' },
  forte: { claude: 'Opus 5.6', codex: 'GPT-6.2 Sol', antigravity: 'Gemini 4 Neon' },
};

function normalizaCliente(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/antigravity|gemini|cortex|cascade/.test(s)) return 'antigravity';
  if (/claude/.test(s)) return 'claude';
  if (/codex|openai/.test(s)) return 'codex';
  return null;
}

// Identifica o cliente conectado ao MCP (env explícita > clientInfo do handshake > env do host).
export function detectarCliente({ clientInfo, env = process.env } = {}) {
  const explicito = normalizaCliente(env?.TAREFAS_CLIENTE);
  if (explicito) return explicito;
  const doHandshake = normalizaCliente(typeof clientInfo === 'string' ? clientInfo : clientInfo?.name);
  if (doHandshake) return doHandshake;
  if (env?.ANTIGRAVITY_CLI || env?.ANTIGRAVITY_AGENT || env?.GEMINI_CLI) return 'antigravity';
  if (env?.CODEX_THREAD_ID || env?.CODEX_SANDBOX || env?.CODEX_CI) return 'codex';
  if (env?.CLAUDECODE) return 'claude';
  return null;
}

function comandosPara(cliente, modelo, nivel) {
  const m = modelo.split(/\s+/)[0].toLowerCase();
  const n = nivel.toLowerCase();
  return cliente === 'claude' ? [`/model ${m}`, `/effort ${n}`] : ['/model'];
}

function parseUmaIA(entrada) {
  const [modelo = '', nivel = ''] = String(entrada ?? '').split('·').map((s) => s.trim());
  const m = modelo.split(/\s+/)[0].toLowerCase();
  const n = nivel.toLowerCase();
  const claude = MODELOS.includes(m);
  const codex = /^gpt-\d+(?:\.\d+)*(?:-[a-z0-9]+)*$/.test(m);
  const antigravity = /^(?:gemini(?:\s+\d+(?:\.\d+)*)?(?:\s+[a-z0-9-]+)+|orchestrator(?:\s*\((?:neon|carbon)\)|\s+(?:neon|carbon)))$/i.test(modelo);
  const ok = (claude || codex || antigravity) && NIVEIS.includes(n);
  const cliente = !ok ? null : claude ? 'claude' : codex ? 'codex' : 'antigravity';
  return { ok, cliente, modelo, nivel, texto: ok ? `${modelo} · ${nivel}` : '', comandos: ok ? comandosPara(cliente, modelo, nivel) : [] };
}

function faixaDe(modelo, nivel) {
  const low = String(modelo ?? '').toLowerCase();
  if (/\b(haiku|hydrogen|flash|lite|mini|nano)\b/.test(low)) return 'rapido';
  if (/\b(opus|fable|neon|pro|ultra)\b/.test(low)) return 'forte';
  if (/^gpt-/.test(low) && /^(xhigh|max)$/i.test(nivel)) return 'forte';
  return 'padrao';
}

function equivalentePara(base, cliente) {
  const modelo = FAIXA_MODELO[faixaDe(base.modelo, base.nivel)][cliente];
  return { ok: true, cliente, modelo, nivel: base.nivel, texto: `${modelo} · ${base.nivel}`, comandos: comandosPara(cliente, modelo, base.nivel), convertida: true };
}

export function parseIAs(ia) {
  const partes = String(ia ?? '').split(/\s*[|,;]\s*/).map((s) => s.trim()).filter(Boolean);
  if (!partes.length) return { ok: false, porCliente: {}, lista: [] };
  const porCliente = {};
  const lista = [];
  for (const parte of partes) {
    const p = parseUmaIA(parte);
    if (!p.ok) return { ok: false, porCliente: {}, lista: [] };
    if (!porCliente[p.cliente]) porCliente[p.cliente] = p;
    lista.push(p);
  }
  return { ok: true, porCliente, lista };
}

export function parseIA(ia, cliente = null) {
  const todas = parseIAs(ia);
  if (!todas.ok) return { ok: false, cliente: null, modelo: '', nivel: '', texto: '', comandos: [], convertida: false };
  const alvo = normalizaCliente(cliente);
  if (!alvo) return { ...todas.lista[0], convertida: false };
  if (todas.porCliente[alvo]) return { ...todas.porCliente[alvo], convertida: false };
  return equivalentePara(todas.lista[0], alvo);
}

// Linhas de uma seção "# TÍTULO" do prompt, até o próximo título.
function secaoDoPrompt(prompt, titulo) {
  const linhas = String(prompt).replace(/\r/g, '').split('\n');
  const ini = linhas.findIndex((l) => new RegExp(`^#\\s*${titulo}`, 'i').test(l));
  if (ini < 0) return [];
  const fim = linhas.findIndex((l, i) => i > ini && /^#\s/.test(l));
  return linhas.slice(ini + 1, fim < 0 ? undefined : fim).map((l) => l.trim()).filter(Boolean);
}

// Ficha de aprovação: modelo e nível, resumo, critérios e pergunta final.
// O agente preenche <MODELO ATUAL> e <DISPONIBILIDADE> com o que sabe da sessão.
// `texto` é o corpo do card (para o Problema) e `deps` os IDs de que ele depende.
export function orientacao(t, prompt = '', { texto = '', deps = [], cliente = null } = {}) {
  const ia = parseIA(t.ia_recomendada, cliente);
  const skills = secaoDoPrompt(prompt, 'SKILLS E MCP').filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
  const nomes = skills.map((l) => l.replace(/`/g, '').split(/:\s/)[0].replace(/^Skill/, 'skill'));
  const problema = (String(texto).replace(/\r/g, '').match(/## Problema e impacto\s*\n([\s\S]*?)(?=\n\s*Depende de|\n## |$)/)?.[1] ?? '').trim();
  const pede = secaoDoPrompt(prompt, 'TAREFAS');
  const escopo = secaoDoPrompt(prompt, 'ESCOPO E PARADA');
  const campo = (rotulo) => escopo.find((l) => l.toLowerCase().startsWith(rotulo))?.replace(/^[^:]*:\s*/, '');
  const criterios = secaoDoPrompt(prompt, 'CRIT[ÉE]RIOS DE ACEITE').filter((l) => l.startsWith('- ')).map((l) => l.replace(/^- \[.\]\s*/, '').replace(/^- /, ''));
  // Claude Code: o mod do plugin troca sozinho (ADR 0004); os comandos ficam como plano B. Codex e Antigravity: troca à mão.
  const troca = ia.cliente === 'codex'
    ? 'Você pode selecionar o modelo e o nível no seletor do Codex (`/model` no CLI), ou seguir em <MODELO ATUAL>.'
    : ia.cliente === 'antigravity'
      ? 'Você pode selecionar o modelo e o nível no seletor do Antigravity (`/model` no CLI), ou seguir em <MODELO ATUAL>.'
      : `No Claude Code, ao responder ok a sessão passa para esse modelo e nível até o card fechar (se não passar: ${ia.comandos.join(' e ')}).`;
  const linhaIA = ia.ok
    ? `IA recomendada: ${ia.texto}${nomes.length ? ` · ${nomes.join(' · ')}` : ''}. Esta sessão está em <MODELO ATUAL>. ${troca}${nomes.length ? ' <DISPONIBILIDADE>' : ''}`
    : 'IA recomendada: o card não tem modelo e nível válidos. Defina um pela tabela da skill tarefas-projetos, mostre aqui e informe em iniciar_tarefa.';
  const partes = [
    `${t.tar} (${t.nome}), severidade ${t.severidade ?? 'não informada'}, ${deps.length ? `depende de ${deps.join(', ')}` : 'sem dependências'}.`,
    linhaIA,
    problema && `Problema: ${problema}`,
    pede.length && `O que o card pede:\n${pede.join('\n')}`,
    campo('pode alterar') && `Escopo: ${campo('pode alterar')}`,
    campo('não toque') && `Preservar: ${campo('não toque')}`,
    campo('pare e pergunte') && `Para e pergunta se: ${campo('pare e pergunte')}`,
    criterios.length && `Critérios: ${criterios.join('; ')}`,
    t.status === 'Em andamento' ? 'O card já está Em andamento. Posso retomar e fazer só o que falta?' : 'Posso marcar o card como Em andamento e começar?',
  ].filter(Boolean);
  return {
    apresentar: partes.join('\n'),
    modelo: ia.ok ? ia.modelo : null,
    nivel: ia.ok ? ia.nivel : null,
    comandos_para_trocar: ia.comandos,
    skills_e_mcp: skills,
  };
}
