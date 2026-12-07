import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from 'remotion'
import type { HighlightPerson, SeasonHighlights } from '../../shared/highlights'
import { records, type RecordKey } from '../../shared/scenes'
import { useContext } from 'react'
import { Avatar, Counter, Name, SceneStartCtx, SceneTitle, Stage, useBeats, useEnter, useExit, useLayout, useVideo } from '../components'
import { C, DISPLAY } from '../theme'

type RecordView = { title: string; person: HighlightPerson; value: number; unit: string; detail?: string }

const shortDate = (d: string) => {
  const [, m, day] = d.split('-').map(Number)
  return m && day ? `${day}/${m}` : d
}
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/** Texto de cada recorde (os mesmos títulos do site). */
export function recordView(key: RecordKey, h: SeasonHighlights): RecordView | null {
  switch (key) {
    case 'daily_streak': {
      const r = h.daily_streak
      if (!r) return null
      return { title: 'Maior sequência nos jogos diários', person: r, value: r.days, unit: plural(r.days, 'dia seguido', 'dias seguidos'), detail: r.from && r.to ? `de ${shortDate(r.from)} a ${shortDate(r.to)}` : undefined }
    }
    case 'weekly_questions': {
      const r = h.weekly_questions
      if (!r) return null
      return { title: 'Pergunta da Semana', person: r, value: r.count, unit: plural(r.count, 'resposta', 'respostas'), detail: r.questions ? `de ${r.questions} ${plural(r.questions, 'pergunta', 'perguntas')}` : undefined }
    }
    case 'vanaarca_best': {
      const r = h.vanaarca_best
      if (!r) return null
      return { title: 'Recorde no VanaArca', person: r, value: r.score, unit: 'pontos', detail: 'a melhor partida da época' }
    }
    case 'vanaquest_streak': {
      const r = h.vanaquest_streak
      if (!r) return null
      return { title: 'VanaQuest em chamas', person: r, value: r.streak, unit: 'certas seguidas', detail: 'a maior sequência de respostas certas' }
    }
    case 'attendance': {
      const r = h.attendance
      if (!r) return null
      return { title: 'Mais presenças', person: r, value: r.count, unit: plural(r.count, 'evento', 'eventos'), detail: 'sempre presente!' }
    }
  }
}

/** 4. Recordes: um de cada vez, em ecrã inteiro. */
export function Recordes({ frames }: { frames: number }) {
  const { highlights } = useVideo()
  const list = records(highlights).map((k) => recordView(k, highlights)).filter((r): r is RecordView => !!r)
  const intro = Math.round(frames * (2.5 / (2.5 + 5.5 * list.length)))
  const per = Math.floor((frames - intro) / Math.max(1, list.length))
  const B = useBeats()
  const start = useContext(SceneStartCtx)
  // Cada recorde entra num início de compasso (com a música sincronizada).
  const starts: number[] = []
  list.forEach((_, i) => {
    const natural = intro + i * per
    const min = i === 0 ? 30 : starts[i - 1] + 75
    starts.push(B.bar(natural, min, frames - 60))
  })
  const dur = (i: number) => (i === list.length - 1 ? frames - starts[i] : starts[i + 1] - starts[i] + 10)

  return (
    <AbsoluteFill>
      <Sequence durationInFrames={(starts[0] ?? intro) + 10} name="Título">
        <Intro frames={(starts[0] ?? intro) + 10} />
      </Sequence>
      {list.map((r, i) => (
        <Sequence key={r.title} from={starts[i]} durationInFrames={dur(i)} name={r.title}>
          <SceneStartCtx.Provider value={start + starts[i]}>
            <RecordCard record={r} frames={dur(i)} index={i} total={list.length} last={i === list.length - 1} />
          </SceneStartCtx.Provider>
        </Sequence>
      ))}
    </AbsoluteFill>
  )
}

function Intro({ frames }: { frames: number }) {
  const exit = useExit(frames, 12)
  return (
    <Stage seed="recordes-intro" glow={1.3}>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: exit }}>
        <SceneTitle kicker="Os recordes" title="Quem foi mais longe" align="center" />
      </div>
    </Stage>
  )
}

function RecordCard({ record, frames, index, total, last }: { record: RecordView; frames: number; index: number; total: number; last: boolean }) {
  const frame = useCurrentFrame()
  const enter = useEnter(0, 15)
  const fade = useExit(frames, 12)
  const exit = last ? 1 : fade
  const avatarIn = useEnter(6, 12)
  const textIn = useEnter(14, 16)
  const x = interpolate(enter, [0, 1], [180, 0]) + interpolate(exit, [0, 1], [-140, 0])
  const { portrait, pick } = useLayout()

  return (
    <Stage seed={`recorde-${index}`}>
      <div style={{ position: 'absolute', top: pick(92, 110), left: pick(110, 70), opacity: enter * exit }}>
        <span style={{ fontSize: 28, fontWeight: 800, letterSpacing: 8, textTransform: 'uppercase', color: C.gold }}>Recordes da época</span>
      </div>
      <div style={{ position: 'absolute', right: pick(110, 70), bottom: pick(60, 110), display: 'flex', gap: 12, opacity: enter * exit }}>
        {Array.from({ length: total }, (_, i) => (
          <div key={i} style={{ width: i === index ? 44 : 14, height: 14, borderRadius: 14, background: i === index ? C.gold : 'rgba(255,255,255,0.25)' }} />
        ))}
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: portrait ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: pick(90, 70), opacity: enter * exit, transform: `translateX(${x}px)`, paddingTop: 40 }}>
        <div style={{ position: 'relative', width: 420, height: 420, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {/* anel tracejado a rodar */}
          <div style={{ position: 'absolute', inset: -26, borderRadius: 999, border: `5px dashed rgba(250,204,21,0.55)`, transform: `rotate(${frame * 0.6}deg)` }} />
          <Avatar person={record.person} size={400} ring={C.gold} style={{ transform: `scale(${0.7 + 0.3 * avatarIn})`, opacity: avatarIn }} />
        </div>
        <div style={{ flex: portrait ? undefined : 1, width: portrait ? '100%' : undefined, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: portrait ? 'center' : 'flex-start', textAlign: portrait ? 'center' : 'left', gap: 14, opacity: textIn, transform: `translateY(${interpolate(textIn, [0, 1], [30, 0])}px)` }}>
          <div style={{ fontSize: pick(38, 36), fontWeight: 800, letterSpacing: pick(5, 4), textTransform: 'uppercase', color: C.gold, lineHeight: 1.2 }}>{record.title}</div>
          <Name person={record.person} style={{ fontFamily: DISPLAY, fontSize: pick(104, 96), lineHeight: 1.05, letterSpacing: -2, maxWidth: '100%' }} />
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: portrait ? 'center' : 'flex-start', flexWrap: 'wrap', columnGap: 24, marginTop: 10 }}>
            <span style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: 190, lineHeight: 0.9, color: C.gold, letterSpacing: -4, textShadow: '0 10px 50px rgba(250,204,21,0.3)' }}>
              <Counter value={record.value} start={18} duration={40} />
            </span>
            <span style={{ fontSize: 52, fontWeight: 800, color: C.goldSoft }}>{record.unit}</span>
          </div>
          {record.detail && <div style={{ fontSize: 36, fontWeight: 600, color: C.muted }}>{record.detail}</div>}
        </div>
      </div>
    </Stage>
  )
}
