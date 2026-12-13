// Escolhe a próxima tarefa liberada. Função pura, testável sem Notion.
const DONE = new Set(['Concluída', 'Arquivada']);

export function pickNext(tasks, depsOf) {
  const byNum = new Map(tasks.map((t) => [t.numero, t]));
  const todo = tasks.filter((t) => t.status === 'A fazer')
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { numeric: true }) || a.numero - b.numero);
  const blocked = [];
  let next = null;
  for (const t of todo) {
    const waiting = depsOf(t).filter((n) => !DONE.has(byNum.get(n)?.status));
    if (waiting.length) blocked.push({ tar: t.tar, nome: t.nome, espera: waiting.map((n) => `TAR-${n}`) });
    else if (!next) next = t;
  }
  return { next, blocked };
}
