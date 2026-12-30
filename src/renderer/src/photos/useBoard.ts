import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Board, BoardPerson } from '../../../shared/board'
import { DEMO_BOARD } from '../../../shared/demo'
import type { BoardChoice, PhotoLibrary } from '../../../shared/photos/types'
import type { Source } from '../App'
import { loadBoard } from '../data'
import { errorMessage } from '../errors'
import { photosToDataUrls } from '../photos'
import { useVideoPhotos } from './useVideoPhotos'

const NO_AVATARS: Record<string, string> = {}

type Site = { people: BoardPerson[]; avatars: Record<string, string> }
type Library = { library: PhotoLibrary | null; missing: Set<string>; update: (fn: (lib: PhotoLibrary) => PhotoLibrary) => void }

/**
 * Direção do clube na época: as pessoas e as fotos de perfil vêm do site; a foto de grupo vem
 * deste computador e fica guardada (só o caminho) com as marcações do clube e do ano.
 */
export function useBoard(source: Source, year: number | null, { library, missing, update }: Library) {
  const [site, setSite] = useState<Site | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)

  useEffect(() => {
    setSite(null)
    setError(null)
    setPickError(null)
    if (year === null) return
    let cancelled = false
    const run = async (): Promise<Site> => {
      if (source.kind === 'demo') return { people: DEMO_BOARD, avatars: {} }
      const people = await loadBoard(source.sb, year)
      return { people, avatars: await photosToDataUrls(people.flatMap((p) => (p.avatar_url ? [p.avatar_url] : []))) }
    }
    run()
      .then((s) => { if (!cancelled) setSite(s) })
      .catch((e) => { if (!cancelled) { setSite({ people: [], avatars: {} }); setError(errorMessage(e)) } })
    return () => { cancelled = true }
  }, [source, year])

  const choice = library?.board
  const entry = choice?.photo ?? null
  const photoMissing = !!entry && missing.has(entry.id)
  const list = useMemo(() => (entry && !photoMissing ? [entry] : []), [entry, photoMissing])
  const prepared = useVideoPhotos(list)
  const ready = entry && !photoMissing ? prepared.ready[entry.id] : undefined

  const patch = useCallback((p: Partial<BoardChoice>) => update((lib) => ({ ...lib, board: { ...lib.board, ...p } })), [update])
  const choosePhoto = useCallback(async () => {
    setPickError(null)
    try {
      const path = await window.api.photos.pickOne()
      if (!path) return
      const [photo] = await window.api.photos.scan([path])
      if (!photo) throw new Error('Não consegui abrir essa foto.')
      patch({ photo })
    } catch (e) {
      setPickError(errorMessage(e))
    }
  }, [patch])
  const toggle = (id: string) => {
    const hidden = choice?.hidden ?? []
    patch({ hidden: hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id] })
  }

  const board: Board | null = useMemo(() => {
    if (!site) return null
    const hidden = new Set(choice?.hidden ?? [])
    return {
      people: site.people.filter((p) => !hidden.has(p.user_id)),
      photo: ready ? { src: ready.url, aspect: ready.aspect } : null,
      onlyPhoto: !!choice?.onlyPhoto,
    }
  }, [site, choice, ready])

  return {
    board,
    people: site?.people ?? [],
    avatars: site?.avatars ?? NO_AVATARS,
    loading: year !== null && (!site || !library),
    error,
    hidden: choice?.hidden ?? [],
    onlyPhoto: !!choice?.onlyPhoto,
    photo: entry,
    photoUrl: ready?.url ?? null,
    photoMissing,
    preparing: !!prepared.progress,
    photoError: pickError ?? (entry && !ready && !prepared.progress ? prepared.errors[0] ?? null : null),
    choosePhoto,
    removePhoto: () => patch({ photo: null }),
    setOnlyPhoto: (onlyPhoto: boolean) => patch({ onlyPhoto }),
    toggle,
  }
}

export type BoardState = ReturnType<typeof useBoard>
