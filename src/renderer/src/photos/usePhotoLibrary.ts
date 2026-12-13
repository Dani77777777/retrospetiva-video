import { useCallback, useEffect, useRef, useState } from 'react'
import type { ClubEvent, PhotoLibrary } from '../../../shared/photos/types'
import { applySuggestions, mergeScanned } from '../../../shared/photos/library'
import { resetThumb } from './thumbs'
import { errorMessage } from '../errors'

export type ImportResult = { added: number; relinked: number; duplicates: number }

/**
 * Marcações das fotos de um clube e época: carrega, recalcula as sugestões pelos eventos
 * e guarda sozinho (meio segundo depois da última alteração, e ao sair).
 */
export function usePhotoLibrary(clubId: string, year: number, events: ClubEvent[] | null, timeZone: string) {
  const [library, setLibrary] = useState<PhotoLibrary | null>(null)
  const [missing, setMissing] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [scan, setScan] = useState<{ done: number; total: number } | null>(null)
  const dirty = useRef<PhotoLibrary | null>(null)
  /** A biblioteca mais recente (para operações que precisam do resultado logo). */
  const libRef = useRef<PhotoLibrary | null>(null)
  libRef.current = library
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const lib = dirty.current
    dirty.current = null
    if (lib) window.api.photos.save(lib).catch((e) => setError(`Não consegui guardar as marcações: ${errorMessage(e)}`))
  }, [])

  // Carregar.
  useEffect(() => {
    let cancelled = false
    setLibrary(null)
    window.api.photos.load(clubId, year)
      .then(({ library: lib, missing: m }) => {
        if (cancelled) return
        setLibrary(lib)
        setMissing(new Set(m))
      })
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => { cancelled = true; flush() }
  }, [clubId, year, flush])

  /** Aplica uma alteração e agenda a gravação. */
  const update = useCallback((fn: (lib: PhotoLibrary) => PhotoLibrary) => {
    setLibrary((cur) => {
      if (!cur) return cur
      const next = fn(cur)
      if (next !== cur) {
        dirty.current = next
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(flush, 500)
      }
      return next
    })
  }, [flush])

  // Sugestões pela data, sempre que chegam os eventos ou fotos novas.
  useEffect(() => {
    if (events && library) update((lib) => applySuggestions(lib, events, timeZone))
  }, [events, library?.photos.length, timeZone, update]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onUnload = () => flush()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [flush])

  /** Importa caminhos de fotos (já escolhidos na janela do sistema). */
  const importPaths = useCallback(async (paths: string[]): Promise<ImportResult | null> => {
    if (!paths.length) return null
    setScan({ done: 0, total: paths.length })
    const off = window.api.photos.onScanProgress((done, total) => setScan({ done, total }))
    try {
      const scanned = await window.api.photos.scan(paths, timeZone)
      const cur = libRef.current
      if (!cur) return null
      const r = mergeScanned(cur, scanned, missing)
      const before = new Map(cur.photos.map((p) => [p.id, p.path]))
      const relinkedIds = r.library.photos.filter((p) => missing.has(p.id) && before.get(p.id) !== p.path).map((p) => p.id)
      libRef.current = r.library
      dirty.current = r.library
      setLibrary(r.library)
      const result: ImportResult = { added: r.added, relinked: r.relinked, duplicates: r.duplicates }
      if (relinkedIds.length) {
        setMissing((m) => { const n = new Set(m); relinkedIds.forEach((id) => { n.delete(id); resetThumb(id) }); return n })
      }
      flush()
      return result
    } finally {
      off()
      setScan(null)
    }
  }, [missing, flush, timeZone])

  return { library, missing, error, scan, update, importPaths, flush }
}
