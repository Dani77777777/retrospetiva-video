import { interpolate } from 'remotion'
import { clubStats } from '../../shared/scenes'
import { Counter, SceneTitle, Stage, useBeats, useEnter, useVideo } from '../components'
import { LIMITS } from '../timeline'
import { C, DISPLAY } from '../theme'

/** 2. O clube em números: um cartão de cada vez, com contadores. */
export function Numeros({ frames }: { frames: number }) {
  const { highlights } = useVideo()
  const stats = clubStats(highlights).slice(0, LIMITS.stats)
  const intro = Math.round(frames * 0.12)
  const per = Math.max(10, Math.floor((frames * 0.8 - intro) / Math.max(1, stats.length)))
  const delays = useBeats().seq(stats.map((_, i) => intro + i * per))
  const cols = stats.length <= 3 ? stats.length : stats.length === 4 ? 2 : 3

  return (
    <Stage seed="numeros">
      <SceneTitle kicker="O clube em números" title="Um ano em cheio" />
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 32, alignContent: 'center', marginTop: 40 }}>
        {stats.map((s, i) => <StatCard key={s.key} label={s.label} value={s.value} delay={delays[i]} />)}
      </div>
    </Stage>
  )
}

function StatCard({ label, value, delay }: { label: string; value: number; delay: number }) {
  const p = useEnter(delay, 14)
  return (
    <div style={{
      borderRadius: 36, background: C.card, boxShadow: `inset 0 0 0 2px ${C.line}`, padding: '40px 44px',
      opacity: p, transform: `translateY(${interpolate(p, [0, 1], [60, 0])}px) scale(${0.9 + 0.1 * p})`,
    }}>
      <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: 118, lineHeight: 1, color: C.gold, letterSpacing: -2 }}>
        <Counter value={value} start={delay + 4} duration={45} />
      </div>
      <div style={{ marginTop: 16, fontSize: 38, fontWeight: 700, color: C.muted }}>{label}</div>
    </div>
  )
}
