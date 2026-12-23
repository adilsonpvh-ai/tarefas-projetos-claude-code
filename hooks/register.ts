// Troca o modelo e o esforço da sessão principal pela IA recomendada do card (ADR 0004).
import type { Register } from 'claude-code'

type Rota = { model: string; effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max' }

// Instalado como plugin a ferramenta é mcp__plugin_tarefas-projetos_tarefas-projetos__X; configurado à mão, mcp__tarefas-projetos__X.
const FERRAMENTA = /^mcp__(?:plugin_tarefas-projetos_)?tarefas-projetos__(\w+)$/
// Só mensagem de quem está na sessão conta como "ok": aviso de tarefa, agendamento e afins não consomem a rota.
const DA_PESSOA = new Set(['composer', 'bridge', 'sdk'])

function rotaDe(modelo: unknown, nivel: unknown): Rota | undefined {
  const model = String(modelo ?? '').trim().split(/\s+/)[0]!.toLowerCase()
  const effort = String(nivel ?? '').trim().toLowerCase()
  if (!/^(haiku|sonnet|opus|fable)$/.test(model) || !/^(low|medium|high|xhigh|max)$/.test(effort)) return undefined
  return { model, effort: effort as Rota['effort'] }
}

function rotaDeTexto(ia: unknown): Rota | undefined {
  for (const parte of String(ia ?? '').split(/[|,;]/)) {
    const [modelo, nivel] = parte.split('·')
    const r = rotaDe(modelo, nivel)
    if (r) return r
  }
  return undefined
}

export const register: Register = on => {
  let pendente: Rota | undefined // card lido, à espera da resposta da pessoa
  let tentativa: Rota | undefined // vale só no turno da resposta; vira `ativa` se o card começar
  let ativa: Rota | undefined // card em execução, até fechar_tarefa
  let avisou = false
  let cardDaRota: string | undefined
  let recusado: string | undefined // card em que a pessoa escolheu modelo à mão

  const solta = () => { pendente = tentativa = ativa = undefined; recusado = undefined; avisou = false }

  on('tool.call', async ($, e, next) => {
    const nome = FERRAMENTA.exec(e.tool)?.[1]
    const r = await next(e)
    if (!nome || r.deny !== undefined || r.isError) return r
    if (nome === 'fechar_tarefa') { solta(); return r }
    if (nome === 'conferir_tarefa') { // retomada: card já "Em andamento" não passa por iniciar_tarefa
      if (tentativa) { ativa = tentativa; tentativa = undefined }
      return r
    }
    if (nome !== 'ler_tarefa' && nome !== 'proxima_tarefa' && nome !== 'iniciar_tarefa') return r
    let dados: { tar?: string; proxima?: { tar?: string }; ia_recomendada?: string; antes_de_executar?: { modelo?: string; nivel?: string } }
    try { dados = JSON.parse(r.text ?? '') } catch {
      $.ui.log(`resposta de ${nome} ilegível: modelo e esforço não foram trocados`, { to: 'debug' })
      return r
    }
    const tar = dados.tar ?? dados.proxima?.tar
    if (tar && tar === recusado) return r
    if (nome === 'iniciar_tarefa') {
      ativa = rotaDeTexto(dados.ia_recomendada) ?? tentativa
      tentativa = pendente = undefined
    } else {
      pendente = rotaDe(dados.antes_de_executar?.modelo, dados.antes_de_executar?.nivel) ?? pendente
    }
    cardDaRota = tar
    return r
  }).catch(($, e, next) => next(e))

  // O texto da mensagem não é lido: só a origem.
  on('prompt.submit', ($, e, next) => {
    if (pendente && !e.command && DA_PESSOA.has(e.origin.kind)) { tentativa = pendente; pendente = undefined }
    return next(e)
  }).catch(($, e, next) => next(e))

  // A escolha da pessoa vence a do card: sem isso um modelo indisponível na conta travaria a sessão.
  for (const command of ['model', 'effort']) {
    on('command.run', { command }, ($, e, next) => {
      if (pendente || tentativa || ativa) { solta(); recusado = cardDaRota }
      return next(e)
    }).catch(($, e, next) => next(e))
  }

  // Trocar aqui, desde o primeiro passo do turno: mudança de esforço no meio do turno é ignorada pela API.
  on('turn.step', async function* ($, e, next) {
    const rota = tentativa ?? ativa
    if (!rota || e.agentId) return yield* next(e)
    const res = yield* next({ ...e, model: rota.model, effort: rota.effort })
    const respondeu = res.usage?.model
    if (!avisou && respondeu && !respondeu.includes(rota.model)) {
      avisou = true
      $.ui.log(`o modelo que respondeu (${respondeu}) não é o do card (${rota.model}): outro plugin ou um fallback trocou. Se for um roteador de modelos, desative-o.`)
    }
    return res
  })

  on('turn.complete', ($, e, next) => {
    if (!e.agentId) tentativa = undefined // o card não começou neste turno
    return next(e)
  })

  on('session.end', ($, e, next) => {
    if (e.reason === 'clear') solta()
    return next(e)
  })
}
