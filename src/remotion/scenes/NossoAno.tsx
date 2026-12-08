import { AbsoluteFill, Easing, Img, interpolate, Sequence, useCurrentFrame } from 'remotion'
import { Background, SceneTitle, useBeats, useEnter, useLayout, useVideo } from '../components'
import { OUR_YEAR } from '../timeline'
import type { OurYear, OurYearPhoto } from '../props'
import { BODY, C, DISPLAY } from '../theme'

type Ev = OurYear['events'][number]
type Seg =
  | { kind: 'intro'; from: number; dur: number }
  | { kind: 'card'; ev: Ev; n: number; from: number; dur: number }
  | { kind: 'photo'; ev: Ev; photo: OurYearPhoto; i: number; from: number; dur: number }

/** Cruzamento entre segmentos (fotogramas). */
const XF = 12

/**
 * Cena "O nosso ano": os eventos da época pela ordem do calendário, cada um com um cartão
 * (nome, data, local) e as fotos escolhidas, com zoom lento (Ken Burns). Com a música
 * sincronizada, cada troca cai num início de compasso.
 */
export function NossoAno({ frames }: { frames: number }) {
  const { ourYear } = useVideo()
  const B = useBeats()
  const events = (ourYear?.events ?? []).filter((e) => e.photos.length)

  // Segmentos com a duração base, depois esticados à duração da cena.
  const raw: { kind: Seg['kind']; sec: number; ev?: Ev; photo?: OurYearPhoto; i?: number; n?: number }[] = [{ kind: 'intro', sec: OUR_YEAR.introSeconds }]
  events.forEach((ev, n) => {
    raw.push({ kind: 'card', sec: OUR_YEAR.eventCardSeconds, ev, n })
    ev.photos.forEach((photo, i) => raw.push({ kind: 'photo', sec: OUR_YEAR.photoSeconds, ev, photo, i }))
  })
  const total = raw.reduce((a, r) => a + r.sec, 0)
  const starts: number[] = []
  let acc = 0
  for (const r of raw) {
    const natural = Math.round((acc / total) * frames)
    const min = starts.length ? starts[starts.length - 1] + 30 : 0
    starts.push(starts.length ? B.bar(natural, min, frames - 30) : 0)
    acc += r.sec
  }
  const segs: Seg[] = raw.map((r, k) => {
    const from = starts[k]
    const end = k + 1 < starts.length ? starts[k + 1] : frames
    const dur = end - from + (k + 1 < raw.length ? XF : 0)
    if (r.kind === 'intro') return { kind: 'intro', from, dur }
    if (r.kind === 'card') return { kind: 'card', ev: r.ev!, n: r.n!, from, dur }
    return { kind: 'photo', ev: r.ev!, photo: r.photo!, i: r.i!, from, dur }
  })

  return (
    <AbsoluteFill style={{ background: C.navyDeep }}>
      {segs.map((s, k) => (
        <Sequence key={k} from={s.from} durationInFrames={Math.max(1, s.dur)} name={s.kind === 'intro' ? 'Título' : s.kind === 'card' ? s.ev.title : `${s.ev.title} ${s.i + 1}`}>
          <Fade first={k === 0} dur={s.dur}>
            {s.kind === 'intro' && <Intro />}
            {s.kind === 'card' && <EventCard ev={s.ev} n={s.n} total={events.length} />}
            {s.kind === 'photo' && <Photo ev={s.ev} photo={s.photo} i={s.i} dur={s.dur} />}
          </Fade>
        </Sequence>
      ))}
    </AbsoluteFill>
  )
}

/** Entra com fade (menos o primeiro); a saída é o fade de entrada do seguinte, por cima. */
function Fade({ first, children }: { first: boolean; dur: number; children: React.ReactNode }) {
  const frame = useCurrentFrame()
  const o = first ? 1 : interpolate(frame, [0, XF], [0, 1], { extrapolateRight: 'clamp' })
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>
}

function Intro() {
  const { year } = useVideo()
  return (
    <AbsoluteFill style={{ fontFamily: BODY, color: C.white }}>
      <Background seed="nossoano" glow={1.3} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', padding: 80 }}>
        <SceneTitle kicker="O nosso ano" title={`Os momentos de ${year}`} align="center" />
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

/** Fundo: a própria foto, ampliada e desfocada. */
function Blurred({ src, dim = 0.45 }: { src: string; dim?: number }) {
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Img src={src} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.25)', filter: `blur(40px) brightness(${dim})` }} />
    </AbsoluteFill>
  )
}

