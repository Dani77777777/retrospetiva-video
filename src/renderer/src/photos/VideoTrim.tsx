import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import type { PhotoEntry, VideoClip } from '../../../shared/photos/types'
import { bestWindow, CLIP, CLIP_LENGTHS, clampClip, formatSeconds, resolveClip, scoreSamples } from '../../../shared/photos/video'
import { photoUrl } from './thumbs'

const STRIP = 16

/** Imagens da linha do tempo (pedidas ao processo principal uma vez por vídeo). */
const strips = new Map<string, Promise<string[]>>()
function useFilmstrip(p: PhotoEntry) {
  const [urls, setUrls] = useState<string[] | null>(null)
  useEffect(() => {
    let cancelled = false
    const key = `${p.id}-${p.mtimeMs}`
    let job = strips.get(key)
    if (!job) {
      job = window.api.videos.filmstrip(p.id, STRIP).then((list) => list.map((b) => (b.length ? URL.createObjectURL(new Blob([b as BlobPart], { type: 'image/jpeg' })) : '')))
      job.catch(() => strips.delete(key))
      strips.set(key, job)
    }
    job.then((u) => !cancelled && setUrls(u)).catch(() => !cancelled && setUrls([]))
    return () => { cancelled = true }
  }, [p.id, p.mtimeMs])
  return urls
}

/**
 * Escolher o trecho de um vídeo: o vídeo original a tocar (se o computador o conseguir
 * mostrar), a linha do tempo com imagens e a curva da análise (onde o vídeo está melhor),
 * a janela do trecho para arrastar, a duração e o som.
 */
