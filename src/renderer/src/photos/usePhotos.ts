import { useEffect, useState } from 'react'
import type { Club } from '../../../shared/types'
import type { Retro } from '../../../shared/highlights'
import type { ClubEvent } from '../../../shared/photos/types'
import { demoEvents } from '../../../shared/demo'
import { loadEvents } from '../data'
import { errorMessage } from '../errors'
import type { Source } from '../App'
import { usePhotoLibrary } from './usePhotoLibrary'

/** Eventos da época + marcações das fotos (uma só cópia, partilhada pelo vídeo e pelo separador das fotos). */
export function usePhotos(club: Club, source: Source, retro: Pick<Retro, 'year' | 'started_at' | 'ended_at'> | null) {
  const [events, setEvents] = useState<ClubEvent[] | null>(null)
  const [eventsError, setEventsError] = useState<string | null>(null)

  useEffect(() => {
    if (!retro) { setEvents(null); return }
    let cancelled = false
    setEvents(null)
    setEventsError(null)
    const run = source.kind === 'demo' ? Promise.resolve(demoEvents(retro.year)) : loadEvents(source.sb, retro)
    run.then((e) => !cancelled && setEvents(e)).catch((e) => !cancelled && setEventsError(errorMessage(e)))
    return () => { cancelled = true }
  }, [source, retro?.year, retro?.started_at, retro?.ended_at]) // eslint-disable-line react-hooks/exhaustive-deps

  const lib = usePhotoLibrary(club.id, retro?.year ?? 0, events, club.timeZone)
  return { events, eventsError, ...lib }
}

export type PhotosState = ReturnType<typeof usePhotos>
