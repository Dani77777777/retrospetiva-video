import { useEffect, useMemo, useState } from 'react'
import { Player } from '@remotion/player'
import type { Club } from '../../../shared/types'
import type { Retro } from '../../../shared/highlights'
import { SCENES, scenesWithData, type SceneId } from '../../../shared/scenes'
import { demoRetro } from '../../../shared/demo'
import { Retrospetiva } from '../../../remotion/Retrospetiva'
import { FPS, SIZES, type VideoProps } from '../../../remotion/props'
import { formatDuration, MIN_SECONDS, planForProps } from '../../../remotion/timeline'
import { defaultSeason, loadPhotos, loadRetro, loadSeasons, type Season } from '../data'
import { errorMessage } from '../errors'
import type { Source } from '../App'
import { MusicPanel } from './MusicPanel'
import { useMusic } from '../music'
import { ExportPanel } from './ExportPanel'
import { BoardPanel } from './BoardPanel'
import { boardMedia } from '../../../shared/board'
import { useBoard } from '../photos/useBoard'
import { PhotosScreen } from '../photos/PhotosScreen'
import { usePhotos } from '../photos/usePhotos'
import { useVideoPhotos } from '../photos/useVideoPhotos'
import { useVideoClips } from '../photos/useVideoClips'
import { formatEventDate } from '../../../shared/photos/dates'
import { isVideo, type PhotoEntry } from '../../../shared/photos/types'
import type { OurYear, OurYearPhoto } from '../../../remotion/props'

type Props = {
  club: Club
  source: Source
  onChangeClub: () => void
  onSignOut: () => void
}

type Loaded = { retro: Retro; photos: Record<string, string> }

// Interruptores das cenas e "Esconder fotos", lembrados neste computador.
const PREFS_KEY = 'retro-video-prefs'
/** Versões do vídeo que se podem exportar. */
type Version = 'landscape' | 'portrait' | 'short'
const VERSIONS: { id: Version; label: string; hint: string }[] = [
  { id: 'landscape', label: 'Horizontal', hint: 'TV e projetor · 16:9' },
  { id: 'portrait', label: 'Vertical', hint: 'Reels e stories · 9:16' },
  { id: 'short', label: 'Vertical curto', hint: 'Estado do WhatsApp · até 60 s' },
]
type Prefs = { off: SceneId[]; hidePhotos: boolean; volume: number; sync: boolean; version: Version }
function readPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}')
    const volume = typeof p.volume === 'number' && p.volume >= 0 && p.volume <= 1 ? p.volume : 0.8
    const version: Version = VERSIONS.some((v) => v.id === p.version) ? p.version : 'landscape'
    return { off: Array.isArray(p.off) ? p.off : [], hidePhotos: !!p.hidePhotos, volume, sync: p.sync !== false, version }
  } catch {
    return { off: [], hidePhotos: false, volume: 0.8, sync: true, version: 'landscape' }
  }
}

