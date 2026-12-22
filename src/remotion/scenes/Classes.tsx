import { interpolate } from 'remotion'
import { sectionChampions } from '../../shared/scenes'
import { Avatar, Counter, Name, SceneTitle, SectionPill, Stage, useBeats, useEnter, useLayout, useVideo } from '../components'
import { C, DISPLAY, SECTION_COLORS } from '../theme'

/** 5. Melhor de cada classe, com as cores das classes. */
export function Classes({ frames }: { frames: number }) {
  const { highlights } = useVideo()
  const rows = sectionChampions(highlights)
  const intro = Math.round(frames * 0.14)
  const per = Math.max(8, Math.floor((frames * 0.7 - intro) / rows.length))
  const delays = useBeats().seq(rows.map((_, i) => intro + i * per))
  const { portrait } = useLayout()
  // Em vertical há mais altura: linhas mais altas, com a etiqueta por cima do nome.
  const rowH = portrait ? (rows.length <= 3 ? 240 : rows.length === 4 ? 220 : rows.length === 5 ? 200 : 192) : rows.length <= 3 ? 170 : rows.length === 4 ? 140 : rows.length === 5 ? 118 : 98

  return (
    <Stage seed="classes">
      <SceneTitle kicker="Melhor de cada classe" title="Campeões das classes" />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: rows.length > 5 ? (portrait ? 18 : 14) : portrait ? 24 : 16, marginTop: 24 }}>
        {rows.map((e, i) => <Row key={e.section} entry={e} delay={delays[i]} height={rowH} />)}
      </div>
    </Stage>
  )
}

function Row({ entry, delay, height }: { entry: ReturnType<typeof sectionChampions>[number]; delay: number; height: number }) {
  const p = useEnter(delay, 15)
  const color = SECTION_COLORS[entry.section] ?? C.gold
  const { portrait } = useLayout()
  if (portrait) {
    return (
      <div style={{
        height, display: 'flex', alignItems: 'center', gap: 28, padding: '0 36px 0 44px', borderRadius: 34,
        background: `linear-gradient(90deg, ${color}40, ${C.card} 55%)`, boxShadow: `inset 14px 0 0 ${color}, inset 0 0 0 2px ${C.line}`,
        opacity: p, transform: `translateX(${interpolate(p, [0, 1], [-220, 0])}px)`,
      }}>
        <Avatar person={entry} size={height - 70} ring={color} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'flex-start' }}>
          <SectionPill section={entry.section} role={entry.role} size={entry.role === 'dirigente' ? 20 : 24} />
          <Name person={entry} style={{ fontSize: 50, maxWidth: '100%' }} />
          <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: 48, color: C.gold, lineHeight: 1 }}>
            <Counter value={entry.score} start={delay + 6} duration={35} /> <span style={{ fontSize: 24, color: C.faint }}>pontos</span>
          </div>
        </div>
      </div>
    )
  }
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
