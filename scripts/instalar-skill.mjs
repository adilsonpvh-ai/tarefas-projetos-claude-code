#!/usr/bin/env node
// Uso: npm run instalar-skill [-- <pasta de destino> | --codex | --antigravity] [--quieto]. SKILLS_DIR também pode definir o destino.
// --quieto (usado pelo hook SessionStart): só fala quando instala ou atualiza.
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

// Destino padrão por cliente: Claude Code (~/.claude/skills); Codex e Antigravity (~/.agents/skills, mesmo destino do Skills CLI).
export function destinoPara(alvo, env = process.env, home = homedir()) {
  if (alvo === '--codex' || alvo === '--antigravity') return resolve(env.SKILLS_DIR || join(home, '.agents', 'skills', 'tarefas-projetos'));
  return resolve(alvo || env.SKILLS_DIR || join(home, '.claude', 'skills', 'tarefas-projetos'));
}

// Devolve 'instalada' (destino não existia), 'atualizada' (conteúdo diferente) ou 'já atualizada'.
export async function instalarSkill(origem = ORIGEM, destino = destinoPara()) {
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

// Separa a opção --quieto do destino ou do --codex/--antigravity.
export function analisarArgs(argv) {
  return { alvo: argv.find((a) => a !== '--quieto'), quieto: argv.includes('--quieto') };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { alvo, quieto } = analisarArgs(process.argv.slice(2));
  const { resultado, destino } = await instalarSkill(ORIGEM, destinoPara(alvo));
  if (!quieto || resultado !== 'já atualizada') console.log(`Skill tarefas-projetos ${resultado}: ${destino}`);
}
