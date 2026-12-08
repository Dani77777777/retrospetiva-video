// Avaliação das fotos com IA, do lado da interface: prepara cada foto (1024 px, JPEG novo,
// sem EXIF) num worker e pede a nota ao processo principal, que fala com o serviço.
import type { PhotoEntry } from '../../../shared/photos/types'
import type { AiProvider, PhotoAi } from '../../../shared/photos/ai'
import { photoUrl } from './thumbs'

/**
 * Lado maior das fotos enviadas. O Ollama reduz as fotos por dentro (a nota é a mesma a
 * 768 ou a 1024 px) e, com pouca memória, fotos maiores fazem-no falhar mais depressa.
 */
export const aiMaxSide = (p: AiProvider) => (p === 'ollama' ? 768 : 1024)

type Prepared = { id: string; bytes?: Uint8Array; error?: string }

/**
 * Prepara as fotos em `concurrency` workers e chama `handle` com cada uma, à medida que
 * ficam prontas (o worker só passa à seguinte depois de `handle` acabar).
 */
export async function forEachPrepared(
  photos: PhotoEntry[],
  opts: { maxSide: number; quality?: number; concurrency: number; signal: AbortSignal },
  handle: (photo: PhotoEntry, bytes: Uint8Array | null, error?: string) => Promise<void>,
) {
  const queue = [...photos]
  const n = Math.max(1, Math.min(opts.concurrency, queue.length))
  const workers = Array.from({ length: n }, () => new Worker(new URL('./prepare.worker.ts', import.meta.url), { type: 'module' }))
  try {
    await Promise.all(workers.map(async (w) => {
      while (queue.length && !opts.signal.aborted) {
        const p = queue.shift()!
        const r = await new Promise<Prepared>((resolve) => {
          w.onmessage = (ev: MessageEvent<Prepared>) => resolve(ev.data)
          w.onerror = () => resolve({ id: p.id, error: 'erro ao abrir a foto' })
          w.postMessage({ id: p.id, name: p.name, url: photoUrl(p.id), aspect: p.analysis?.aspect, maxSide: opts.maxSide, quality: opts.quality ?? 0.85 })
        })
        if (opts.signal.aborted) break
        await handle(p, r.bytes ?? null, r.error)
      }
    }))
  } finally {
    workers.forEach((w) => w.terminate())
  }
}

export type AiTarget = { photo: PhotoEntry; event: { title: string; date: string } }

export type AiRunResult = {
  scored: number
  /** Fotos sem nota da IA (resposta inválida, recusada, ficheiro ilegível). */
  skipped: number
  /** A avaliação parou a meio (chave inválida, sem rede, limite de pedidos…). */
  stopped: string | null
  cancelled: boolean
}

/** Paragem depois de tantas falhas seguidas (mesmo que nenhuma seja grave sozinha). */
const MAX_FAILS_IN_A_ROW = 5

export async function runAiScoring(targets: AiTarget[], opts: {
  provider: AiProvider
  model: string
  signal: AbortSignal
  onResult: (id: string, ai: PhotoAi) => void
  onProgress: (done: number, total: number) => void
}): Promise<AiRunResult> {
  const runId = crypto.randomUUID()
  const local = new AbortController()
  const stop = () => { local.abort(); void window.api.ai.cancel(runId) }
  opts.signal.addEventListener('abort', stop, { once: true })
  const byId = new Map(targets.map((t) => [t.photo.id, t]))
  let done = 0, scored = 0, skipped = 0, failsInARow = 0
  let stopped: string | null = null
  try {
    await forEachPrepared(targets.map((t) => t.photo), {
      maxSide: aiMaxSide(opts.provider),
      // O Ollama trabalha uma foto de cada vez; na nuvem vão até 3 ao mesmo tempo.
      concurrency: opts.provider === 'ollama' ? 1 : 3,
      signal: local.signal,
    }, async (photo, bytes) => {
      if (bytes) {
        const r = await window.api.ai.score(runId, opts.provider, opts.model, bytes, byId.get(photo.id)!.event)
        if (local.signal.aborted) return
        if (r.ok) {
          scored++
          failsInARow = 0
          opts.onResult(photo.id, { v: 1, mtimeMs: photo.mtimeMs, provider: opts.provider, model: r.model, ...r.value, at: new Date().toISOString() })
        } else if (r.kind === 'cancelled') {
          return
        } else {
          skipped++
          failsInARow++
          if (r.fatal || failsInARow >= MAX_FAILS_IN_A_ROW) {
            stopped = r.fatal ? r.message : `${MAX_FAILS_IN_A_ROW} fotos seguidas falharam (${r.message})`
            stop()
          }
        }
      } else {
        skipped++
      }
      done++
      opts.onProgress(done, targets.length)
    })
  } finally {
    opts.signal.removeEventListener('abort', stop)
    void window.api.ai.endRun(runId)
  }
  return { scored, skipped, stopped, cancelled: opts.signal.aborted }
}

/**
 * Frase sugerida para um evento, a partir das fotos escolhidas (768 px): até 3 na nuvem,
 * só a primeira (a capa) no Ollama, que com várias fotos fica sem memória.
 */
export async function suggestEventCaption(photos: PhotoEntry[], event: { title: string; date: string; location: string | null }, provider: AiProvider, model: string) {
  const ctrl = new AbortController()
  const jpegs: Uint8Array[] = []
  await forEachPrepared(photos.slice(0, provider === 'ollama' ? 1 : 3), { maxSide: 768, concurrency: 1, signal: ctrl.signal }, async (_p, bytes) => { if (bytes) jpegs.push(bytes) })
  if (!jpegs.length) return { ok: false as const, kind: 'other' as const, message: 'Não consegui abrir as fotos escolhidas.', fatal: false }
  const runId = crypto.randomUUID()
  try {
    return await window.api.ai.caption(runId, provider, model, jpegs, event)
  } finally {
    void window.api.ai.endRun(runId)
  }
}
