import { expect, test } from 'claude-code/testing'

const FERRAMENTA = 'mcp__plugin_tarefas-projetos_tarefas-projetos__'
const SESSAO = 'claude-sonnet-5-6/high'
const CARD = { tar: 'X-01', antes_de_executar: { modelo: 'Haiku 5.5', nivel: 'Low' } }

// Motor de mentira: responde as ferramentas, guarda o que cada passo pediu à API e os avisos.
function bancada($: any, on: any, respondeu?: string, iaRecomendada = 'Haiku 5.5 · Low') {
  const enviados: string[] = []
  const avisos: string[] = []
  const respostas: Record<string, unknown> = { ler_tarefa: CARD, iniciar_tarefa: { tar: 'X-01', ia_recomendada: iaRecomendada } }
  on('tool.call', (_: unknown, e: any) => ({ result: {}, text: JSON.stringify(respostas[e.tool.replace(FERRAMENTA, '')] ?? {}) }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  on('turn.complete', () => ({ text: '' }))
  on('command.run', () => ({ text: '' }))
  on('session.end', (_: unknown, e: any) => ({ sessionId: e.sessionId }))
  on('ui.log', (_: unknown, e: any) => { avisos.push(JSON.stringify(e)); return { value: undefined } })
  on('turn.step', async function* (_: unknown, e: any) {
    enviados.push(`${e.model}/${e.effort}`)
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: { model: respondeu ?? e.model } }
  })
  return {
    enviados,
    avisos,
    ferramenta: (nome: string) => $.tool.call({ tool: FERRAMENTA + nome, tar: 'X-01' }),
    mensagem: (kind = 'composer') => $.prompt.submit({ text: 'ok', wait: false, origin: { kind } }),
    fimDoTurno: () => $.turn.complete({ turnId: 't', answer: '', durationMs: 1, isAborted: false, reason: 'answer' }),
    async passo(agentId?: string) {
      for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'claude-sonnet-5-6', effort: 'high', messageCount: 1, ...(agentId && { agentId }) }));
      return enviados.at(-1)
    },
  }
}

test('ler o card não troca nada; o ok troca desde o primeiro passo e fechar volta ao normal', async ($, on) => {
  const b = bancada($, on)
  await b.ferramenta('ler_tarefa')
  expect(await b.passo()).toBe(SESSAO)
  await b.fimDoTurno()

  await b.mensagem()
  expect(await b.passo()).toBe('haiku/low')
  await b.ferramenta('iniciar_tarefa')
  await b.fimDoTurno()
  expect(await b.passo()).toBe('haiku/low') // card de vários turnos
  expect(await b.passo('sub-1')).toBe(SESSAO) // subagente não é tocado

  await b.ferramenta('fechar_tarefa')
  expect(await b.passo()).toBe(SESSAO)
  expect(b.avisos).toEqual([])
})

test('resposta que não inicia o card solta a rota no fim do turno', async ($, on) => {
  const b = bancada($, on)
  await b.ferramenta('ler_tarefa')
  await b.mensagem()
  await b.fimDoTurno()
  expect(await b.passo()).toBe(SESSAO)
})

test('aviso de tarefa em segundo plano não conta como ok', async ($, on) => {
  const b = bancada($, on)
  await b.ferramenta('ler_tarefa')
  await b.mensagem('task-notification')
  expect(await b.passo()).toBe(SESSAO)
  await b.mensagem()
  expect(await b.passo()).toBe('haiku/low')
})

test('retomada (conferir_tarefa) mantém a rota nos turnos seguintes; /clear solta', async ($, on) => {
  const b = bancada($, on)
  await b.ferramenta('ler_tarefa')
  await b.mensagem()
  await b.ferramenta('conferir_tarefa')
  await b.fimDoTurno()
  expect(await b.passo()).toBe('haiku/low')
  await $.session.end({ reason: 'clear', sessionId: 's', resume: undefined as never })
  expect(await b.passo()).toBe(SESSAO)
})

test('/model durante o card solta a rota, e iniciar_tarefa não a repõe', async ($, on) => {
  const b = bancada($, on)
  await b.ferramenta('ler_tarefa')
  await $.command.run({ command: 'model', args: 'opus' } as never)
  await b.mensagem()
  expect(await b.passo()).toBe(SESSAO)
  await b.ferramenta('iniciar_tarefa')
  expect(await b.passo()).toBe(SESSAO)
  await b.ferramenta('fechar_tarefa')
  await b.ferramenta('ler_tarefa')
  await b.mensagem()
  expect(await b.passo()).toBe('haiku/low')
})

test('avisa uma vez quando outro plugin troca o modelo do card', async ($, on) => {
  const b = bancada($, on, 'claude-sonnet-5-5')
  await b.ferramenta('ler_tarefa')
  await b.mensagem()
  await b.passo()
  await b.ferramenta('iniciar_tarefa')
  await b.passo()
  expect(b.avisos.length).toBe(1)
})

test('extrai a entrada Claude quando iniciar_tarefa traz ia_recomendada multi-cliente', async ($, on) => {
  const b = bancada($, on, undefined, 'Gemini 4 Neon · High | Sonnet 5.5 · High | GPT-6.2 Sol · High')
  await b.ferramenta('ler_tarefa')
  await b.mensagem()
  await b.ferramenta('iniciar_tarefa')
  await b.fimDoTurno()
  expect(await b.passo()).toBe('sonnet/high')
})
