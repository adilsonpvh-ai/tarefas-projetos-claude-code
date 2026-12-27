#!/usr/bin/env node
// MCP "tarefas-projetos": fila de tarefas de projetos no cofre do Obsidian.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ferramentas, definirCliente } from './tools.js';
import { VERSAO } from './versao.js';

// Instruções do protocolo MCP, disponíveis também quando a skill ainda não foi carregada.
const INSTRUCOES = [
  `Servidor tarefas-projetos v${VERSAO}.`,
  'Carregue a skill tarefas-projetos, se ela estiver na sua lista de skills, ANTES de chamar qualquer ferramenta deste servidor (próxima tarefa, card por ID, criar, conferir ou fechar), mesmo que o pedido não a cite: ela tem o passo a passo que estas instruções só resumem.',
  'Antes de executar qualquer card ("faça o APP-12", "o próximo", "os em andamento"), leia sem iniciar: ler_tarefa(tar) ou proxima_tarefa(projeto), que por padrão não mudam o status.',
  'Mostre antes_de_executar.apresentar e espere o ok do usuário antes de iniciar_tarefa, executar ou editar. Card "A fazer": só iniciar_tarefa libera o prompt.',
  'Preencha <MODELO ATUAL> e <DISPONIBILIDADE>. O servidor já filtra antes_de_executar.apresentar para mostrar apenas a IA recomendada do cliente desta sessão (não liste modelos de outros clientes). Se a recomendação estiver indisponível, informe uma equivalente disponível na sessão e ajuste a instrução de troca de modelo. No Claude Code a troca de modelo e nível é automática depois do ok (mod do plugin): não peça /model nem /effort, a menos que o modelo não mude.',
  'Depois do ok: iniciar_tarefa(tar, aprovado: true) se o card estiver "A fazer" (ela põe "Em andamento" e devolve o prompt); card já "Em andamento" (retomada): rode conferir_tarefa antes e faça só o que falta. Então execute o prompt. Ao fechar como CONCLUIDA, passe em fechar_tarefa o mesmo repo do conferir_tarefa: sem um commit do HEAD com "fecha SIGLA-N" ela recusa (sem_commit: true só para card que não gera código, com confirmação do usuário). Vários cards pedidos: uma orientação por card, na ordem de execução, e espere o ok para o primeiro. Em sessão sem projeto próprio (pasta de análise), antes de gravar em projeto existente confirme o projeto com o usuário e chame selecionar_projeto(projeto, confirmado: true). iniciar_tarefa só funciona em sessão vinculada ao projeto do card.',
  'Ao redigir o prompt de um card (criar_tarefa), use a skill prompt-master (inclusa no plugin do Claude Code) para o conteúdo, usando a ferramenta de destino do projeto ou o cliente atual se estiver em branco. Mantenha o esqueleto de 9 seções e o marcador TAR-N. Se a skill não estiver instalada, avise e escreva direto no esqueleto.',
  'Com o Plane configurado (criar_tarefa devolve "plane"), passe em criar_tarefa agente e onda, ou partes (uma por agente, sem arquivo repetido na mesma onda); enviar_plane só com confirmado: true depois do ok do usuário.',
  'Cada repositório tem o seu projeto no cofre do Obsidian (uma pasta por projeto): antes de listar ou criar cards de um repositório, chame projeto_do_repositorio(repo) e use o projeto que ele devolve. Se não houver projeto para o sistema, chame sugerir_projeto, mostre uma linha (nome, sigla, origem) e, com o ok do usuário, criar_projeto. Nunca crie card em projeto de outro repositório.',
].join('\n');
const server = new McpServer({ name: 'tarefas-projetos', version: VERSAO }, { instructions: INSTRUCOES });
definirCliente(() => server.server.getClientVersion()?.name);

const ok = (data) => ({ content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
const fail = (err) => ({ isError: true, content: [{ type: 'text', text: `Erro: ${err.message}` }] });
for (const [name, { description, shape, fn }] of Object.entries(ferramentas)) {
  server.registerTool(name, { description, inputSchema: shape }, async (args) => { try { return ok(await fn(args)); } catch (err) { return fail(err); } });
}

await server.connect(new StdioServerTransport());