export function MainScreen({ club, source, onChangeClub, onSignOut }: Props) {
  const [seasons, setSeasons] = useState<Season[] | null>(null)
  const [year, setYear] = useState<number | null>(null)
  const [data, setData] = useState<Loaded | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [prefs, setPrefs] = useState<Prefs>(readPrefs)
  const { music, change: setMusic, loading: musicLoading, missing: missingMusic, error: musicError } = useMusic(club.id)
  const [exporting, setExporting] = useState(false)
  const [tab, setTab] = useState<'video' | 'fotos'>('video')

  useEffect(() => { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)) }, [prefs])

  // Épocas disponíveis.
  useEffect(() => {
    let cancelled = false
    setError(null)
    setSeasons(null)
    const run = async () => {
      if (source.kind === 'demo') {
        const y = new Date().getFullYear()
        return [{ year: y, closed: false }, { year: y - 1, closed: true }]
      }
      return loadSeasons(source.sb)
    }
    run()
      .then((list) => {
        if (cancelled) return
        setSeasons(list)
        setYear(defaultSeason(list))
      })
      .catch((e) => { if (!cancelled) { setSeasons([]); setError(errorMessage(e)) } })
    return () => { cancelled = true }
  }, [source, reloadKey])

  // Dados da época escolhida + fotos.
  useEffect(() => {
    if (year === null || !seasons) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setData(null)
    const run = async (): Promise<Loaded> => {
      if (source.kind === 'demo') {
        return { retro: demoRetro(year, seasons.find((s) => s.year === year)?.closed ?? true), photos: {} }
      }
      const retro = await loadRetro(source.sb, year)
      const photos = await loadPhotos(retro)
      return { retro, photos }
    }
    run()
      .then((d) => { if (!cancelled) setData(d) })
      .catch((e) => { if (!cancelled) setError(errorMessage(e)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [year, seasons, source])

  // Fotos dos eventos (cena "O nosso ano"): as escolhidas de cada evento, pela ordem do calendário.
  const photos = usePhotos(club, source, data?.retro ?? null)
  const chosenByEvent = useMemo(() => {
    const lib = photos.library
    if (!lib || !photos.events) return []
    const byId = new Map(lib.photos.map((p) => [p.id, p]))
    return photos.events.map((e) => {
      const sel = lib.selection[e.id]
      const list = (sel?.chosen ?? []).map((id) => byId.get(id)).filter((p): p is PhotoEntry => !!p && p.eventId === e.id && !photos.missing.has(p.id))
      return { event: e, photos: list, cover: sel?.cover ?? null, caption: sel?.caption ?? null }
    })
  }, [photos.library, photos.events, photos.missing])
  const allChosen = useMemo(() => chosenByEvent.flatMap((x) => x.photos.filter((p) => !isVideo(p))), [chosenByEvent])
  const allVideos = useMemo(() => chosenByEvent.flatMap((x) => x.photos.filter((p) => isVideo(p))), [chosenByEvent])
  const prepared = useVideoPhotos(allChosen)
  const clips = useVideoClips(allVideos)
  const ourYear: OurYear | null = useMemo(() => {
    const events = chosenByEvent
      .map((x) => {
        // Fotos e trechos de vídeo pela ordem escolhida; só os que já estão preparados.
        const items: { id: string; m: OurYearPhoto }[] = []
        for (const p of x.photos) {
          if (isVideo(p)) {
            const c = clips.ready[p.id]
            if (c) items.push({ id: p.id, m: { kind: 'video', src: c.src, poster: c.poster, aspect: c.aspect, duration: c.clip.duration, sound: c.clip.sound && !!p.video?.hasAudio } })
          } else if (prepared.ready[p.id]) {
            items.push({ id: p.id, m: { src: prepared.ready[p.id].url, aspect: prepared.ready[p.id].aspect } })
          }
        }
        return {
          id: x.event.id, title: x.event.title, date: formatEventDate(x.event, club.timeZone), location: x.event.location, caption: x.caption,
          photos: items.map((i) => i.m),
          cover: Math.max(0, items.findIndex((i) => i.id === x.cover)),
        }
      })
      .filter((e) => e.photos.length)
    return events.length ? { events } : null
  }, [chosenByEvent, prepared.ready, clips.ready, club.timeZone])
  const photosPerEvent = useMemo(() => (ourYear?.events ?? []).map((e) => e.photos.length), [ourYear])

  // Direção do clube: as pessoas do site e a foto de grupo do computador.
  const board = useBoard(source, data?.retro.year ?? null, photos)

  const withData = useMemo(() => (data ? scenesWithData(data.retro.highlights, photosPerEvent, boardMedia(board.board)) : []), [data, photosPerEvent, board.board])
  const enabled = useMemo(() => SCENES.map((s) => s.id).filter((id) => id === 'abertura' || !prefs.off.includes(id)), [prefs.off])

  const videoProps: VideoProps | null = useMemo(() => {
    if (!data) return null
    return {
      club: { nome: club.nome, siteUrl: club.siteUrl, logo: club.logoDataUrl },
      year: data.retro.year,
      provisional: !data.retro.closed,
      highlights: data.retro.highlights,
      photos: { ...data.photos, ...board.avatars },
      hidePhotos: prefs.hidePhotos,
      scenes: enabled,
      music: music.length ? { tracks: music.map((m) => ({ src: m.url, durationInSeconds: m.durationInSeconds, beat: m.beat })), volume: prefs.volume } : null,
      syncToMusic: prefs.sync,
      format: prefs.version === 'landscape' ? 'landscape' : 'portrait',
      cut: prefs.version === 'short' ? 'short' : 'full',
      ourYear,
      board: board.board,
    }
  }, [data, club, enabled, prefs.hidePhotos, prefs.volume, prefs.sync, prefs.version, music, ourYear, board.board, board.avatars])
  // O mesmo plano que o vídeo usa (com os cortes no compasso, se a música estiver sincronizada).
  const plan = useMemo(() => (videoProps ? planForProps(videoProps) : null), [videoProps])

  const fileName = data
    ? `Retrospetiva ${data.retro.year} - ${club.nome}${prefs.version === 'portrait' ? ' (vertical)' : prefs.version === 'short' ? ' (vertical curto)' : ''}${data.retro.closed ? '' : ' (provisória)'}.mp4`
    : 'Retrospetiva.mp4'

  const toggleScene = (id: SceneId) =>
    setPrefs((p) => ({ ...p, off: p.off.includes(id) ? p.off.filter((x) => x !== id) : [...p.off, id] }))

  const photoCount = data ? Object.keys(data.photos).length : 0

  return (
    <div className="app">
      <header className="topbar">
        <img src={club.logoDataUrl} alt="" className="logo-sm" />
        <div className="topbar-title">
          <strong>{club.nome}</strong>
          <span className="muted small">{source.kind === 'demo' ? 'Dados de exemplo' : source.email}</span>
        </div>
        <div className="row">
          <button type="button" className="btn ghost" onClick={onChangeClub} disabled={exporting}>Mudar de clube</button>
          <button type="button" className="btn ghost" onClick={onSignOut} disabled={exporting}>{source.kind === 'demo' ? 'Sair do exemplo' : 'Sair'}</button>
        </div>
      </header>

      <main className="content">
        <section className="panel">
          <h2>Época</h2>
          {seasons === null && <p className="muted">A carregar as épocas…</p>}
          {seasons && seasons.length > 0 && (
            <div className="chips">
              {seasons.map((s) => (
                <button key={s.year} type="button" className={`chip ${s.year === year ? 'active' : ''}`} onClick={() => setYear(s.year)} disabled={exporting}>
                  {s.year}
                  {!s.closed && <span className="chip-note">aberta</span>}
                </button>
              ))}
            </div>
          )}
          {data && !data.retro.closed && (
            <p className="alert warn">
              A época {data.retro.year} ainda está aberta: os dados são os de hoje e o vídeo leva a marca <strong>PROVISÓRIA</strong>.
              O vídeo final faz-se depois de a época fechar, a 1 de janeiro.
            </p>
          )}
          {error && (
            <div className="alert error">
              <p>{error}</p>
              <button type="button" className="btn secondary small" onClick={() => setReloadKey((k) => k + 1)}>Tentar de novo</button>
            </div>
          )}
        </section>

        {loading && <section className="panel"><p className="muted">A carregar os dados da época e as fotos…</p></section>}

        {data && (
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'video'} className={`tab ${tab === 'video' ? 'active' : ''}`} onClick={() => setTab('video')}>Vídeo</button>
            <button type="button" role="tab" aria-selected={tab === 'fotos'} className={`tab ${tab === 'fotos' ? 'active' : ''}`} onClick={() => setTab('fotos')} disabled={exporting}>Fotos dos eventos</button>
          </div>
        )}

        {data && tab === 'fotos' && <PhotosScreen club={club} photos={photos} />}

        {data && videoProps && plan && tab === 'video' && (
          <div className="two-cols">
            <div className="stack">
            <section className="panel">
              <h2>Cenas</h2>
              {prefs.version === 'short' && (
                <p className="alert warn small">A versão curta usa sempre só a Abertura, O clube em números, o Pódio e o Fecho.</p>
              )}
              <ul className="scene-list">
                {SCENES.map((s) => {
                  const has = withData.includes(s.id)
                  const locked = s.id === 'abertura'
                  const on = has && (locked || !prefs.off.includes(s.id))
                  return (
                    <li key={s.id} className={has ? '' : 'off'}>
                      <label className={`switch ${has && !locked ? '' : 'disabled'}`}>
                        <input type="checkbox" checked={on} disabled={!has || locked || exporting} onChange={() => toggleScene(s.id)} />
                        <span className="slider" />
                      </label>
                      <span>
                        <strong>{s.label}</strong>
                        <span className="muted small block">
                          {!has ? 'Sem dados nesta época: não aparece.' : locked ? 'Sempre a primeira cena (marca o clube).' : s.hint}
                        </span>
                      </span>
                    </li>
                  )
                })}
              </ul>
              <label className="check">
                <input type="checkbox" checked={prefs.hidePhotos} disabled={exporting} onChange={(e) => setPrefs((p) => ({ ...p, hidePhotos: e.target.checked }))} />
                Esconder fotos (mostra as iniciais)
              </label>
              <p className="muted small">
                {source.kind === 'demo' ? 'Dados inventados, sem fotos.' : `${photoCount} ${photoCount === 1 ? 'foto descarregada' : 'fotos descarregadas'}.`}
              </p>
            </section>
            <BoardPanel board={board} disabled={exporting} />
            <MusicPanel
              music={music}
              volume={prefs.volume}
              totalFrames={plan.totalFrames}
              disabled={exporting}
              loading={musicLoading}
              missingFiles={missingMusic}
              savedError={musicError}
              onChange={setMusic}
              onVolume={(v) => setPrefs((p) => ({ ...p, volume: v }))}
              sync={prefs.sync}
              onSync={(v) => setPrefs((p) => ({ ...p, sync: v }))}
            />
            </div>
            <section className="panel">
              <div className="row between">
                <h2>Pré-visualização</h2>
                <span className="duration">{formatDuration(plan.totalFrames)}</span>
              </div>
              <div className="versions" role="radiogroup" aria-label="Versão do vídeo">
                {VERSIONS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    role="radio"
                    aria-checked={prefs.version === v.id}
                    className={`version ${prefs.version === v.id ? 'active' : ''}`}
                    disabled={exporting}
                    onClick={() => setPrefs((p) => ({ ...p, version: v.id }))}
                  >
                    <span className={`shape ${v.id === 'landscape' ? 'wide' : 'tall'}`} />
                    <strong>{v.label}</strong>
                    <span className="small">{v.hint}</span>
                  </button>
                ))}
              </div>
              <div className={`player-wrap ${prefs.version === 'landscape' ? '' : 'portrait'}`}>
                <Player
                  component={Retrospetiva}
                  inputProps={videoProps}
                  durationInFrames={Math.max(1, plan.totalFrames)}
                  fps={FPS}
                  compositionWidth={SIZES[videoProps.format ?? 'landscape'].width}
                  compositionHeight={SIZES[videoProps.format ?? 'landscape'].height}
                  style={prefs.version === 'landscape' ? { width: '100%', aspectRatio: '16 / 9' } : { height: '68vh', aspectRatio: '9 / 16' }}
                  controls
                  showVolumeControls={false}
                  doubleClickToFullscreen
                  acknowledgeRemotionLicense
                />
              </div>
              {plan.short && plan.cut === 'full' && (
                <p className="alert warn">
                  Com estas cenas o vídeo dura {formatDuration(plan.totalFrames)}, menos de {(plan.maxSeconds === 300 ? 180 : MIN_SECONDS) / 60} minutos: não há dados
                  suficientes para mais (liga mais cenas, se houver).
                </p>
              )}
              {plan.long && (
                <p className="alert warn">
                  Com as fotos e os vídeos escolhidos o vídeo dura {formatDuration(plan.totalFrames)}, mais de {plan.maxSeconds / 60} minutos.
                  Escolhe menos fotos ou trechos de vídeo mais curtos (em Fotos dos eventos → 2. Escolher para o vídeo) ou desliga algumas cenas.
                </p>
              )}
              {prepared.progress && (
                <p className="muted small">A preparar as fotos para o vídeo… {prepared.progress.done} de {prepared.progress.total}</p>
              )}
              {clips.progress && (
                <p className="muted small">
                  A preparar os vídeos… {clips.progress.done + 1} de {clips.progress.total} ({Math.round(clips.progress.fraction * 100)} %)
                  <span className="muted"> · os vídeos 4K demoram um pouco</span>
                </p>
              )}
              {clips.errors.length > 0 && (
                <p className="alert warn small">{clips.errors.length} {clips.errors.length === 1 ? 'vídeo não abriu e fica' : 'vídeos não abriram e ficam'} fora do vídeo: {clips.errors.slice(0, 3).join(' · ')}</p>
              )}
              {prepared.errors.length > 0 && (
                <p className="alert warn small">{prepared.errors.length} {prepared.errors.length === 1 ? 'foto não abriu e fica' : 'fotos não abriram e ficam'} fora do vídeo: {prepared.errors.slice(0, 3).join(' · ')}</p>
              )}
              <div className="export-area">
                <ExportPanel videoProps={videoProps} totalFrames={plan.totalFrames} fileName={fileName} onBusy={setExporting} blocked={prepared.progress ? 'A preparar as fotos…' : clips.progress ? 'A preparar os vídeos…' : board.loading || board.preparing ? 'A preparar a direção…' : musicLoading ? 'A abrir as músicas…' : null} />
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  )
}
