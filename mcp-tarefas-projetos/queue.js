// Escolhe a próxima tarefa liberada. Função pura, testável sem o Plane.
const DONE = new Set(['Concluída', 'Arquivada']);

const byName = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { numeric: true }) || a.numero - b.numero;

// Card "Em andamento" (interrompido ou PARCIAL) vem antes de abrir um novo: senão nunca volta à fila.
export function pickNext(tasks, depsOf) {
  // Chaveado pelo ID do Plane (SIGLA-N): o número é por projeto, só o ID completo é único.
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

// O que o usuário vê antes de executar um card: IA recomendada (vira /model e /effort) e as skills e MCP do prompt.
export function orientacao(t, prompt = '') {
  const nome = String(t.nome ?? '').replace(' · ', ', ');
  const [modelo = '', nivel = ''] = String(t.ia_recomendada ?? '').split('·').map((s) => s.trim());
  const troca = [`/model ${modelo.split(' ')[0].toLowerCase()}`, nivel && `/effort ${nivel.toLowerCase()}`].filter(Boolean).join(' e ');
  const ia = t.ia_recomendada
    ? `IA recomendada ${t.ia_recomendada}. Troque com ${troca}`
    : 'card sem "IA recomendada" (aplique a tabela da skill ia-recomendada-tarefas)';
  const linhas = String(prompt).split('\n');
  const ini = linhas.findIndex((l) => /^#\s*SKILLS E MCP/i.test(l));
  const fim = ini < 0 ? ini : linhas.findIndex((l, i) => i > ini && /^#\s/.test(l));
  const secao = ini < 0 ? [] : linhas.slice(ini + 1, fim < 0 ? undefined : fim);
  return {
    linha: `${t.tar} (${nome}): ${ia} e me peça para começar.`,
    skills_e_mcp: secao.map((l) => l.trim()).filter((l) => l.startsWith('- ')).map((l) => l.slice(2)),
  };
}
