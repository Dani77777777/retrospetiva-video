import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion'
import type { HighlightTopEntry } from '../../shared/highlights'
import { podium } from '../../shared/scenes'
import { Avatar, Confetti, Counter, Name, SceneTitle, SectionPill, Stage, useBeats, useEnter, useLayout, useVideo } from '../components'
import { C, DISPLAY, PODIUM_STYLE } from '../theme'

// [1.º, 2.º, 3.º] deitado / ao alto (no vertical há mais altura e menos largura).
const PEDESTAL_H = { landscape: [280, 205, 155], portrait: [500, 390, 300] }
const AVATAR = { landscape: [220, 180, 175], portrait: [280, 220, 210] }

/**
 * 7. Pódio: revela o 3.º, depois o 2.º, faz uma pausa de suspense e mostra o 1.º.
 * Tempos em fração da cena, para a cena poder esticar ou encolher.
 */
export function Podio({ frames }: { frames: number }) {
  const { highlights, year } = useVideo()
  const top = podium(highlights)
  const frame = useCurrentFrame()
  const n = top.length

  // Momentos de revelação, do último lugar para o 1.º.
  const reveal: number[] = []
  if (n >= 3) { reveal[2] = 0.17; reveal[1] = 0.35; reveal[0] = 0.73 }
  else if (n === 2) { reveal[1] = 0.22; reveal[0] = 0.66 }
  else { reveal[0] = 0.55 }
  // Com a música sincronizada: cada revelação e o suspense caem em inícios de compasso.
  const B = useBeats()
  const naturalAt = (place: number) => Math.round(frames * reveal[place])
  const times: Record<number, number> = {}
  let prev = 20
  for (const place of [2, 1].filter((p) => p < n)) {
    times[place] = B.bar(naturalAt(place), prev + 25, frames - 200)
    prev = times[place] + 45
  }
  const naturalSuspense = n >= 2 ? Math.round(frames * (n >= 3 ? 0.52 : 0.42)) : Math.round(frames * 0.25)
  const suspenseStart = B.bar(naturalSuspense, prev, frames - 160)
  const firstAt = B.bar(naturalAt(0), suspenseStart + 60, frames - 100)
  times[0] = firstAt
  const at = (place: number) => times[place]

  const pedestals = useEnter(B.beat(Math.round(frames * 0.05)), 18)
  const dim = interpolate(frame, [suspenseStart, suspenseStart + 15, firstAt, firstAt + 10], [0, 0.8, 0.8, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const order = [1, 0, 2].filter((i) => i < n)
  const { pick } = useLayout()

  return (
    <Stage seed="podio" tag={false} glow={interpolate(frame, [firstAt, firstAt + 20], [1, 1.8], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}>
      <SceneTitle kicker="O grande final" title={`O pódio de ${year}`} align="center" />
      <div style={{ flex: 1, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: pick(36, 18), marginBottom: pick(-150, -230), marginTop: 30 }}>
        {order.map((place) => (
          <Column key={place} place={place} entry={top[place]} revealAt={at(place)} rise={pedestals} />
        ))}
      </div>

      {/* suspense: escurece tudo e mostra a frase */}
      <AbsoluteFill style={{ background: `rgba(5,10,30,${dim})`, pointerEvents: 'none' }} />
      <Suspense start={suspenseStart} end={firstAt} />
      <Spotlight start={firstAt} />
      <Confetti start={firstAt + 4} count={160} seed="podio" />
    </Stage>
  )
}

function Column({ place, entry, revealAt, rise }: { place: number; entry: HighlightTopEntry; revealAt: number; rise: number }) {
  const st = PODIUM_STYLE[place]
  const p = useEnter(revealAt, place === 0 ? 9 : 12)
  const frame = useCurrentFrame()
  const shown = frame >= revealAt
  const { portrait, pick } = useLayout()
  const fmt = portrait ? 'portrait' : 'landscape'
  const h = PEDESTAL_H[fmt][place] * rise
  const size = AVATAR[fmt][place]
  const colW = pick(420, 300)

  return (
    <div style={{ width: colW, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ height: size + 190, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end' }}>
        {shown ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: p, transform: `translateY(${interpolate(p, [0, 1], [-120, 0])}px) scale(${0.6 + 0.4 * p})` }}>
            {place === 0 && <Crown delay={revealAt + 8} />}
            <Avatar person={entry} size={size} ring={st.ring} />
            <Name person={entry} style={{ marginTop: 20, fontSize: portrait ? (place === 0 ? 46 : 40) : place === 0 ? 52 : 42, maxWidth: colW, textAlign: 'center', ...(portrait ? { whiteSpace: 'normal', lineHeight: 1.05 } : {}) }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 8 }}>
              <span style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: portrait ? (place === 0 ? 42 : 36) : place === 0 ? 46 : 38, color: C.goldSoft, whiteSpace: 'nowrap' }}>
                <Counter value={entry.score} start={revealAt + 6} duration={35} /> pontos
              </span>
            </div>
            {(entry.section || entry.role === 'dirigente') && <div style={{ marginTop: 10 }}><SectionPill section={entry.section} role={entry.role} size={portrait ? 19 : 20} wrap={portrait} /></div>}
          </div>
        ) : (
          <Mystery size={size} rise={rise} />
        )}
      </div>
      <div style={{
        marginTop: 22, width: '100%', height: h, borderRadius: '30px 30px 0 0', background: st.pedestal,
        display: 'flex', justifyContent: 'center', paddingTop: 16, boxShadow: 'inset 0 4px 0 rgba(255,255,255,.55), 0 -10px 60px rgba(0,0,0,0.3)',
      }}>
        <span style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: portrait ? (place === 0 ? 140 : 110) : place === 0 ? 150 : 120, color: st.text, lineHeight: 1, opacity: rise }}>{place + 1}</span>
      </div>
    </div>
  )
}

