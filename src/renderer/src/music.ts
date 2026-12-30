import { useCallback, useEffect, useRef, useState } from 'react'
import type { BeatInfo } from '../../shared/beat'
import type { MusicFile } from '../../shared/types'
import { analyzeMusic } from './beat-analysis'
import { errorMessage } from './errors'

export type Music = { url: string; name: string; durationInSeconds: number; beat: BeatInfo | null }

/** Duração de um ficheiro de áudio (lê só o início do ficheiro). */
function readDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const a = new Audio()
    a.preload = 'metadata'
    a.onloadedmetadata = () => (Number.isFinite(a.duration) && a.duration > 0 ? resolve(a.duration) : reject(new Error('duração')))
    a.onerror = () => reject(new Error('Não consegui ler esta música. Experimenta outro ficheiro MP3 ou M4A.'))
    a.src = url
  })
}

/** Duração e ritmo de uma música. Se a análise do ritmo falhar, serve na mesma (sem sincronização). */
export async function readMusic(f: MusicFile): Promise<Music> {
  const duration = await readDuration(f.url)
  const { beat, seconds } = await analyzeMusic(f.url).catch(() => ({ beat: null, seconds: duration }))
  return { url: f.url, name: f.name, durationInSeconds: seconds, beat }
}

/** As músicas do clube, lembradas neste computador: abre as da última vez e guarda cada alteração. */
export function useMusic(clubId: string) {
  const [music, setMusic] = useState<Music[]>([])
  const [loading, setLoading] = useState(true)
  /** Nomes das que já não estão onde estavam. */
  const [missing, setMissing] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  /** A lista tal como está guardada: só se grava quando muda (as que faltam não se perdem só por abrir a app). */
  const saved = useRef<Music[]>(music)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const run = async () => {
      const r = await window.api.music.load(clubId)
      const list: Music[] = []
      const missingNow = [...r.missing]
      for (const { changed, ...m } of r.tracks) {
        if (!changed) { list.push(m); continue }
        try { list.push(await readMusic(m)) } catch { missingNow.push(m.name) }
      }
      if (cancelled) return
      // Com ficheiros analisados de novo, a lista grava-se já (menos se faltar alguma: gravar tirava-a).
      const reread = r.tracks.some((t) => t.changed) && !missingNow.length
      saved.current = reread ? [] : list
      setMusic(list)
      setMissing(missingNow)
    }
    run()
      .catch((e) => { if (!cancelled) setError(`Não consegui abrir as músicas da última vez: ${errorMessage(e)}`) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [clubId])

  useEffect(() => {
    if (loading || music === saved.current) return
    saved.current = music
    setMissing([])
    window.api.music.save(clubId, music.map(({ url, durationInSeconds, beat }) => ({ url, durationInSeconds, beat })))
      .then(() => setError(null))
      .catch((e) => setError(`Não consegui guardar a lista de músicas: ${errorMessage(e)}`))
  }, [clubId, loading, music])

  const change = useCallback((update: (list: Music[]) => Music[]) => setMusic(update), [])
  return { music, change, loading, missing, error }
}
