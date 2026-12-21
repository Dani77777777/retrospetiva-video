import { useRef, useState } from 'react'
import { formatDuration, FPS } from '../../../remotion/timeline'
import { MUSIC_CROSSFADE_SECONDS, MUSIC_FADE_OUT_SECONDS, musicMissing, musicSeconds, placeTracks } from '../../../remotion/music'
import { errorMessage } from '../errors'
import { beatUsable, type BeatInfo } from '../../../shared/beat'
import { analyzeMusic } from '../beat-analysis'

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

const secs = (s: number) => formatDuration(Math.round(s * FPS))

type Props = {
  music: Music[]
  volume: number
  totalFrames: number
  disabled?: boolean
  onChange: (update: (list: Music[]) => Music[]) => void
  onVolume: (v: number) => void
  sync: boolean
  onSync: (v: boolean) => void
}

/** As músicas do vídeo: escolher uma ou várias, pôr por ordem (arrastar ou setas) e tirar. */
export function MusicPanel({ music, volume, totalFrames, disabled, onChange, onVolume, sync, onSync }: Props) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const dragged = useRef<number | null>(null)
  const locked = !!disabled || !!busy

  const add = async () => {
    setError(null)
    setBusy('A abrir…')
    try {
      const files = await window.api.music.pick()
      const failed: string[] = []
      for (const [i, f] of files.entries()) {
        setBusy(files.length > 1 ? `A ouvir o ritmo… ${i + 1} de ${files.length}` : 'A ouvir o ritmo…')
        try {
          const duration = await readDuration(f.url)
          // Se a análise falhar, a música serve na mesma (sem sincronização).
          const { beat, seconds } = await analyzeMusic(f.url).catch(() => ({ beat: null, seconds: duration }))
          onChange((list) => [...list, { ...f, durationInSeconds: seconds, beat }])
        } catch {
          failed.push(f.name)
          void window.api.music.remove(f.url)
        }
      }
      if (failed.length) setError(`Não consegui ler ${failed.join(', ')}. Experimenta outro ficheiro MP3 ou M4A.`)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const move = (from: number, to: number) => onChange((list) => {
    if (to < 0 || to >= list.length || from === to) return list
    const next = [...list]
    next.splice(to, 0, ...next.splice(from, 1))
    return next
  })
  const remove = (m: Music) => {
    void window.api.music.remove(m.url)
    onChange((list) => list.filter((x) => x.url !== m.url))
  }

  const placed = placeTracks(music, totalFrames)
  const missing = musicMissing(music, totalFrames)
  const many = music.length > 1

  return (
    <section className="panel">
      <h2>{many ? 'Músicas' : 'Música'}</h2>
      {music.length === 0 ? (
        <p className="muted small">Escolhe um ou vários ficheiros MP3 ou M4A do computador. Se uma música não chegar para o vídeo todo, junta outras: tocam umas a seguir às outras, pela ordem que quiseres.</p>
      ) : (
        <>
          <ol className="music-list" aria-label="Músicas pela ordem em que tocam">
            {music.map((m, i) => {
              const p = placed[i]
              return (
                <li
                  key={m.url}
                  className={`music-file ${p ? '' : 'unused'} ${over === i ? 'over' : ''}`}
                  draggable={many && !locked}
                  onDragStart={(e) => { dragged.current = i; e.dataTransfer.effectAllowed = 'move' }}
                  onDragOver={(e) => { if (dragged.current !== null) { e.preventDefault(); setOver(i) } }}
                  onDragEnd={() => { dragged.current = null; setOver(null) }}
                  onDrop={(e) => { e.preventDefault(); if (dragged.current !== null) move(dragged.current, i); dragged.current = null; setOver(null) }}
                >
                  <span className="music-icon" aria-hidden>{many ? i + 1 : '♪'}</span>
                  <span className="music-info">
                    <span className="music-name" title={m.name}>{m.name}</span>
                    <span className="muted small">
                      {p ? `${formatDuration(p.from)} – ${formatDuration(p.from + p.frames)}` : 'Não chega a tocar'} · dura {secs(m.durationInSeconds)}
                    </span>
                  </span>
                  <span className="music-actions">
                    {many && (
                      <>
                        <button type="button" className="icon" disabled={locked || i === 0} onClick={() => move(i, i - 1)} aria-label={`Subir ${m.name}`} title="Tocar antes">↑</button>
                        <button type="button" className="icon" disabled={locked || i === music.length - 1} onClick={() => move(i, i + 1)} aria-label={`Descer ${m.name}`} title="Tocar depois">↓</button>
                      </>
                    )}
                    <button type="button" className="icon" disabled={locked} onClick={() => remove(m)} aria-label={`Tirar ${m.name}`} title="Tirar">✕</button>
                  </span>
                </li>
              )
            })}
          </ol>
          {missing > 0 ? (
            <p className="alert warn small">
              {many ? 'As músicas duram' : 'A música dura'} {secs(musicSeconds(music))} e o vídeo {formatDuration(totalFrames)}: faltam {secs(missing)}. Junta outra música ou o fim fica sem som.
            </p>
          ) : (
            <p className="muted small">
              {many ? 'As músicas chegam' : 'A música chega'} para o vídeo todo ({formatDuration(totalFrames)}).
              {placed.length > 1 && ` Passam de uma para a outra misturadas durante ${MUSIC_CROSSFADE_SECONDS} s.`}
              {placed.at(-1)!.fadeOut > 0 && ` No fim, o som baixa nos últimos ${MUSIC_FADE_OUT_SECONDS} s.`}
            </p>
          )}
        </>
      )}
      <button type="button" className={`btn ${missing > 0 ? 'primary' : 'secondary'} small music-add`} onClick={() => void add()} disabled={locked}>
        {busy ?? (music.length ? '+ Juntar música' : 'Escolher música…')}
      </button>
      {music.length > 0 && (
        <>
          <BeatStatus music={music.slice(0, placed.length)} sync={sync} disabled={!!disabled} onSync={onSync} />
          <label className="volume">
            Volume <strong>{Math.round(volume * 100)}%</strong>
            <input type="range" min={0} max={100} step={5} value={Math.round(volume * 100)} disabled={disabled} onChange={(e) => onVolume(Number(e.target.value) / 100)} />
          </label>
        </>
      )}
      {error && <p className="alert error">{error}</p>}
    </section>
  )
}

/** BPM detetado e o interruptor "Sincronizar com o ritmo". */
function BeatStatus({ music, sync, disabled, onSync }: { music: Music[]; sync: boolean; disabled: boolean; onSync: (v: boolean) => void }) {
  const good = music.filter((m) => beatUsable(m.beat))
  const ok = good.length > 0
  const bpm = good.map((m) => Math.round(m.beat!.bpm)).join(', ')
  return (
    <div className="beat">
      <label className={`switch ${ok && !disabled ? '' : 'disabled'}`}>
        <input type="checkbox" checked={ok && sync} disabled={!ok || disabled} onChange={(e) => onSync(e.target.checked)} />
        <span className="slider" />
      </label>
      <span>
        <strong>Sincronizar com o ritmo</strong>
        <span className="muted small block">
          {!ok
            ? 'Ritmo não detetado (música sem batida marcada): ficam os tempos normais.'
            : `♪ ${bpm} BPM: os cortes caem no início dos compassos e as entradas nas batidas.`}
          {ok && good.length < music.length && ` Em ${music.length - good.length} de ${music.length} músicas não há batida marcada: aí ficam os tempos normais.`}
        </span>
      </span>
    </div>
  )
}