export function VideoTrim({ photo, onSave, onClose }: { photo: PhotoEntry; onSave: (c: VideoClip) => void; onClose: () => void }) {
  const total = photo.video?.duration ?? 0
  const initial = resolveClip(photo) ?? { start: 0, duration: Math.min(CLIP.default, total), sound: false }
  const [clip, setClip] = useState<VideoClip>(initial)
  const [playing, setPlaying] = useState(false)
  const [canPlay, setCanPlay] = useState<boolean | null>(null)
  const [now, setNow] = useState(clip.start)
  const videoRef = useRef<HTMLVideoElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; start: number } | null>(null)
  const strip = useFilmstrip(photo)
  const hasAudio = !!photo.video?.hasAudio

  const samples = useMemo(() => (photo.videoAnalysis?.mtimeMs === photo.mtimeMs ? photo.videoAnalysis.samples : []), [photo])
  const faces = photo.videoAnalysis?.mtimeMs === photo.mtimeMs ? photo.videoAnalysis.faces : undefined
  const curve = useMemo(() => {
    if (samples.length < 2 || !total) return null
    const q = scoreSamples(samples, faces)
    return samples.map((s, i) => `${((s[0] / total) * 100).toFixed(2)},${(100 - q[i] * 90).toFixed(1)}`).join(' ')
  }, [samples, total, faces])
  const best = useMemo(() => (samples.length ? bestWindow(samples, total, clip.duration, faces) : null), [samples, total, clip.duration, faces])

  const set = (c: Partial<VideoClip>) => setClip((cur) => clampClip({ ...cur, ...c }, total))
  const lengths = CLIP_LENGTHS.filter((l) => l < total)
  if (total <= CLIP.max && !lengths.includes(Math.floor(total * 10) / 10)) lengths.push(Math.floor(total * 10) / 10)
  if (!lengths.includes(clip.duration)) lengths.push(clip.duration)
  lengths.sort((a, b) => a - b)

  // Tocar só o trecho (e repetir).
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const onTime = () => {
      setNow(v.currentTime)
      if (v.currentTime >= clip.start + clip.duration || v.currentTime < clip.start - 0.3) v.currentTime = clip.start
    }
    v.addEventListener('timeupdate', onTime)
    return () => v.removeEventListener('timeupdate', onTime)
  }, [clip.start, clip.duration])
  useEffect(() => {
    const v = videoRef.current
    if (v && canPlay && !playing) v.currentTime = clip.start
  }, [clip.start, canPlay, playing])
  useEffect(() => { if (videoRef.current) videoRef.current.muted = !clip.sound }, [clip.sound])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const toggle = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) { if (v.currentTime < clip.start || v.currentTime >= clip.start + clip.duration) v.currentTime = clip.start; void v.play(); setPlaying(true) } else { v.pause(); setPlaying(false) }
  }

  const timeAt = (clientX: number) => {
    const r = stripRef.current!.getBoundingClientRect()
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * total
  }
  const onDown = (e: RPointerEvent) => {
    const t = timeAt(e.clientX)
    const inside = t >= clip.start && t <= clip.start + clip.duration
    // Clique fora da janela: centra o trecho aí. Dentro: arrasta-o.
    if (!inside) set({ start: t - clip.duration / 2 })
    drag.current = { x: e.clientX, start: inside ? clip.start : Math.max(0, Math.min(total - clip.duration, t - clip.duration / 2)) }
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  const onMove = (e: RPointerEvent) => {
    const d = drag.current
    if (!d) return
    const r = stripRef.current!.getBoundingClientRect()
    set({ start: d.start + ((e.clientX - d.x) / r.width) * total })
  }
  const onUp = () => { drag.current = null }

  const pct = (t: number) => `${(t / Math.max(0.001, total)) * 100}%`

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal panel trim">
        <div className="row between">
          <h3 style={{ margin: 0 }}>Trecho do vídeo</h3>
          <span className="muted small" title={photo.path}>{photo.name} · {formatSeconds(total)}</span>
        </div>

        <div className="trim-player">
          {canPlay !== false ? (
            <video
              ref={videoRef}
              src={photoUrl(photo.id)}
              preload="auto"
              playsInline
              muted={!clip.sound}
              onLoadedMetadata={(e) => { setCanPlay(true); e.currentTarget.currentTime = clip.start }}
              onError={() => setCanPlay(false)}
              onClick={toggle}
            />
          ) : (
            <div className="trim-noplay">
              {strip?.[Math.min(STRIP - 1, Math.floor((clip.start / total) * STRIP))] && <img src={strip[Math.min(STRIP - 1, Math.floor((clip.start / total) * STRIP))]} alt="" />}
              <p className="small">Este computador não consegue mostrar este vídeo aqui. Escolhe o trecho pelas imagens em baixo: no vídeo final fica igual.</p>
            </div>
          )}
        </div>

        <div className="row between trim-controls">
          <button type="button" className="btn secondary small" onClick={toggle} disabled={!canPlay}>{playing ? '❚❚ Pausa' : '▶ Ver o trecho'}</button>
          <span className="small"><strong>{formatSeconds(clip.start)}–{formatSeconds(clip.start + clip.duration)}</strong> <span className="muted">({clip.duration.toLocaleString('pt-PT')} s)</span></span>
        </div>

        <div className="trim-strip" ref={stripRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="trim-frames">
            {(strip ?? Array.from({ length: STRIP }, () => '')).map((u, i) => (u ? <img key={i} src={u} alt="" draggable={false} /> : <span key={i} />))}
          </div>
          {curve && (
            <svg className="trim-curve" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <polyline points={curve} fill="none" stroke="#fbbf24" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
            </svg>
          )}
          {best && <div className="trim-best" style={{ left: pct(best.start), width: pct(best.duration) }} title="Melhor momento (análise)" />}
          <div className="trim-window" style={{ left: pct(clip.start), width: pct(clip.duration) }} />
          {canPlay && <div className="trim-head" style={{ left: pct(now) }} />}
        </div>
        <p className="muted small hint">Arrasta a janela amarela, ou clica onde queres o trecho. {curve ? 'A linha mostra onde o vídeo está melhor: pessoas, nitidez, luz e movimento.' : ''}</p>

        <div className="trim-options">
          <label className="setting">Duração
            <select value={clip.duration} onChange={(e) => set({ duration: Number(e.target.value) })}>
              {lengths.map((l) => <option key={l} value={l}>{l.toLocaleString('pt-PT')} s{l === Math.floor(total * 10) / 10 ? ' (inteiro)' : ''}</option>)}
            </select>
          </label>
          <label className={`check ${hasAudio ? '' : 'disabled'}`} title={hasAudio ? '' : 'Este vídeo não tem som'}>
            <input type="checkbox" checked={clip.sound && hasAudio} disabled={!hasAudio} onChange={(e) => set({ sound: e.target.checked })} />
            Com o som do vídeo <span className="muted small">(a música baixa durante o trecho)</span>
          </label>
          {best && (
            <button type="button" className="btn ghost small" onClick={() => set({ start: best.start })}>Ir para o melhor momento</button>
          )}
        </div>

        <div className="row end">
          {photo.clip?.manual && (
            <button type="button" className="btn ghost" onClick={() => onSave({ start: 0, duration: clip.duration, sound: clip.sound })} title="Volta a seguir o melhor momento da análise">Escolha automática</button>
          )}
          <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn primary" onClick={() => onSave({ ...clip, manual: true })}>Usar este trecho</button>
        </div>
      </div>
    </div>
  )
}
