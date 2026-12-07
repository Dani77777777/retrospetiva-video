import { AbsoluteFill, Img, interpolate, useCurrentFrame } from 'remotion'
import { Background, useBeats, useEnter, useLayout, useVideo } from '../components'
import { BODY, C, DISPLAY } from '../theme'

/** 8. Fecho: agradecimento, "Até à época {ano+1}" e o site do clube. Acaba a negro. */
export function Fecho({ frames }: { frames: number }) {
  const { club, year } = useVideo()
  const frame = useCurrentFrame()
  const B = useBeats()
  const { pick } = useLayout()
  const [thanksAt, subAt] = B.seq([14, 34])
  const nextAt = B.bar(Math.round(frames * 0.35), subAt + 15, frames - 90)
  const siteAt = B.beat(Math.round(frames * 0.45), nextAt + 10)
  const logo = useEnter(4, 14)
  const thanks = useEnter(thanksAt, 14)
  const sub = useEnter(subAt, 18)
  const next = useEnter(nextAt, 12)
  const site = useEnter(siteAt, 16)
  const black = interpolate(frame, [frames - 30, frames - 2], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })

  return (
    <AbsoluteFill style={{ fontFamily: BODY, color: C.white }}>
      <Background seed="fecho" glow={1.3} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 10 }}>
        {club.logo && <Img src={club.logo} style={{ width: pick(170, 230), height: pick(170, 230), objectFit: 'contain', opacity: logo, transform: `scale(${0.7 + 0.3 * logo})`, marginBottom: 20 }} />}
        <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: pick(150, 130), lineHeight: 1, letterSpacing: -3, maxWidth: pick(1700, 900), opacity: thanks, transform: `translateY(${interpolate(thanks, [0, 1], [40, 0])}px)` }}>
          Obrigado a todos!
        </div>
        <div style={{ fontSize: pick(40, 40), fontWeight: 600, color: C.muted, marginTop: pick(14, 30), opacity: sub, maxWidth: pick(1300, 880), lineHeight: 1.3 }}>
          Desbravadores, dirigentes e famílias: cada jogo, cada presença e cada aventura contaram.
        </div>
        <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: pick(96, 92), lineHeight: 1.05, maxWidth: pick(1700, 900), color: C.gold, marginTop: pick(56, 90), opacity: next, transform: `scale(${0.8 + 0.2 * next})`, textShadow: '0 10px 50px rgba(250,204,21,0.3)' }}>
          Até à época {year + 1}
        </div>
        {club.siteUrl && (
          <div style={{ marginTop: 44, opacity: site, fontSize: pick(36, 32), fontWeight: 800, letterSpacing: 1, color: C.navyDeep, background: C.gold, borderRadius: 999, padding: '14px 40px', maxWidth: pick(1700, 960), wordBreak: 'break-all' }}>
            {club.siteUrl}
          </div>
        )}
        <div style={{ marginTop: 22, fontSize: 30, fontWeight: 600, color: C.faint, opacity: site }}>{club.nome}</div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: '#000', opacity: black }} />
    </AbsoluteFill>
  )
}
