import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as RMouseEvent } from 'react'
import type { Club } from '../../../shared/types'
import { isVideo, type ClubEvent, type PhotoEntry } from '../../../shared/photos/types'
import { formatEventDate } from '../../../shared/photos/dates'
import { confirmSuggestions, countPhotos, markPhotos, removePhotos } from '../../../shared/photos/library'
import { errorMessage } from '../errors'
import { usePendingThumbs } from './thumbs'
import { Thumb } from './Thumb'
import type { ImportResult } from './usePhotoLibrary'
import type { PhotosState } from './usePhotos'
import { ReviewView } from './ReviewView'

type Filter = { kind: 'todas' } | { kind: 'por-confirmar' } | { kind: 'sem-evento' } | { kind: 'em-falta' } | { kind: 'evento'; id: string }

type Props = { club: Club; photos: PhotosState }

/** Fotos dos eventos: importar, marcar o evento de cada foto (com sugestão pela data). */
export function PhotosScreen({ club, photos }: Props) {
  const { events, eventsError, library, missing, error, scan, update, importPaths } = photos
  const [filter, setFilter] = useState<Filter>({ kind: 'todas' })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [notice, setNotice] = useState<string | null>(null)
  const [mode, setMode] = useState<'marcar' | 'escolher'>('marcar')
  const pendingThumbs = usePendingThumbs()

  const eventById = useMemo(() => new Map((events ?? []).map((e) => [e.id, e])), [events])
  const counts = useMemo(() => (library ? countPhotos(library, missing) : null), [library, missing])

  // Fotos visíveis com o filtro, pela data (as sem data no fim) e pelo nome.
  const visible = useMemo(() => {
    if (!library) return []
    const f = filter
    const list = library.photos.filter((p) =>
      f.kind === 'todas' ? true
        : f.kind === 'por-confirmar' ? !p.eventId && !!p.suggestedEventId
          : f.kind === 'sem-evento' ? !p.eventId && !p.suggestedEventId
            : f.kind === 'em-falta' ? missing.has(p.id)
              : p.eventId === f.id)
    return list.sort((a, b) => (a.takenAt ?? '9') < (b.takenAt ?? '9') ? -1 : (a.takenAt ?? '9') > (b.takenAt ?? '9') ? 1 : a.name.localeCompare(b.name, 'pt'))
  }, [library, filter, missing])

  // A seleção só fica com fotos visíveis quando o filtro muda.
  useEffect(() => {
    setSelected((s) => {
      const ids = new Set(visible.map((p) => p.id))
      const n = new Set([...s].filter((id) => ids.has(id)))
      return n.size === s.size ? s : n
    })
  }, [visible])

  const doImport = async (kind: 'files' | 'folders') => {
    setNotice(null)
    const paths = kind === 'files' ? await window.api.photos.pickFiles() : await window.api.photos.pickFolders()
    if (!paths.length) return
    try {
      const r = await importPaths(paths)
      if (r) setNotice(importMessage(r))
    } catch (e) {
      setNotice(`Erro ao importar: ${errorMessage(e)}`)
    }
  }

  const sel = [...selected]
  const selPending = library ? library.photos.filter((p) => selected.has(p.id) && !p.eventId && p.suggestedEventId).length : 0

  if (eventsError) return <section className="panel"><p className="alert error">{eventsError}</p></section>
  if (!library || !events || !counts) return <section className="panel"><p className="muted">A carregar as fotos e os eventos…</p></section>

  const modes = (
    <div className="modes" role="tablist">
      <button type="button" role="tab" aria-selected={mode === 'marcar'} className={`mode ${mode === 'marcar' ? 'active' : ''}`} onClick={() => setMode('marcar')}>1. Marcar eventos</button>
      <button type="button" role="tab" aria-selected={mode === 'escolher'} className={`mode ${mode === 'escolher' ? 'active' : ''}`} onClick={() => setMode('escolher')}>2. Escolher para o vídeo</button>
    </div>
  )

  if (mode === 'escolher') {
    return (
      <>
        {modes}
        <ReviewView library={library} events={events} missing={missing} timeZone={club.timeZone} update={update} />
      </>
    )
  }

  return (
    <>
    {modes}
    <div className="photos">
      <aside className="panel photos-side">
        <h2>Fotos</h2>
        <FilterItem label="Todas" n={counts.total} active={filter.kind === 'todas'} onClick={() => setFilter({ kind: 'todas' })} />
        <FilterItem label="Por confirmar" n={counts.pending} active={filter.kind === 'por-confirmar'} onClick={() => setFilter({ kind: 'por-confirmar' })} tone="pending" />
        <FilterItem label="Sem evento" n={counts.none} active={filter.kind === 'sem-evento'} onClick={() => setFilter({ kind: 'sem-evento' })} />
        {counts.missing > 0 && <FilterItem label="Em falta" n={counts.missing} active={filter.kind === 'em-falta'} onClick={() => setFilter({ kind: 'em-falta' })} tone="danger" />}
        <h2 className="side-h">Eventos da época</h2>
        {events.length === 0 && <p className="muted small">Não há eventos nesta época.</p>}
        {events.map((e) => (
          <FilterItem
            key={e.id}
            label={e.title}
            sub={formatEventDate(e, club.timeZone)}
            n={counts.byEvent[e.id] ?? 0}
            active={filter.kind === 'evento' && filter.id === e.id}
            onClick={() => setFilter({ kind: 'evento', id: e.id })}
          />
        ))}
      </aside>

      <section className="panel photos-main">
        <div className="row between">
          <div className="row">
            <button type="button" className="btn primary" onClick={() => void doImport('folders')} disabled={!!scan}>Importar pasta…</button>
            <button type="button" className="btn secondary" onClick={() => void doImport('files')} disabled={!!scan}>Importar ficheiros…</button>
            {counts.pending > 0 && (
              <button type="button" className="btn ghost" onClick={() => update((l) => confirmSuggestions(l, l.photos.map((p) => p.id)))}>
                Confirmar as {counts.pending} sugestões
              </button>
            )}
          </div>
          <span className="muted small">
            {scan ? `A ler ${scan.done} de ${scan.total}…` : pendingThumbs > 0 ? `A preparar miniaturas… (${pendingThumbs})` : countLabel(visible)}
          </span>
        </div>
        {notice && <p className="alert warn small">{notice}</p>}
        {error && <p className="alert error small">{error}</p>}
        <p className="muted small hint">
          As fotos e os vídeos ficam no computador: a app guarda só onde estão. Só entram no vídeo os que têm evento confirmado.
          Clica para escolher, Ctrl/Shift+clique para várias, ou arrasta à volta. Ctrl+A escolhe todas as visíveis.
        </p>

        <div className={`photo-actions ${selected.size ? 'on' : ''}`}>
          <strong>{selected.size} {selected.size === 1 ? 'escolhida' : 'escolhidas'}</strong>
          <select
            value=""
            disabled={!selected.size}
            onChange={(e) => { if (e.target.value) { update((l) => markPhotos(l, sel, e.target.value)); setSelected(new Set()) } }}
          >
            <option value="">Marcar como…</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.title} · {formatEventDate(e, club.timeZone)}</option>)}
          </select>
          <button type="button" className="btn secondary small" disabled={!selPending} onClick={() => { update((l) => confirmSuggestions(l, sel)); setSelected(new Set()) }}>
            Confirmar sugestão{selPending ? ` (${selPending})` : ''}
          </button>
          <button type="button" className="btn ghost small" disabled={!selected.size} onClick={() => { update((l) => markPhotos(l, sel, null)); setSelected(new Set()) }}>
            Tirar evento
          </button>
          <button
            type="button"
            className="btn ghost small danger-text"
            disabled={!selected.size}
            onClick={() => { update((l) => removePhotos(l, sel)); setSelected(new Set()) }}
            title="Tira da lista; o ficheiro no computador não é apagado"
          >
            Remover da lista
          </button>
          {selected.size > 0 && <button type="button" className="link small" onClick={() => setSelected(new Set())}>Limpar</button>}
        </div>

        {library.photos.length === 0 ? (
          <div className="photos-empty">
            <p><strong>Ainda não há fotos nem vídeos desta época.</strong></p>
            <p className="muted">Importa as pastas com as fotos e os vídeos dos eventos. A app sugere o evento de cada um pela data (da câmara ou do nome do ficheiro, como no WhatsApp).</p>
          </div>
        ) : (
          <PhotoGrid photos={visible} selected={selected} setSelected={setSelected} missing={missing} eventById={eventById} />
        )}
      </section>
    </div>
    </>
  )
}

