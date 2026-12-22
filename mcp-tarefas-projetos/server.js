#!/usr/bin/env node
// MCP "tarefas-projetos": fila de tarefas de projetos no cofre do Obsidian para o Claude Code.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ferramentas } from './tools.js';
import { VERSAO } from './versao.js';

// O Claude Code põe estas instruções no system prompt de toda sessão com o plugin, mesmo sem a skill carregada.
const INSTRUCOES = [
  `Servidor tarefas-projetos v${VERSAO}.`,
  'Antes de executar qualquer card ("faça o APP-12", "o próximo", "os em andamento"), leia sem iniciar: ler_tarefa(tar) ou proxima_tarefa(projeto), que por padrão não mudam o status.',
  'Card "A fazer": o prompt NÃO vem de ler_tarefa nem de proxima_tarefa, só de iniciar_tarefa. Mostre ao usuário antes_de_executar.apresentar exatamente nesse formato, trocando só <MODELO ATUAL> pelo modelo desta sessão e <DISPONIBILIDADE> por quais skills e MCP do card estão disponíveis (o que faltar, diga como instalar ou conectar).',
  'Pare e espere o ok do usuário, mesmo que a sessão já esteja no modelo recomendado: ele pode trocar modelo e nível com /model e /effort antes. Não chame iniciar_tarefa, não execute nem edite nada antes do ok.',
  'Depois do ok: iniciar_tarefa(tar, aprovado: true) se o card estiver "A fazer" (ela põe "Em andamento" e devolve o prompt); card já "Em andamento" (retomada): rode conferir_tarefa antes e faça só o que falta. Então execute o prompt. Ao fechar como CONCLUIDA, passe em fechar_tarefa o mesmo repo do conferir_tarefa: sem commit que cite o card ela recusa (sem_commit: true só para card que não gera código, com confirmação do usuário). Vários cards pedidos: uma orientação por card, na ordem de execução, e espere o ok para o primeiro.',
  'Ao redigir o prompt de um card (criar_tarefa), use a skill prompt-master (vem com este plugin) para o conteúdo, sem perguntar a ferramenta de destino (é a do projeto) e mantendo o esqueleto de 9 seções e o marcador TAR-N; se ela não estiver instalada, avise e escreva direto no esqueleto.',
  'Cada repositório tem o seu projeto no cofre do Obsidian (uma pasta por projeto): antes de listar ou criar cards de um repositório, chame projeto_do_repositorio(repo) e use o projeto que ele devolve. Se não houver projeto para o sistema, chame sugerir_projeto, mostre uma linha (nome, sigla, origem) e, com o ok do usuário, criar_projeto. Nunca crie card em projeto de outro repositório.',
].join('\n');
const server = new McpServer({ name: 'tarefas-projetos', version: VERSAO }, { instructions: INSTRUCOES });

const ok = (data) => ({ content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
const fail = (err) => ({ isError: true, content: [{ type: 'text', text: `Erro: ${err.message}` }] });
for (const [name, { description, shape, fn }] of Object.entries(ferramentas)) {
  server.registerTool(name, { description, inputSchema: shape }, async (args) => { try { return ok(await fn(args)); } catch (err) { return fail(err); } });
}

await server.connect(new StdioServerTransport());
