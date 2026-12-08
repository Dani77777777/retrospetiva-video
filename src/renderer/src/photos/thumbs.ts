import { useSyncExternalStore } from 'react'
import type { PhotoEntry } from '../../../shared/photos/types'

// Miniaturas das fotos: primeiro a cache em disco (retro-foto://t/...); se não houver,
// um dos workers gera-a (as visíveis primeiro) e guarda-a para a próxima vez.

export const photoUrl = (id: string) => `retro-foto://f/${id}`
export const diskThumbUrl = (p: Pick<PhotoEntry, 'id' | 'mtimeMs'>) => `retro-foto://t/${p.id}-${Math.trunc(p.mtimeMs)}.jpg`

type State = { url: string } | { error: string } | 'pending'
const state = new Map<string, State>()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

const queue: { id: string; name: string; mtimeMs: number }[] = []
const workers: Worker[] = []
const busy = new Set<Worker>()
const POOL = Math.max(2, Math.min(4, Math.floor((navigator.hardwareConcurrency || 4) / 2)))

function ensureWorkers() {
  while (workers.length < POOL) {
    const w = new Worker(new URL('./thumbs.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (ev: MessageEvent<{ id: string; bytes?: Uint8Array; error?: string }>) => {
      busy.delete(w)
      const { id, bytes, error } = ev.data
      const job = running.get(w)
      running.delete(w)
      if (bytes) {
        state.set(id, { url: URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/jpeg' })) })
        if (job) void window.api.photos.saveThumb(id, job.mtimeMs, bytes)
      } else {
        state.set(id, { error: error ?? 'erro' })
      }
      emit()
      pump()
    }
    workers.push(w)
  }
}

const running = new Map<Worker, { id: string; mtimeMs: number }>()

function pump() {
  ensureWorkers()
  for (const w of workers) {
    if (busy.has(w) || !queue.length) continue
    const job = queue.shift()!
    busy.add(w)
    running.set(w, job)
    w.postMessage({ id: job.id, name: job.name, url: photoUrl(job.id) })
  }
}

/** Pede a miniatura (a cache em disco falhou). `urgent` = está visível agora. */
export function requestThumb(p: Pick<PhotoEntry, 'id' | 'name' | 'mtimeMs'>, urgent = false) {
  const s = state.get(p.id)
  if (s && s !== 'pending') return
  if (s === 'pending') {
    if (urgent) {
      const i = queue.findIndex((j) => j.id === p.id)
      if (i > 0) queue.unshift(...queue.splice(i, 1))
    }
    return
  }
  state.set(p.id, 'pending')
  const job = { id: p.id, name: p.name, mtimeMs: p.mtimeMs }
  if (urgent) queue.unshift(job)
  else queue.push(job)
  pump()
}

/** Esquece o estado de uma foto (ex.: voltou a aparecer depois de estar "em falta"). */
export function resetThumb(id: string) {
  const s = state.get(id)
  if (s && s !== 'pending' && 'url' in s) URL.revokeObjectURL(s.url)
  state.delete(id)
  emit()
}

export function useThumb(id: string): State | undefined {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    () => state.get(id),
  )
}

/** Quantas miniaturas ainda estão por gerar. */
export function usePendingThumbs(): number {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    () => queue.length + busy.size,
  )
}