function EventCard({ ev, n, total }: { ev: Ev; n: number; total: number }) {
  const { pick } = useLayout()
  const cover = ev.photos[ev.cover] ?? ev.photos[0]
  const kicker = useEnter(4, 18)
  const title = useEnter(10, 14)
  const meta = useEnter(20, 18)
  return (
    <AbsoluteFill style={{ fontFamily: BODY, color: C.white }}>
      <Blurred src={cover.src} dim={0.5} />
      <AbsoluteFill style={{ background: 'radial-gradient(70% 60% at 50% 50%, rgba(11,20,51,0.35), rgba(11,20,51,0.85))' }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: pick('0 160px', '0 70px'), gap: 22 }}>
        <div style={{ fontSize: pick(30, 30), fontWeight: 800, letterSpacing: 8, textTransform: 'uppercase', color: C.gold, opacity: kicker }}>
          {ev.date}
        </div>
        <div style={{
          fontFamily: DISPLAY, fontWeight: 800, fontSize: pick(130, 110), lineHeight: 1, letterSpacing: -3, maxWidth: pick(1600, 940),
          opacity: title, transform: `translateY(${interpolate(title, [0, 1], [40, 0])}px)`, textShadow: '0 10px 50px rgba(0,0,0,0.5)',
        }}>
          {ev.title}
        </div>
        {ev.location && <div style={{ fontSize: pick(40, 38), fontWeight: 700, color: C.muted, opacity: meta }}>{ev.location}</div>}
        {ev.caption && (
          <div style={{ fontSize: pick(38, 36), fontWeight: 600, fontStyle: 'italic', color: C.goldSoft, maxWidth: pick(1300, 900), marginTop: 10, opacity: meta, lineHeight: 1.3 }}>
            “{ev.caption}”
          </div>
        )}
        <div style={{ position: 'absolute', bottom: pick(60, 110), fontSize: 24, fontWeight: 700, color: C.faint, opacity: meta }}>
          {n + 1} / {total}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

function Photo({ ev, photo, i, dur }: { ev: Ev; photo: OurYearPhoto; i: number; dur: number }) {
  const frame = useCurrentFrame()
  const { width, height, portrait, pick } = useLayout()
  const t = interpolate(frame, [0, Math.max(1, dur)], [0, 1], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.sin) })
  // Ken Burns: zoom e deslocação lentos, com a direção a alternar de foto para foto.
  const zoomIn = i % 2 === 0
  const scale = zoomIn ? 1.02 + 0.1 * t : 1.12 - 0.1 * t
  const dir = i % 4 < 2 ? 1 : -1
  const pan = (t - 0.5) * 2 * dir
  const frameAspect = width / height
  // Foto com a mesma forma do vídeo: ecrã inteiro. Outra forma: inteira, sobre o fundo desfocado.
  // (4:3 num ecrã 16:9 também vai a ecrã inteiro: corta só um pouco em cima e em baixo)
  const full = Math.abs(Math.log(photo.aspect / frameAspect)) < 0.3
  const label = useEnter(6, 20)

  let w: number, h: number
  if (full) { w = width; h = height } else {
    const maxW = width * pick(0.86, 0.9), maxH = height * pick(0.82, 0.7)
    w = Math.min(maxW, maxH * photo.aspect)
    h = w / photo.aspect
  }
  return (
    <AbsoluteFill style={{ fontFamily: BODY, color: C.white, overflow: 'hidden' }}>
      {!full && <Blurred src={photo.src} dim={0.6} />}
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{
          width: w, height: h, overflow: 'hidden', borderRadius: full ? 0 : 22,
          boxShadow: full ? undefined : '0 30px 90px rgba(0,0,0,0.55)',
        }}>
          <Img
            src={photo.src}
            style={{
              width: '100%', height: '100%', objectFit: 'cover',
              transform: `scale(${scale}) translate(${pan * (full ? 2.2 : 1.6)}%, ${pan * 0.8 * (portrait ? 1.5 : 1)}%)`,
            }}
          />
        </div>
      </AbsoluteFill>
      {/* etiqueta do evento */}
      <div style={{
        position: 'absolute', left: pick(60, 50), bottom: pick(54, 120), display: 'flex', alignItems: 'center', gap: 14,
        background: 'rgba(11,20,51,0.72)', borderRadius: 999, padding: '12px 26px', opacity: label,
        boxShadow: '0 8px 30px rgba(0,0,0,0.35)', maxWidth: pick(1400, 980),
      }}>
        <span style={{ width: 12, height: 12, borderRadius: 99, background: C.gold, flexShrink: 0 }} />
        <span style={{ fontSize: pick(28, 28), fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ev.title}</span>
        <span style={{ fontSize: pick(24, 24), fontWeight: 600, color: C.muted, whiteSpace: 'nowrap' }}>{ev.date}</span>
      </div>
    </AbsoluteFill>
  )
}
