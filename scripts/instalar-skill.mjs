#!/usr/bin/env node
// Uso: npm run instalar-skill [-- <pasta de destino> | --codex]. SKILLS_DIR também pode definir o destino.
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
  const alvo = process.argv[2];
  const pasta = alvo === '--codex'
    ? process.env.SKILLS_DIR || join(homedir(), '.agents', 'skills', 'tarefas-projetos')
    : alvo;
  const { resultado, destino } = await instalarSkill(ORIGEM, pasta ? resolve(pasta) : undefined);
  console.log(`Skill tarefas-projetos ${resultado}: ${destino}`);
}