/** "120 fotos · 8 vídeos" */
function countLabel(list: PhotoEntry[]): string {
  const v = list.filter((p) => isVideo(p)).length
  const f = list.length - v
  const parts = [`${f} ${f === 1 ? 'foto' : 'fotos'}`]
  if (v) parts.push(`${v} ${v === 1 ? 'vídeo' : 'vídeos'}`)
  return parts.join(' · ')
}

function importMessage(r: ImportResult): string {
  const parts = [`${r.added} ${r.added === 1 ? 'ficheiro novo' : 'ficheiros novos'}`]
  if (r.relinked) parts.push(`${r.relinked} ${r.relinked === 1 ? 'reencontrada' : 'reencontradas'} noutro sítio`)
  if (r.duplicates) parts.push(`${r.duplicates} já estavam na lista`)
  return parts.join(' · ') + '.'
}

function FilterItem({ label, sub, n, active, onClick, tone }: { label: string; sub?: string; n: number; active: boolean; onClick: () => void; tone?: 'pending' | 'danger' }) {
  return (
    <button type="button" className={`filter ${active ? 'active' : ''} ${tone ?? ''}`} onClick={onClick}>
      <span className="filter-label">
        {label}
        {sub && <span className="filter-sub">{sub}</span>}
      </span>
      <span className="filter-n">{n}</span>
    </button>
  )
}

