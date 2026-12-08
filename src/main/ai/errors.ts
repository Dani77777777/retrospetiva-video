// Erros dos serviços de IA, já com a mensagem para o admin (em português).

import type { AiErrorKind } from '../../shared/photos/ai'

export type { AiErrorKind }

export class AiError extends Error {
  /** Código HTTP, se veio de uma resposta. */
  status?: number
  constructor(public kind: AiErrorKind, message: string, public retryAfterMs?: number) {
    super(message)
  }
}

/** Erros que param a avaliação toda (não vale a pena continuar com as outras fotos). */
export const isFatal = (k: AiErrorKind) => k === 'auth' || k === 'quota' || k === 'rate' || k === 'busy' || k === 'offline' || k === 'network' || k === 'model' || k === 'cancelled'

/** Segundos do cabeçalho Retry-After (número ou data). */
export function retryAfterMs(h: Headers | null | undefined): number | undefined {
  const v = h?.get('retry-after')
  if (!v) return undefined
  const n = Number(v)
  if (Number.isFinite(n)) return Math.max(0, n * 1000)
  const t = Date.parse(v)
  return Number.isFinite(t) ? Math.max(0, t - Date.now()) : undefined
}

/** Mensagem do erro no corpo JSON da resposta (formatos dos vários serviços). */
export function bodyMessage(body: unknown): string {
  if (!body || typeof body !== 'object') return typeof body === 'string' ? body.slice(0, 300) : ''
  const b = body as Record<string, unknown>
  const e = b.error as Record<string, unknown> | string | undefined
  if (typeof e === 'string') return e.slice(0, 300)
  if (e && typeof e.message === 'string') return e.message.slice(0, 300)
  if (typeof b.message === 'string') return b.message.slice(0, 300)
  return ''
}

// Os nomes dos serviços vêm com artigo ("a Anthropic", "o Ollama"): estas funções fazem
// as contrações do português.
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const de = (s: string) => s.replace(/^a /, 'da ').replace(/^o /, 'do ')
const em = (s: string) => s.replace(/^a /, 'na ').replace(/^o /, 'no ')
const ao = (s: string) => s.replace(/^a /, 'à ').replace(/^o /, 'ao ')

/** Erro de HTTP → AiError com a mensagem certa. */
export function httpError(service: string, status: number, body: unknown, headers?: Headers): AiError {
  const detail = bodyMessage(body)
  const code = (body as { error?: { code?: unknown; type?: unknown } } | null)?.error
  const codeStr = `${code?.code ?? ''} ${code?.type ?? ''}`.toLowerCase()
  if (/insufficient_quota|billing|credit balance|saldo/.test(codeStr + ' ' + detail.toLowerCase())) {
    return new AiError('quota', `A conta ${de(service)} não tem saldo ou créditos para usar a API. Confirma a faturação na página do serviço.`)
  }
  if (status === 401 || status === 403 || (status === 400 && /api key|api_key|apikey/i.test(detail))) {
    return new AiError('auth', `${cap(service)} recusou a chave (inválida, apagada ou sem permissão). Confirma a chave nas definições.`)
  }
  if (status === 429) return new AiError('rate', `${cap(service)} está a limitar os pedidos (demasiados seguidos). Espera uns minutos e tenta outra vez.`, retryAfterMs(headers) ?? retryDelayFromBody(body))
  if (status === 404) return new AiError('model', `O modelo escolhido não existe ${em(service)}${detail ? ` (${detail})` : ''}. Escolhe outro.`)
  if (status === 529 || status === 503 || status >= 500) return new AiError('busy', `${cap(service)} tem demasiados pedidos ou está com problemas (erro ${status}). Tenta mais tarde.`, retryAfterMs(headers))
  return new AiError('other', `${cap(service)} devolveu um erro (${status})${detail ? `: ${detail}` : ''}.`)
}

/** Gemini: o tempo de espera vem no corpo ("retryDelay": "20s"). */
function retryDelayFromBody(body: unknown): number | undefined {
  const m = JSON.stringify(body ?? '').match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/)
  return m ? Number(m[1]) * 1000 : undefined
}

/** Erro de rede do fetch (sem resposta). */
export function networkError(service: string, e: unknown, timedOut: boolean, local = false): AiError {
  if (timedOut) return new AiError('network', `${cap(service)} demorou demasiado a responder.`)
  const code = (e as { cause?: { code?: string } })?.cause?.code ?? ''
  if (local) return new AiError('offline', 'O Ollama não está a responder. Confirma que está aberto e tenta outra vez.')
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH/.test(code)) {
    return new AiError('network', `Não foi possível ligar ${ao(service)}. Confirma a ligação à internet.`)
  }
  return new AiError('network', `Falhou a ligação ${ao(service)}${code ? ` (${code})` : ''}. Confirma a ligação à internet.`)
}
