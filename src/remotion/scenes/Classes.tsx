import { interpolate } from 'remotion'
import { sectionChampions } from '../../shared/scenes'
import { Avatar, Counter, Name, SceneTitle, SectionPill, Stage, useBeats, useEnter, useVideo } from '../components'
import { C, DISPLAY, SECTION_COLORS } from '../theme'

/** 5. Melhor de cada classe, com as cores das classes. */
export function Classes({ frames }: { frames: number }) {
  const { highlights } = useVideo()
  const rows = sectionChampions(highlights)
  const intro = Math.round(frames * 0.14)
  const per = Math.max(8, Math.floor((frames * 0.7 - intro) / rows.length))
  const delays = useBeats().seq(rows.map((_, i) => intro + i * per))
  const rowH = rows.length <= 3 ? 170 : rows.length === 4 ? 140 : 118

  return (
    <Stage seed="classes">
      <SceneTitle kicker="Melhor de cada classe" title="Campeões das classes" />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 16, marginTop: 24 }}>
        {rows.map((e, i) => <Row key={e.section} entry={e} delay={delays[i]} height={rowH} />)}
      </div>
    </Stage>
  )
}

function Row({ entry, delay, height }: { entry: ReturnType<typeof sectionChampions>[number]; delay: number; height: number }) {
  const p = useEnter(delay, 15)
  const color = SECTION_COLORS[entry.section] ?? C.gold
  return (
    <div style={{
      height, display: 'flex', alignItems: 'center', gap: 34, padding: '0 44px', borderRadius: 34,
      background: `linear-gradient(90deg, ${color}40, ${C.card} 45%)`, boxShadow: `inset 14px 0 0 ${color}, inset 0 0 0 2px ${C.line}`,
      opacity: p, transform: `translateX(${interpolate(p, [0, 1], [-220, 0])}px)`,
    }}>
      <Avatar person={entry} size={height - 30} ring={color} />
      <div style={{ width: entry.role === 'dirigente' ? 520 : 300, flexShrink: 0 }}><SectionPill section={entry.section} role={entry.role} size={height > 130 ? 28 : 24} /></div>
      <Name person={entry} style={{ flex: 1, fontSize: height > 130 ? 56 : 48 }} />
      <div style={{ textAlign: 'right' }}>
        <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: height > 130 ? 72 : 60, color: C.gold, lineHeight: 1 }}>
          <Counter value={entry.score} start={delay + 6} duration={35} />
        </div>
        <div style={{ fontSize: 22, fontWeight: 700, color: C.faint, marginTop: 4 }}>pontos</div>
      </div>
    </div>
  )
}
