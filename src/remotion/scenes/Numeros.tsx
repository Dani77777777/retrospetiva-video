import { interpolate } from 'remotion'
import { clubStats } from '../../shared/scenes'
import { Counter, SceneTitle, Stage, useBeats, useEnter, useLayout, useShortCut, useVideo } from '../components'
import { LIMITS } from '../timeline'
import { C, DISPLAY } from '../theme'

/** 2. O clube em números: um cartão de cada vez, com contadores. */
export function Numeros({ frames }: { frames: number }) {
  const { highlights } = useVideo()
  const { portrait, pick } = useLayout()
  const stats = clubStats(highlights).slice(0, useShortCut() ? LIMITS.shortStats : LIMITS.stats)
  const intro = Math.round(frames * 0.12)
  const per = Math.max(10, Math.floor((frames * 0.8 - intro) / Math.max(1, stats.length)))
  const delays = useBeats().seq(stats.map((_, i) => intro + i * per))
  const cols = portrait ? (stats.length <= 4 ? 1 : 2) : stats.length <= 3 ? stats.length : stats.length === 4 ? 2 : 3

  return (
    <Stage seed="numeros">
      <SceneTitle kicker="O clube em números" title="Um ano em cheio" />
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: pick(32, 28), alignContent: 'center', marginTop: 40 }}>
        {stats.map((s, i) => <StatCard key={s.key} label={s.label} value={s.value} delay={delays[i]} big={portrait && cols === 1} />)}
      </div>
    </Stage>
  )
}

function StatCard({ label, value, delay, big }: { label: string; value: number; delay: number; big?: boolean }) {
  const p = useEnter(delay, 14)
  const { pick } = useLayout()
  return (
    <div style={{
      borderRadius: 36, background: C.card, boxShadow: `inset 0 0 0 2px ${C.line}`, padding: pick('40px 44px', big ? '44px 50px' : '34px 30px'),
      opacity: p, transform: `translateY(${interpolate(p, [0, 1], [60, 0])}px) scale(${0.9 + 0.1 * p})`,
    }}>
      <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: pick(118, big ? 150 : 84), lineHeight: 1, color: C.gold, letterSpacing: -2, whiteSpace: 'nowrap' }}>
        <Counter value={value} start={delay + 4} duration={45} />
      </div>
      <div style={{ marginTop: 16, fontSize: pick(38, big ? 42 : 32), fontWeight: 700, color: C.muted, lineHeight: 1.15 }}>{label}</div>
    </div>
  )
}
