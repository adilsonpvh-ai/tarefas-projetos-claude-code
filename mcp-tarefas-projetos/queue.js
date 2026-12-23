// Escolhe a próxima tarefa liberada. Função pura, testável sem o cofre.
const DONE = new Set(['Concluída', 'Arquivada']);

const byName = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { numeric: true }) || a.numero - b.numero;

// Card "Em andamento" (interrompido ou PARCIAL) vem antes de abrir um novo: senão nunca volta à fila.
export function pickNext(tasks, depsOf) {
  // Chaveado pelo ID (SIGLA-N): o número é por projeto, só o ID completo é único.
  const byTar = new Map(tasks.map((t) => [t.tar, t]));
  const doing = tasks.filter((t) => t.status === 'Em andamento').sort(byName);
  const todo = tasks.filter((t) => t.status === 'A fazer').sort(byName);
  const blocked = [];
  let next = null;
  for (const t of todo) {
    // Dependência de outro projeto não está em byTar: trata como pendente, não some da conta.
    const waiting = depsOf(t).filter((id) => !DONE.has(byTar.get(id)?.status));
    if (waiting.length) blocked.push({ tar: t.tar, nome: t.nome, espera: waiting });
    else if (!next) next = t;
  }
  return { next: doing[0] ?? next, retomada: doing.length > 0, blocked };
}

// Valida a recomendação gravada no card e devolve o cliente e os comandos correspondentes.
const MODELOS = ['haiku', 'sonnet', 'opus', 'fable'];
export const NIVEIS = ['low', 'medium', 'high', 'xhigh', 'max'];
export function parseIA(ia) {
  const [modelo = '', nivel = ''] = String(ia ?? '').split('·').map((s) => s.trim());
  const m = modelo.split(/\s+/)[0].toLowerCase();
  const n = nivel.toLowerCase();
  const claude = MODELOS.includes(m);
  const codex = /^gpt-\d+(?:\.\d+)*(?:-[a-z0-9]+)*$/.test(m);
  const antigravity = /^gemini(?:\s+\d+(?:\.\d+)*)?(?:\s+[a-z0-9-]+)+$/i.test(modelo);
  const ok = (claude || codex || antigravity) && NIVEIS.includes(n);
  const cliente = !ok ? null : claude ? 'claude' : codex ? 'codex' : 'antigravity';
  return { ok, cliente, modelo, nivel, comandos: !ok ? [] : claude ? [`/model ${m}`, `/effort ${n}`] : ['/model'] };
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
export function orientacao(t, prompt = '', { texto = '', deps = [] } = {}) {
  const ia = parseIA(t.ia_recomendada);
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
    ? `IA recomendada: ${t.ia_recomendada}${nomes.length ? ` · ${nomes.join(' · ')}` : ''}. Esta sessão está em <MODELO ATUAL>. ${troca}${nomes.length ? ' <DISPONIBILIDADE>' : ''}`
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
