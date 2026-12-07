import { AbsoluteFill, Img, interpolate, useCurrentFrame, Easing } from 'remotion'
import { Background, useBeats, useEnter, useLayout, useVideo } from '../components'
import { BODY, C, DISPLAY } from '../theme'

/** 1. Abertura: o logo do clube, depois "Retrospetiva {ano}" e o nome do clube. */
export function Abertura({ frames }: { frames: number }) {
  const { club, year } = useVideo()
  const frame = useCurrentFrame()
  const B = useBeats()
  const { pick } = useLayout()
  const move = B.bar(Math.round(frames * 0.32), 45, frames - 120) // quando o logo sobe e aparece o título
  const [kickerAt, yearAt, nameAt] = B.seq([move + 14, move + 22, move + 40])

  const logoIn = useEnter(6, 12)
  const lift = interpolate(frame, [move, move + 28], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) })
  const ring = interpolate(frame, [10, 55], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
  const kicker = useEnter(kickerAt, 20)
  const yearIn = useEnter(yearAt, 11)
  const nameIn = useEnter(nameAt, 18)

  const logoSize = interpolate(lift, [0, 1], [pick(420, 480), pick(230, 300)])
  const logoY = interpolate(lift, [0, 1], [0, pick(-250, -380)])
  const kickerText = 'Retrospetiva'

  return (
    <AbsoluteFill style={{ fontFamily: BODY, color: C.white }}>
      <Background seed="abertura" glow={1.2} />

      {/* raios de luz atrás do logo */}
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', transform: `translateY(${logoY}px)` }}>
        <div style={{
          width: 1400, height: 1400, borderRadius: 999, opacity: 0.22 * logoIn,
          background: `repeating-conic-gradient(from ${frame * 0.3}deg, rgba(250,204,21,0.55) 0deg 6deg, transparent 6deg 24deg)`,
          maskImage: 'radial-gradient(circle, black 0%, transparent 60%)',
          WebkitMaskImage: 'radial-gradient(circle, black 0%, transparent 60%)',
        }} />
      </AbsoluteFill>

      {/* onda dourada quando o logo aparece */}
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', transform: `translateY(${logoY}px)` }}>
        <div style={{
          width: 300 + ring * 900, height: 300 + ring * 900, borderRadius: 999,
          border: `6px solid rgba(250,204,21,${0.7 * (1 - ring)})`,
        }} />
      </AbsoluteFill>

      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        {club.logo && (
          <Img src={club.logo} style={{
            width: logoSize, height: logoSize, objectFit: 'contain',
            transform: `translateY(${logoY}px) scale(${0.6 + 0.4 * logoIn})`, opacity: logoIn,
            filter: 'drop-shadow(0 20px 50px rgba(0,0,0,0.5))',
          }} />
        )}
      </AbsoluteFill>

      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', paddingTop: pick(300, 420), textAlign: 'center' }}>
        <div style={{ display: 'flex', gap: 4, opacity: kicker }}>
          {kickerText.split('').map((ch, i) => (
            <span key={i} style={{
              fontSize: pick(46, 44), fontWeight: 800, letterSpacing: pick(18, 12), textTransform: 'uppercase', color: C.gold,
              opacity: interpolate(frame, [kickerAt + i * 2, kickerAt + 10 + i * 2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
            }}>{ch}</span>
          ))}
        </div>
        <div style={{
          fontFamily: DISPLAY, fontWeight: 800, fontSize: pick(250, 260), lineHeight: 0.95, letterSpacing: -6, marginTop: 6,
          color: C.gold, textShadow: '0 12px 60px rgba(250,204,21,0.35)',
          transform: `scale(${0.7 + 0.3 * yearIn})`, opacity: yearIn,
        }}>{year}</div>
        <div style={{
          fontSize: pick(60, 64), fontWeight: 800, marginTop: 18, opacity: nameIn, maxWidth: pick(1600, 900), lineHeight: 1.1,
          transform: `translateY(${interpolate(nameIn, [0, 1], [30, 0])}px)`,
        }}>{club.nome}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
