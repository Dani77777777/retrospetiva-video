// Operações sobre as marcações das fotos. Lógica pura (testada em library.test.ts):
// devolvem sempre uma biblioteca nova, sem mexer na anterior.
import { suggestEvent } from './dates'
import { isVideo, maxVideos, type ClubEvent, type EventSelection, type PhotoEntry, type PhotoLibrary } from './types'
import { preselect, scoreEvent } from './score'
import { MIN_AUTO_VIDEO_SCORE, videoScore } from './video'

export type MergeResult = { library: PhotoLibrary; added: number; relinked: number; duplicates: number }

/**
 * Junta fotos acabadas de importar. Uma foto que já está na lista não se repete. Uma foto
 * "em falta" que aparece noutro sítio (mesmo nome e tamanho) volta a ficar ligada, com as
 * marcações que tinha.
 */
export function mergeScanned(lib: PhotoLibrary, scanned: PhotoEntry[], missing: Set<string>): MergeResult {
  const photos = [...lib.photos]
  const byId = new Map(photos.map((p, i) => [p.id, i]))
  const missingByKey = new Map<string, number>()
  photos.forEach((p, i) => { if (missing.has(p.id)) missingByKey.set(`${p.name.toLowerCase()}|${p.size}`, i) })
  let added = 0, relinked = 0, duplicates = 0
  for (const s of scanned) {
    if (byId.has(s.id)) { duplicates++; continue }
    const key = `${s.name.toLowerCase()}|${s.size}`
    const old = missingByKey.get(key)
    if (old !== undefined) {
      photos[old] = { ...photos[old], path: s.path, mtimeMs: s.mtimeMs, takenAt: photos[old].takenAt ?? s.takenAt, dateSource: photos[old].dateSource ?? s.dateSource }
      missingByKey.delete(key)
      relinked++
      continue
    }
    byId.set(s.id, photos.length)
    photos.push(s)
    added++
  }
  return { library: { ...lib, photos }, added, relinked, duplicates }
}

/**
 * Recalcula as sugestões pela data (só nas fotos sem evento confirmado). Uma foto
 * marcada num evento que já não existe na época volta a ficar sem evento.
 */
export function applySuggestions(lib: PhotoLibrary, events: ClubEvent[], timeZone: string): PhotoLibrary {
  const ids = new Set(events.map((e) => e.id))
  let changed = false
  const photos = lib.photos.map((p) => {
    let eventId = p.eventId
    if (eventId && !ids.has(eventId)) eventId = null
    const suggestedEventId = eventId || p.noSuggestion ? null : suggestEvent(p.takenAt, events, timeZone)
    if (eventId === p.eventId && suggestedEventId === p.suggestedEventId) return p
    changed = true
    return { ...p, eventId, suggestedEventId }
  })
  return changed ? { ...lib, photos } : lib
}

/** Marca as fotos no evento (ou tira o evento, com null: não volta a sugerir). */
export function markPhotos(lib: PhotoLibrary, ids: Iterable<string>, eventId: string | null): PhotoLibrary {
  const set = new Set(ids)
  const photos = lib.photos.map((p) =>
    set.has(p.id) ? { ...p, eventId, suggestedEventId: null, noSuggestion: eventId === null ? true : undefined } : p)
  return dropFromSelections({ ...lib, photos }, (p) => set.has(p.id) && p.eventId !== eventId)
}

/** Confirma a sugestão das fotos que a têm. */
export function confirmSuggestions(lib: PhotoLibrary, ids: Iterable<string>): PhotoLibrary {
  const set = new Set(ids)
  return {
    ...lib,
    photos: lib.photos.map((p) => (set.has(p.id) && !p.eventId && p.suggestedEventId ? { ...p, eventId: p.suggestedEventId, suggestedEventId: null } : p)),
  }
}

/** Tira as fotos da lista (o ficheiro no computador não é apagado). */
export function removePhotos(lib: PhotoLibrary, ids: Iterable<string>): PhotoLibrary {
  const set = new Set(ids)
  return dropFromSelections({ ...lib, photos: lib.photos.filter((p) => !set.has(p.id)) }, (p) => set.has(p.id))
}

