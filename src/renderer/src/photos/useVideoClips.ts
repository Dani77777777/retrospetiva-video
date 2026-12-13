import { useEffect, useMemo, useState } from 'react'
import type { PhotoEntry, VideoClip } from '../../../shared/photos/types'
import type { ClipRequest, PreparedClip } from '../../../shared/types'
import { resolveClip } from '../../../shared/photos/video'
import { errorMessage } from '../errors'

export type ReadyClip = PreparedClip & { clip: VideoClip; aspect: number }

const keyOf = (r: ClipRequest) => `${r.id}|${r.mtimeMs}|${r.start}|${r.duration}`

/**
 * Prepara os trechos dos vídeos escolhidos (H.264, no processo principal) e devolve
 * id → trecho pronto. Só prepara os que ainda não estão feitos; um de cada vez.
 */
export function useVideoClips(videos: PhotoEntry[]) {
  const [ready, setReady] = useState<Record<string, ReadyClip>>({})
  const [progress, setProgress] = useState<{ done: number; total: number; fraction: number; name: string } | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const list = useMemo(() => videos
    .map((v) => ({ v, clip: resolveClip(v) }))
    .filter((x): x is { v: PhotoEntry; clip: VideoClip } => !!x.clip && !!x.v.video), [videos])
  const key = useMemo(() => list.map(({ v, clip }) => `${v.id}:${v.mtimeMs}:${clip.start}:${clip.duration}:${clip.sound}`).join('|'), [list])

  useEffect(() => {
    let cancelled = false
    if (!list.length) { setReady({}); setProgress(null); setErrors([]); return }
    const reqs = list.map(({ v, clip }) => ({ req: { id: v.id, mtimeMs: v.mtimeMs, start: clip.start, duration: clip.duration }, v, clip }))
    const build = (p: PreparedClip, x: (typeof reqs)[number]): ReadyClip => ({ ...p, clip: x.clip, aspect: x.v.video!.width / x.v.video!.height })
    // Espera um pouco: ao arrastar o trecho ou mudar várias coisas seguidas, prepara só o último.
    const timer = setTimeout(async () => {
      const done = await window.api.videos.prepared(reqs.map((x) => x.req)).catch(() => ({} as Record<string, PreparedClip>))
      if (cancelled) return
      const result: Record<string, ReadyClip> = {}
      const byKey = new Map(reqs.map((x) => [keyOf(x.req), x]))
      for (const x of reqs) if (done[x.v.id]) result[x.v.id] = build(done[x.v.id], x)
      setReady({ ...result })
      const todo = reqs.filter((x) => !done[x.v.id])
      if (!todo.length) { setProgress(null); setErrors([]); return }
      const failed: string[] = []
      let current = ''
      const off = window.api.videos.onPrepareProgress((id, f) => {
        if (!cancelled && id === current) setProgress((p) => (p ? { ...p, fraction: f } : p))
      })
      try {
        for (let i = 0; i < todo.length && !cancelled; i++) {
          const x = todo[i]
          current = x.v.id
          setProgress({ done: i, total: todo.length, fraction: 0, name: x.v.name })
          try {
            const p = await window.api.videos.prepare(x.req)
            if (byKey.has(keyOf(x.req))) result[x.v.id] = build(p, x)
            if (!cancelled) setReady({ ...result })
          } catch (e) {
            failed.push(`${x.v.name}: ${errorMessage(e)}`)
          }
        }
      } finally {
        off()
      }
      if (!cancelled) { setProgress(null); setErrors(failed) }
    }, 400)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  return { ready, progress, errors }
}
