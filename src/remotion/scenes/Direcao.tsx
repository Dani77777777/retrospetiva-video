import { useContext } from 'react'
import { AbsoluteFill, Img, interpolate, Sequence, useCurrentFrame } from 'remotion'
import { boardMedia, type BoardPerson } from '../../shared/board'
import { shortName } from '../../shared/highlights'
import { Avatar, Background, SceneStartCtx, SceneTitle, Stage, useBeats, useEnter, useLayout, useVideo } from '../components'
import { boardSeconds, LIMITS } from '../timeline'
import { BODY, C, DISPLAY } from '../theme'

const XF = 14

/**
 * Direção do clube: cada pessoa com a foto do site e a função, e depois a foto de grupo
 * (com os nomes). Só com uma das duas coisas, a cena é só essa parte.
 */
export function Direcao({ frames }: { frames: number }) {
  const { board } = useVideo()
  const start = useContext(SceneStartCtx)
  const B = useBeats()
  const media = boardMedia(board)
  const s = boardSeconds(media)
  const both = media.people > 0 && media.photo
  const cut = both ? B.bar(Math.round(frames * (s.people / (s.people + s.photo))), 120, frames - 110) : media.photo ? 0 : frames

  return (
    <AbsoluteFill style={{ background: C.navyDeep }}>
      {media.people > 0 && (
        <Sequence durationInFrames={both ? cut + XF : frames} name="Pessoas">
          <People people={board!.people.slice(0, LIMITS.board)} />
        </Sequence>
      )}
      {media.photo && (
        <Sequence from={cut} durationInFrames={frames - cut} name="Foto de grupo">
          <SceneStartCtx.Provider value={start + cut}>
            <GroupPhoto fadeIn={both} dur={frames - cut} />
          </SceneStartCtx.Provider>
        </Sequence>
      )}
    </AbsoluteFill>
  )
}

function People({ people }: { people: BoardPerson[] }) {
  const { year } = useVideo()
  const { portrait } = useLayout()
  const n = people.length
  const delays = useBeats().seq(people.map((_, i) => 24 + i * 14))
  const size = portrait ? (n <= 3 ? 300 : n === 4 ? 230 : n <= 6 ? 160 : 118) : n <= 3 ? 340 : n === 4 ? 300 : n === 5 ? 240 : 170
  return (
    <Stage seed="direcao" glow={1.2}>
      <SceneTitle kicker="Direção do clube" title={`Quem liderou em ${year}`} align="center" />
      <div style={{
        flex: 1, display: 'flex', flexDirection: portrait ? 'column' : 'row', flexWrap: portrait ? 'nowrap' : 'wrap',
        alignItems: 'center', alignContent: 'center', justifyContent: 'center', gap: portrait ? (n > 4 ? 30 : 60) : n > 5 ? '30px 60px' : 80,
      }}>
        {people.map((p, i) => <Person key={p.user_id} person={p} delay={delays[i]} size={size} />)}
      </div>
    </Stage>
  )
}

function Person({ person, delay, size }: { person: BoardPerson; delay: number; size: number }) {
  const p = useEnter(delay, 12)
  const { portrait } = useLayout()
  const name = Math.round(Math.max(34, Math.min(56, size * 0.17)))
  return (
    <div style={{
      display: 'flex', flexDirection: portrait ? 'row' : 'column', alignItems: 'center', gap: portrait ? 44 : 26,
      width: portrait ? '100%' : Math.max(size + 60, 300), opacity: p, transform: `translateY(${interpolate(p, [0, 1], [60, 0])}px)`,
    }}>
      <Avatar person={person} size={size} ring={C.gold} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: portrait ? 'flex-start' : 'center', gap: 12, minWidth: 0, maxWidth: '100%' }}>
        <span style={{ fontSize: name, fontWeight: 800, lineHeight: 1.15, textAlign: portrait ? 'left' : 'center' }}>{shortName(person.name)}</span>
        <span style={{ fontSize: Math.round(name * 0.62), fontWeight: 800, letterSpacing: 3, textTransform: 'uppercase', color: C.gold, textAlign: portrait ? 'left' : 'center' }}>
          {person.title ?? 'Coordenação'}
        </span>
      </div>
    </div>
  )
}

/** A foto de grupo inteira (nunca cortada, para não ficar ninguém de fora), sobre ela própria desfocada. */
function GroupPhoto({ fadeIn, dur }: { fadeIn: boolean; dur: number }) {
  const { board, year } = useVideo()
  const frame = useCurrentFrame()
  const { width, height, pick } = useLayout()
  const { beat } = useBeats()
  const photo = board!.photo!
  const names = board!.people.slice(0, LIMITS.board).map((p) => shortName(p.name))
  const enter = useEnter(4, 16)
  const text = useEnter(beat(20), 16)
  const w = Math.min(width * pick(0.86, 0.9), height * pick(0.68, 0.6) * photo.aspect)
  // Zoom lento da moldura toda (a foto não é cortada por dentro).
  const zoom = interpolate(frame, [0, Math.max(1, dur)], [0.97, 1.02], { extrapolateRight: 'clamp' })
  const opacity = fadeIn ? interpolate(frame, [0, XF], [0, 1], { extrapolateRight: 'clamp' }) : 1
  return (
    <AbsoluteFill style={{ opacity, fontFamily: BODY, color: C.white, overflow: 'hidden' }}>
      <Background seed="direcao-b" />
      <AbsoluteFill style={{ overflow: 'hidden', opacity: 0.75 }}>
        <Img src={photo.src} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.25)', filter: 'blur(40px) brightness(0.45)' }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', gap: pick(44, 70) }}>
        <div style={{
          width: w, height: w / photo.aspect, borderRadius: 26, overflow: 'hidden', opacity: enter, transform: `scale(${zoom * (0.94 + 0.06 * enter)})`,
          boxShadow: `0 0 0 6px ${C.gold}, 0 30px 90px rgba(0,0,0,0.55)`,
        }}>
          <Img src={photo.src} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        </div>
        <div style={{ textAlign: 'center', padding: pick('0 120px', '0 70px'), opacity: text, transform: `translateY(${interpolate(text, [0, 1], [24, 0])}px)` }}>
          <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: pick(66, 76), lineHeight: 1.05, letterSpacing: -1 }}>A direção de {year}</div>
          {names.length > 0 && (
            <div style={{ fontSize: pick(names.length > 4 ? 28 : 36, 36), fontWeight: 700, color: C.goldSoft, marginTop: 14, lineHeight: 1.35 }}>{names.join(' · ')}</div>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
