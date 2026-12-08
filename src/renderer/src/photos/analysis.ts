import type { PhotoAnalysis, PhotoEntry } from '../../../shared/photos/types'
import { photoUrl } from './thumbs'

// Análise do nível 1 em workers (2 em paralelo: cada um carrega o detetor de caras).

const POOL = 2

/** Fotos que ainda não têm análise (ou que mudaram desde a última). */
export const needsAnalysis = (p: PhotoEntry) => !p.analysis || p.analysis.v !== 2 || p.analysis.mtimeMs !== p.mtimeMs

export async function analysePhotos(
  photos: PhotoEntry[],
  opts: { signal?: AbortSignal; onResult: (id: string, a: PhotoAnalysis | null, error?: string) => void; onProgress?: (done: number, total: number) => void },
): Promise<void> {
  const queue = [...photos]
  const total = queue.length
  let done = 0
  if (!total) return
  const workers = Array.from({ length: Math.min(POOL, total) }, () => new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' }))
  try {
    await Promise.all(workers.map((w) => new Promise<void>((resolve) => {
      const next = () => {
        if (opts.signal?.aborted || !queue.length) { resolve(); return }
        const p = queue.shift()!
        w.onmessage = (ev: MessageEvent<{ id: string; analysis?: PhotoAnalysis; error?: string }>) => {
          opts.onResult(ev.data.id, ev.data.analysis ?? null, ev.data.error)
          opts.onProgress?.(++done, total)
          next()
        }
        w.onerror = (e) => {
          opts.onResult(p.id, null, e.message || 'erro no worker')
          opts.onProgress?.(++done, total)
          next()
        }
        w.postMessage({ id: p.id, name: p.name, url: photoUrl(p.id), mtimeMs: p.mtimeMs })
      }
      next()
    })))
  } finally {
    workers.forEach((w) => w.terminate())
  }
}