/** Lugar ainda por revelar. */
function Mystery({ size, rise }: { size: number; rise: number }) {
  const frame = useCurrentFrame()
  return (
    <div style={{
      width: size, height: size, borderRadius: 999, border: `4px dashed rgba(255,255,255,0.3)`, opacity: rise * (0.6 + 0.2 * Math.sin(frame / 8)),
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: DISPLAY, fontWeight: 800, fontSize: size * 0.5, color: 'rgba(255,255,255,0.35)',
    }}>?</div>
  )
}

function Crown({ delay }: { delay: number }) {
  const p = useEnter(delay, 8)
  const frame = useCurrentFrame()
  return (
    <svg width={100} height={75} viewBox="0 0 24 18" style={{ marginBottom: 8, opacity: p, transform: `translateY(${interpolate(p, [0, 1], [-60, 0]) + Math.sin(frame / 10) * 3}px) rotate(${Math.sin(frame / 14) * 4}deg)` }}>
      <path d="M2 15 L1 4 L7 9 L12 1 L17 9 L23 4 L22 15 Z" fill={C.gold} stroke={C.goldDeep} strokeWidth={0.8} strokeLinejoin="round" />
      <rect x={2} y={15.5} width={20} height={2.2} rx={1} fill={C.goldDeep} />
    </svg>
  )
}

function Suspense({ start, end }: { start: number; end: number }) {
  const frame = useCurrentFrame()
  // Os hooks vêm todos antes do "return null" (senão o número de hooks muda a meio: erro #310).
  const { pick } = useLayout()
  if (frame < start || frame > end + 10) return null
  const o = interpolate(frame, [start, start + 15, end - 4, end + 6], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const dots = Math.floor((frame - start) / 12) % 4
  const beat = 1 + 0.04 * Math.max(0, Math.sin(((frame - start) / 30) * Math.PI * 2 * 2.2))
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: o, pointerEvents: 'none' }}>
      <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: pick(104, 96), lineHeight: 1.05, maxWidth: pick(1700, 860), letterSpacing: -2, textAlign: 'center', transform: `scale(${beat})`, textShadow: '0 10px 60px rgba(0,0,0,0.7)' }}>
        E o 1.º lugar vai para<span style={{ color: C.gold }}>{'.'.repeat(dots)}</span><span style={{ opacity: 0 }}>{'.'.repeat(3 - dots)}</span>
      </div>
    </AbsoluteFill>
  )
}

function Spotlight({ start }: { start: number }) {
  const frame = useCurrentFrame()
  const o = interpolate(frame, [start, start + 8, start + 60], [0, 0.9, 0.35], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
  if (frame < start) return null
  return (
    <AbsoluteFill style={{
      pointerEvents: 'none', opacity: o,
      background: 'radial-gradient(28% 70% at 50% 35%, rgba(253,230,138,0.45), transparent 70%)',
      mixBlendMode: 'screen',
    }} />
  )
}
