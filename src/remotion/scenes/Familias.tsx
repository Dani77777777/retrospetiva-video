import { AbsoluteFill, interpolate, Sequence } from 'remotion'
import { firstName } from '../../shared/highlights'
import { familiesToShow } from '../../shared/scenes'
import { useContext } from 'react'
import { Avatar, Confetti, Counter, SceneStartCtx, SceneTitle, Stage, useBeats, useEnter, useExit, useLayout, useVideo } from '../components'
import { LIMITS } from '../timeline'
import { C, DISPLAY, fmt } from '../theme'

/** 6. Famílias: a vencedora com os membros e, se houver, a classificação das seguintes. */
export function Familias({ frames }: { frames: number }) {
  const { highlights } = useVideo()
  const list = familiesToShow(highlights)
  const others = Math.min(list.length - 1, LIMITS.otherFamilies)
  const B = useBeats()
  const start = useContext(SceneStartCtx)
  const natural = others > 0 ? Math.round(frames * (10 / (13 + 1.6 * others))) : frames
  const aFrames = others > 0 ? B.bar(natural, 150, frames - 90) : frames

  return (
    <AbsoluteFill>
      <Sequence durationInFrames={others > 0 ? aFrames + 10 : frames} name="Família vencedora">
        <Winner frames={others > 0 ? aFrames + 10 : frames} last={others === 0} />
      </Sequence>
      {others > 0 && (
        <Sequence from={aFrames} durationInFrames={frames - aFrames} name="Classificação">
          <SceneStartCtx.Provider value={start + aFrames}>
            <Ranking />
          </SceneStartCtx.Provider>
        </Sequence>
      )}
    </AbsoluteFill>
  )
}

function Winner({ frames, last }: { frames: number; last: boolean }) {
  const { highlights } = useVideo()
  const f = familiesToShow(highlights)[0]
  const members = f.members.slice(0, 6)
  const fade = useExit(frames, 12)
  const exit = last ? 1 : fade
  const B = useBeats()
  const memberAt = B.seq(members.map((_, i) => 22 + i * 8))
  const avgAt = B.beat(30 + members.length * 8, (memberAt[memberAt.length - 1] ?? 20) + 1)
  const avg = useEnter(avgAt, 16)
  const { portrait, pick } = useLayout()
  // Em vertical: os membros em duas filas de 3 (no máximo) e a média por baixo.
  const memberSize = portrait ? (members.length > 3 ? 200 : 230) : members.length > 4 ? 150 : 190

  return (
    <Stage seed="familias">
      <Confetti start={20} count={70} seed="familia" />
      <div style={{ opacity: exit, display: 'flex', flexDirection: 'column', height: '100%' }}>
        <SceneTitle kicker="Família vencedora" title={f.name} align="center" />
        <div style={{ flex: 1, display: 'flex', flexDirection: portrait ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: pick(80, 70) }}>
          {members.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: pick(34, 40), maxWidth: pick(undefined, 900) }}>
              {members.map((m, i) => <Member key={m.user_id} person={m} delay={memberAt[i]} size={memberSize} />)}
            </div>
          )}
          <div style={{ textAlign: 'center', opacity: avg, transform: `scale(${0.8 + 0.2 * avg})` }}>
            <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: pick(170, 190), lineHeight: 1, color: C.gold, letterSpacing: -3 }}>
              <Counter value={f.average} start={avgAt} duration={45} />
            </div>
            <div style={{ fontSize: 36, fontWeight: 700, color: C.muted, marginTop: 8 }}>pontos de média por membro</div>
            <div style={{ fontSize: 28, fontWeight: 600, color: C.faint, marginTop: 6 }}>{f.members_count} {f.members_count === 1 ? 'membro' : 'membros'} no ranking</div>
          </div>
        </div>
      </div>
    </Stage>
  )
}

function Member({ person, delay, size }: { person: { user_id: string; name: string | null; avatar_url: string | null }; delay: number; size: number }) {
  const p = useEnter(delay, 11)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, opacity: p, transform: `translateY(${interpolate(p, [0, 1], [50, 0])}px)` }}>
      <Avatar person={person} size={size} ring={C.gold} />
      <span style={{ fontSize: 34, fontWeight: 800, maxWidth: size + 40, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{firstName(person.name)}</span>
    </div>
  )
}

function Ranking() {
  const { highlights } = useVideo()
  const list = familiesToShow(highlights).slice(0, LIMITS.otherFamilies + 1)
  const delays = useBeats().seq(list.map((_, i) => 14 + i * 12))
  return (
    <Stage seed="familias-b">
      <SceneTitle kicker="Famílias" title="A classificação das famílias" />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20, marginTop: 20 }}>
        {list.map((f, i) => <FamilyRow key={f.family_id} name={f.name} average={f.average} members={f.members_count} place={i + 1} delay={delays[i]} />)}
      </div>
    </Stage>
  )
}

function FamilyRow({ name, average, members, place, delay }: { name: string; average: number; members: number; place: number; delay: number }) {
  const p = useEnter(delay, 15)
  const first = place === 1
  const { portrait } = useLayout()
  if (portrait) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', gap: 28, height: 190, padding: '0 40px', borderRadius: 32,
        background: first ? 'rgba(250,204,21,0.16)' : C.card, boxShadow: `inset 0 0 0 2px ${first ? 'rgba(250,204,21,0.5)' : C.line}`,
        opacity: p, transform: `translateX(${interpolate(p, [0, 1], [200, 0])}px)`,
      }}>
        <span style={{ width: 100, fontFamily: DISPLAY, fontWeight: 800, fontSize: 72, color: first ? C.gold : C.faint }}>{place}.º</span>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 50, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
          <span style={{ fontSize: 26, fontWeight: 700, color: C.faint }}>{members} {members === 1 ? 'membro' : 'membros'}</span>
        </div>
        <span style={{ textAlign: 'right', fontFamily: DISPLAY, fontWeight: 800, fontSize: 58, color: first ? C.gold : C.white, lineHeight: 1 }}>
          {fmt(average)}<span style={{ display: 'block', fontSize: 24, color: C.faint, fontFamily: 'inherit' }}>média</span>
        </span>
      </div>
    )
  }
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 36, height: 130, padding: '0 46px', borderRadius: 32,
      background: first ? 'rgba(250,204,21,0.16)' : C.card, boxShadow: `inset 0 0 0 2px ${first ? 'rgba(250,204,21,0.5)' : C.line}`,
      opacity: p, transform: `translateX(${interpolate(p, [0, 1], [200, 0])}px)`,
    }}>
      <span style={{ width: 90, fontFamily: DISPLAY, fontWeight: 800, fontSize: 72, color: first ? C.gold : C.faint }}>{place}.º</span>
      <span style={{ flex: 1, fontSize: 56, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
      <span style={{ fontSize: 28, fontWeight: 700, color: C.faint }}>{members} {members === 1 ? 'membro' : 'membros'}</span>
      <span style={{ width: 300, textAlign: 'right', fontFamily: DISPLAY, fontWeight: 800, fontSize: 62, color: first ? C.gold : C.white }}>
        {fmt(average)} <span style={{ fontSize: 26, color: C.faint, fontFamily: 'inherit' }}>média</span>
      </span>
    </div>
  )
}