// ── Grelha com seleção múltipla ──────────────────────────────────────────────

type GridProps = {
  photos: PhotoEntry[]
  selected: Set<string>
  setSelected: (s: Set<string>) => void
  missing: Set<string>
  eventById: Map<string, ClubEvent>
}

function PhotoGrid({ photos, selected, setSelected, missing, eventById }: GridProps) {
  const gridRef = useRef<HTMLDivElement>(null)
  const tiles = useRef(new Map<string, HTMLElement>())
  const anchor = useRef<string | null>(null)
  const drag = useRef<{ x: number; y: number; base: Set<string>; moved: boolean; id: string | null; additive: boolean } | null>(null)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)

  const register = useCallback((id: string, el: HTMLElement | null) => {
    if (el) tiles.current.set(id, el)
    else tiles.current.delete(id)
  }, [])

  // Ctrl+A e Esc.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); setSelected(new Set(photos.map((p) => p.id))) }
      if (e.key === 'Escape') setSelected(new Set())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [photos, setSelected])

  const onMouseDown = (e: RMouseEvent) => {
    if (e.button !== 0) return
    const tile = (e.target as HTMLElement).closest<HTMLElement>('[data-photo]')
    drag.current = { x: e.clientX, y: e.clientY, base: e.ctrlKey || e.metaKey || e.shiftKey ? new Set(selected) : new Set(), moved: false, id: tile?.dataset.photo ?? null, additive: e.ctrlKey || e.metaKey || e.shiftKey }
    e.preventDefault()
  }

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = drag.current
      if (!d) return
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return
      d.moved = true
      const r = { left: Math.min(d.x, e.clientX), top: Math.min(d.y, e.clientY), right: Math.max(d.x, e.clientX), bottom: Math.max(d.y, e.clientY) }
      const grid = gridRef.current!.getBoundingClientRect()
      setBox({ x: r.left - grid.left, y: r.top - grid.top + gridRef.current!.scrollTop, w: r.right - r.left, h: r.bottom - r.top })
      const next = new Set(d.base)
      for (const [id, el] of tiles.current) {
        const b = el.getBoundingClientRect()
        if (b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom) next.add(id)
      }
      setSelected(next)
      // Deslizar a grelha quando se arrasta junto às bordas.
      const g = gridRef.current!
      const gb = g.getBoundingClientRect()
      if (e.clientY > gb.bottom - 30) g.scrollTop += 20
      if (e.clientY < gb.top + 30) g.scrollTop -= 20
    }
    const onUp = (e: MouseEvent) => {
      const d = drag.current
      drag.current = null
      setBox(null)
      if (!d || d.moved) return
      // Clique simples.
      const id = d.id
      if (!id) { if (!d.additive) setSelected(new Set()); return }
      if (e.shiftKey && anchor.current) {
        const ids = photos.map((p) => p.id)
        const a = ids.indexOf(anchor.current), b = ids.indexOf(id)
        if (a >= 0 && b >= 0) {
          const next = new Set(selected)
          for (const x of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(x)
          setSelected(next)
          return
        }
      }
      if (e.ctrlKey || e.metaKey) {
        const next = new Set(selected)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        setSelected(next)
      } else {
        setSelected(selected.size === 1 && selected.has(id) ? new Set() : new Set([id]))
      }
      anchor.current = id
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp) }
  }, [photos, selected, setSelected])

  return (
    <div className="photo-grid" ref={gridRef} onMouseDown={onMouseDown}>
      {photos.map((p) => (
        <Tile
          key={p.id}
          photo={p}
          selected={selected.has(p.id)}
          missing={missing.has(p.id)}
          event={p.eventId ? eventById.get(p.eventId) : undefined}
          suggested={!p.eventId && p.suggestedEventId ? eventById.get(p.suggestedEventId) : undefined}
          register={register}
        />
      ))}
      {box && <div className="marquee" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
    </div>
  )
}

type TileProps = {
  photo: PhotoEntry
  selected: boolean
  missing: boolean
  event?: ClubEvent
  suggested?: ClubEvent
  register: (id: string, el: HTMLElement | null) => void
}

const Tile = memo(function Tile({ photo, selected, missing, event, suggested, register }: TileProps) {
  return (
    <div
      ref={(el) => register(photo.id, el)}
      data-photo={photo.id}
      className={`tile ${selected ? 'selected' : ''} ${suggested ? 'suggested' : ''} ${event ? 'marked' : ''} ${missing ? 'gone' : ''}`}
      title={`${photo.name}${photo.takenAt ? `\n${photo.takenAt.replace('T', ' ')} (${photo.dateSource === 'exif' ? 'data da câmara' : 'data no nome'})` : '\nSem data'}\n${photo.path}`}
    >
      <Thumb photo={photo} missing={missing} />
      {event && <span className="tile-tag">{event.title}</span>}
      {suggested && <span className="tile-tag sug">{suggested.title}?</span>}
      {selected && <span className="tile-check">✓</span>}
    </div>
  )
})
