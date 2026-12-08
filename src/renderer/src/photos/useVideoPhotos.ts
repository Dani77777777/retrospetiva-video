import { useEffect, useMemo, useState } from 'react'
import type { PhotoEntry } from '../../../shared/photos/types'
import { photoUrl } from './thumbs'

export type PreparedPhoto = { url: string; aspect: number }

/**
 * Prepara as fotos escolhidas para o vídeo (1920 px, orientação certa) e devolve
 * id → { endereço, proporção }. Só prepara as que ainda não estão em cache.
 */
export function useVideoPhotos(photos: PhotoEntry[]) {
  const [ready, setReady] = useState<Record<string, PreparedPhoto>>({})
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const key = useMemo(() => photos.map((p) => `${p.id}:${p.mtimeMs}`).sort().join('|'), [photos])

  useEffect(() => {
    let cancelled = false
    const list = photos
    if (!list.length) { setReady({}); setProgress(null); return }
    const aspects = new Map(list.map((p) => [p.id, p.analysis?.aspect]))
    void (async () => {
      const cached = await window.api.photos.videoUrls(list.map((p) => ({ id: p.id, mtimeMs: p.mtimeMs })))
      const result: Record<string, PreparedPhoto> = {}
      for (const [id, url] of Object.entries(cached)) result[id] = { url, aspect: aspects.get(id) ?? 4 / 3 }
      const todo = list.filter((p) => !cached[p.id] || !p.analysis?.aspect)
      if (cancelled) return
      setReady({ ...result })
      if (!todo.length) { setProgress(null); return }
      setProgress({ done: 0, total: todo.length })
      const failed: string[] = []
      const queue = [...todo]
      let done = 0
      const workers = Array.from({ length: Math.min(2, todo.length) }, () => new Worker(new URL('./prepare.worker.ts', import.meta.url), { type: 'module' }))
      await Promise.all(workers.map((w) => new Promise<void>((resolve) => {
        const next = () => {
          if (cancelled || !queue.length) { resolve(); return }
          const p = queue.shift()!
          w.onmessage = async (ev: MessageEvent<{ id: string; bytes?: Uint8Array; aspect?: number; error?: string }>) => {
            const { bytes, aspect, error } = ev.data
            if (bytes && aspect) {
              try {
                const url = await window.api.photos.storeVideoPhoto(p.id, p.mtimeMs, bytes)
                result[p.id] = { url, aspect }
              } catch (e) {
                failed.push(`${p.name}: ${e instanceof Error ? e.message : e}`)
              }
            } else {
              failed.push(`${p.name}: ${error ?? 'erro'}`)
            }
            done++
            if (!cancelled) { setProgress({ done, total: todo.length }); setReady({ ...result }) }
            next()
          }
          w.postMessage({ id: p.id, name: p.name, url: photoUrl(p.id), aspect: p.analysis?.aspect })
        }
        next()
      })))
      workers.forEach((w) => w.terminate())
      if (!cancelled) { setProgress(null); setErrors(failed) }
    })()
    return () => { cancelled = true }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  return { ready, progress, errors }
}
