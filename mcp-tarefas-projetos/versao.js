// Versão única do plugin: vem do package.json da raiz (o Claude Code o instala junto). Aparece nas instruções do servidor.
import { readFileSync } from 'node:fs';

export const VERSAO = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
