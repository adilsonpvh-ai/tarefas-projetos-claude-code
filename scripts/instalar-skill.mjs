#!/usr/bin/env node
// Instala ou atualiza a skill tarefas-projetos em ~/.claude/skills (a skill fica fora do plugin, então /plugin não a atualiza).
// Uso: npm run instalar-skill [-- <pasta de destino>]   (ou SKILLS_DIR=<pasta>; padrão ~/.claude/skills/tarefas-projetos)
import { cp, mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ORIGEM = fileURLToPath(new URL('../skill/tarefas-projetos/', import.meta.url));

// Arquivos relativos da pasta, em ordem estável.
async function arquivos(dir, base = '') {
  const out = [];
  for (const e of await readdir(join(dir, base), { withFileTypes: true }).catch(() => [])) {
    const rel = join(base, e.name);
    if (e.isDirectory()) out.push(...(await arquivos(dir, rel)));
    else out.push(rel);
  }
  return out.sort();
}
const lf = async (p) => (await readFile(p, 'utf8')).replace(/\r\n/g, '\n'); // CRLF e LF contam como iguais

// Devolve 'instalada' (destino não existia), 'atualizada' (conteúdo diferente) ou 'já atualizada'.
export async function instalarSkill(origem = ORIGEM, destino = resolve(process.env.SKILLS_DIR || join(homedir(), '.claude', 'skills', 'tarefas-projetos'))) {
  const novos = await arquivos(origem);
  if (!novos.length) throw new Error(`Skill não encontrada em ${origem}.`);
  const existia = !!(await stat(destino).catch(() => null));
  let igual = existia && JSON.stringify(await arquivos(destino)) === JSON.stringify(novos);
  for (const f of novos) if (igual && (await lf(join(origem, f))) !== (await lf(join(destino, f)).catch(() => null))) igual = false;
  if (igual) return { resultado: 'já atualizada', destino };
  await mkdir(destino, { recursive: true });
  await cp(origem, destino, { recursive: true });
  return { resultado: existia ? 'atualizada' : 'instalada', destino };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { resultado, destino } = await instalarSkill(ORIGEM, process.argv[2] ? resolve(process.argv[2]) : undefined);
  console.log(`Skill tarefas-projetos ${resultado}: ${destino}`);
}