/** Uma foto que muda de evento ou sai da lista deixa de estar escolhida no evento antigo. */
function dropFromSelections(lib: PhotoLibrary, gone: (p: { id: string; eventId: string | null }) => boolean): PhotoLibrary {
  const current = new Map(lib.photos.map((p) => [p.id, p.eventId]))
  const selection: PhotoLibrary['selection'] = {}
  for (const [eventId, sel] of Object.entries(lib.selection)) {
    const chosen = sel.chosen.filter((id) => current.get(id) === eventId && !gone({ id, eventId: current.get(id) ?? null }))
    const cover = sel.cover && chosen.includes(sel.cover) ? sel.cover : null
    selection[eventId] = { ...sel, chosen, cover }
  }
  return { ...lib, selection }
}

/** Contagens para os filtros. */
export function countPhotos(lib: PhotoLibrary, missing: Set<string>) {
  const byEvent: Record<string, number> = {}
  let pending = 0, none = 0, gone = 0
  for (const p of lib.photos) {
    if (missing.has(p.id)) gone++
    if (p.eventId) byEvent[p.eventId] = (byEvent[p.eventId] ?? 0) + 1
    else if (p.suggestedEventId) pending++
    else none++
  }
  return { total: lib.photos.length, pending, none, missing: gone, byEvent }
}

/** Fotos marcadas num evento. */
export const eventPhotos = (lib: PhotoLibrary, eventId: string) => lib.photos.filter((p) => p.eventId === eventId)

/** Escolha do admin para um evento (deixa de ser automática). */
export function setSelection(lib: PhotoLibrary, eventId: string, sel: Partial<EventSelection>): PhotoLibrary {
  const cur = lib.selection[eventId] ?? { chosen: [] }
  const next: EventSelection = { ...cur, ...sel, auto: false }
  if (next.cover && !next.chosen.includes(next.cover)) next.cover = next.chosen[0] ?? null
  if (!next.cover) next.cover = next.chosen[0] ?? null
  return { ...lib, selection: { ...lib.selection, [eventId]: next } }
}

/**
 * Pré-seleção automática do nível 1 nos eventos em que o admin ainda não mexeu: as melhores
 * fotos e, se o evento tiver vídeos analisados, o(s) melhor(es) vídeo(s) com nota suficiente.
 * Fica tudo pela ordem do evento. Devolve a mesma biblioteca se nada mudar.
 */
export function autoSelect(lib: PhotoLibrary, eventIds: string[]): PhotoLibrary {
  let selection = lib.selection
  for (const id of eventIds) {
    const cur = selection[id]
    if (cur && cur.auto === false) continue
    const all = eventPhotos(lib, id)
    const photos = all.filter((p) => !isVideo(p))
    const videos = all.filter((p) => isVideo(p) && videoScore(p) !== null)
    if (!photos.some((p) => p.analysis) && !videos.length) continue
    const r = photos.some((p) => p.analysis)
      ? preselect(photos, scoreEvent(photos, lib.settings.maxCandidates), lib.settings.maxPerEvent)
      : { chosen: [], cover: null }
    const bestVideos = videos
      .map((p) => ({ p, s: videoScore(p)! }))
      .filter((x) => x.s >= MIN_AUTO_VIDEO_SCORE)
      .sort((a, b) => b.s - a.s)
      .slice(0, maxVideos(lib))
      .map((x) => x.p)
    const byId = new Map(all.map((p) => [p.id, p]))
    const chosen = [...r.chosen.map((x) => byId.get(x)!), ...bestVideos].sort(byEventOrder).map((p) => p.id)
    const cover = r.cover ?? chosen[0] ?? null
    if (cur && cur.chosen.join() === chosen.join() && cur.cover === cover) continue
    selection = { ...selection, [id]: { ...cur, chosen, cover, auto: true } }
  }
  return selection === lib.selection ? lib : { ...lib, selection }
}

/** Ordem do evento: data/hora e, sem hora (WhatsApp), o nome do ficheiro. */
const byEventOrder = (a: PhotoEntry, b: PhotoEntry) => (a.takenAt ?? '').localeCompare(b.takenAt ?? '') || a.name.localeCompare(b.name, 'pt', { numeric: true })
