import { useState } from 'react'
import { formatDuration, FPS, MUSIC_FADE_IN_SECONDS, MUSIC_FADE_OUT_SECONDS, musicTooShort } from '../../../remotion/timeline'
import { errorMessage } from '../errors'
import { beatUsable, type BeatInfo } from '../../../shared/beat'
import { analyzeBeat } from '../beat-analysis'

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
  music: Music | null
  volume: number
  totalFrames: number
  disabled?: boolean
  onChange: (m: Music | null) => void
  onVolume: (v: number) => void
  sync: boolean
  onSync: (v: boolean) => void
}

export function MusicPanel({ music, volume, totalFrames, disabled, onChange, onVolume, sync, onSync }: Props) {
  const [busy, setBusy] = useState<false | 'abrir' | 'ritmo'>(false)
  const [error, setError] = useState<string | null>(null)

  const pick = async () => {
    setError(null)
    setBusy('abrir')
    try {
      const f = await window.api.music.pick()
      if (!f) return
      const durationInSeconds = await readDuration(f.url)
      setBusy('ritmo')
      // Se a análise falhar, a música serve na mesma (sem sincronização).
      const beat = await analyzeBeat(f.url).catch(() => null)
      onChange({ ...f, durationInSeconds, beat })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const short = music ? musicTooShort(music.durationInSeconds, totalFrames) : false

  return (
    <section className="panel">
      <h2>Música</h2>
      {!music ? (
        <>
          <p className="muted small">Escolhe um ficheiro MP3 ou M4A do computador. Começa com fade in de {MUSIC_FADE_IN_SECONDS} s.</p>
          <button type="button" className="btn secondary" onClick={pick} disabled={!!busy || disabled}>{busy === 'ritmo' ? 'A ouvir o ritmo…' : busy ? 'A abrir…' : 'Escolher música…'}</button>
        </>
      ) : (
        <>
          <div className="music-file">
            <span className="music-icon">♪</span>
            <span className="music-name" title={music.name}>{music.name}</span>
            <span className="muted small">{secs(music.durationInSeconds)}</span>
          </div>
          <BeatStatus music={music} sync={sync} disabled={!!disabled} onSync={onSync} />
          <label className="volume">
            Volume <strong>{Math.round(volume * 100)}%</strong>
            <input type="range" min={0} max={100} step={5} value={Math.round(volume * 100)} disabled={disabled} onChange={(e) => onVolume(Number(e.target.value) / 100)} />
          </label>
          {short ? (
            <p className="alert warn small">
              A música dura {secs(music.durationInSeconds)} e o vídeo {formatDuration(totalFrames)}: os últimos{' '}
              {secs(totalFrames / FPS - music.durationInSeconds)} ficam sem música.
            </p>
          ) : (
            <p className="muted small">
              A música é mais comprida do que o vídeo ({formatDuration(totalFrames)}): baixa com fade out nos últimos {MUSIC_FADE_OUT_SECONDS} s.
            </p>
          )}
          <div className="row">
            <button type="button" className="btn ghost small" onClick={pick} disabled={!!busy || disabled}>{busy === 'ritmo' ? 'A ouvir o ritmo…' : 'Trocar'}</button>
            <button type="button" className="btn ghost small" disabled={disabled} onClick={() => { void window.api.music.clear(); onChange(null) }}>Tirar a música</button>
          </div>
        </>
      )}
      {error && <p className="alert error">{error}</p>}
    </section>
  )
}

/** BPM detetado e o interruptor "Sincronizar com o ritmo". */
function BeatStatus({ music, sync, disabled, onSync }: { music: Music; sync: boolean; disabled: boolean; onSync: (v: boolean) => void }) {
  const ok = beatUsable(music.beat)
  return (
    <div className="beat">
      <label className={`switch ${ok && !disabled ? '' : 'disabled'}`}>
        <input type="checkbox" checked={ok && sync} disabled={!ok || disabled} onChange={(e) => onSync(e.target.checked)} />
        <span className="slider" />
      </label>
      <span>
        <strong>Sincronizar com o ritmo</strong>
        <span className="muted small block">
          {ok
            ? `♪ ${Math.round(music.beat!.bpm)} BPM: os cortes caem no início dos compassos e as entradas nas batidas.`
            : 'Ritmo não detetado (música sem batida marcada): ficam os tempos normais.'}
        </span>
      </span>
    </div>
  )
}
