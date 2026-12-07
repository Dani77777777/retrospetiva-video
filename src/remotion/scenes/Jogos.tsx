import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from 'remotion'
import { gameChampions, playedGames } from '../../shared/scenes'
import { useContext } from 'react'
import { Avatar, Counter, Name, SceneStartCtx, SceneTitle, Stage, useBeats, useEnter, useExit, useLayout, useVideo } from '../components'
import { LIMITS } from '../timeline'
import { C, DISPLAY, fmt } from '../theme'

/** 3. Jogos: o mais jogado (+ quem mais jogou no total) e depois quem mais jogou cada jogo. */
export function Jogos({ frames }: { frames: number }) {
  const { highlights } = useVideo()
  const games = playedGames(highlights)
  const champs = gameChampions(highlights).slice(0, LIMITS.champions)
  const aSec = games.length ? 8 : 0
  const bSec = champs.length ? 3 + 2.6 * champs.length : 0
  const B = useBeats()
  const start = useContext(SceneStartCtx)
  const natural = Math.round((frames * aSec) / (aSec + bSec))
  // A troca para "Reis e rainhas dos jogos" cai num início de compasso.
  const aFrames = aSec && bSec ? B.bar(natural, 90, frames - 90) : natural

  return (
    <AbsoluteFill>
      {aFrames > 0 && (
        <Sequence durationInFrames={aFrames} name="Mais jogado">
          <MostPlayed frames={aFrames} last={champs.length === 0} />
        </Sequence>
      )}
      {champs.length > 0 && (
        <Sequence from={aFrames} durationInFrames={frames - aFrames} name="Quem mais jogou">
          <SceneStartCtx.Provider value={start + aFrames}>
            <Champions frames={frames - aFrames} />
          </SceneStartCtx.Provider>
        </Sequence>
      )}
    </AbsoluteFill>
  )
}

function MostPlayed({ frames, last }: { frames: number; last: boolean }) {
  const { highlights } = useVideo()
  const games = playedGames(highlights).slice(0, 5)
  const top = games[0]
  const most = highlights.most_plays && highlights.most_plays.count > 0 ? highlights.most_plays : null
  const max = top.plays
  const frame = useCurrentFrame()
  const fade = useExit(frames, 14)
  const exit = last ? 1 : fade
  const [cardAt, rightAt] = useBeats().seq([12, 40])
  const card = useEnter(cardAt, 15)
  const right = useEnter(rightAt, 15)
  const { portrait, pick } = useLayout()

  return (
    <Stage seed="jogos-a">
      <div style={{ opacity: exit, display: 'flex', flexDirection: 'column', height: '100%' }}>
        <SceneTitle kicker="Jogos" title="O jogo mais jogado" />
        <div style={{ flex: 1, display: 'flex', flexDirection: portrait ? 'column' : 'row', gap: pick(60, 50), alignItems: portrait ? 'stretch' : 'center', justifyContent: 'center', marginTop: 30 }}>
          <div style={{ flex: portrait ? undefined : 1.35, opacity: card, transform: `translateX(${interpolate(card, [0, 1], [-60, 0])}px)` }}>
            <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: 124, lineHeight: 1, color: C.gold, letterSpacing: -2 }}>{top.label}</div>
            <div style={{ fontSize: 40, fontWeight: 700, color: C.muted, marginTop: 12 }}>
              <Counter value={top.plays} start={cardAt + 8} duration={50} style={{ color: C.white, fontWeight: 800 }} /> partidas · {fmt(top.players)} {top.players === 1 ? 'jogador' : 'jogadores'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 40 }}>
              {games.map((g, i) => {
                const grow = interpolate(frame, [30 + i * 8, 75 + i * 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
                return (
                  <div key={g.game_id} style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                    <span style={{ width: pick(230, 220), fontSize: 28, fontWeight: 800, color: i === 0 ? C.gold : C.white, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.label}</span>
                    <div style={{ flex: 1, height: 30, borderRadius: 30, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
                      <div style={{ width: `${(g.plays / max) * 100 * grow}%`, height: '100%', borderRadius: 30, background: i === 0 ? `linear-gradient(90deg, ${C.goldDeep}, ${C.gold})` : 'rgba(219,234,254,0.35)' }} />
                    </div>
                    <span style={{ width: 120, textAlign: 'right', fontSize: 28, fontWeight: 800, color: C.muted, opacity: grow }}>{fmt(g.plays)}</span>
                  </div>
                )
              })}
            </div>
          </div>
          {most && (
            <div style={{
              flex: portrait ? undefined : 1, display: 'flex', flexDirection: portrait ? 'row' : 'column', alignItems: 'center', textAlign: portrait ? 'left' : 'center', gap: pick(18, 34),
              borderRadius: 40, background: C.card, boxShadow: `inset 0 0 0 2px ${C.line}`, padding: pick('44px 30px', '36px 40px'),
              opacity: right, transform: `scale(${0.85 + 0.15 * right})`,
            }}>
              {!portrait && <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 5, textTransform: 'uppercase', color: C.gold }}>Quem mais jogou</div>}
              <Avatar person={most} size={pick(240, 200)} ring={C.gold} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: pick(18, 10), alignItems: portrait ? 'flex-start' : 'center', minWidth: 0 }}>
                {portrait && <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: 4, textTransform: 'uppercase', color: C.gold }}>Quem mais jogou</div>}
                <Name person={most} style={{ fontSize: pick(56, 54), maxWidth: '100%' }} />
                <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: pick(64, 56), color: C.goldSoft, lineHeight: 1 }}>
                  <Counter value={most.count} start={rightAt + 10} duration={45} /> partidas
                </div>
                <div style={{ fontSize: 28, fontWeight: 600, color: C.faint }}>em todos os jogos</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Stage>
  )
}

function Champions({ frames }: { frames: number }) {
  const { highlights } = useVideo()
  const champs = gameChampions(highlights).slice(0, LIMITS.champions)
  const intro = 22
  const per = Math.max(8, Math.floor((frames * 0.75 - intro) / champs.length))
  // 1–3: cartões altos lado a lado; 4: grelha 2×2; 5–6: grelha 3×2 compacta.
  const n = champs.length
  const { portrait } = useLayout()
  // Em vertical: uma coluna de cartões deitados (maiores se forem até 4).
  const variant: CardVariant = portrait ? (n <= 4 ? 'wide' : 'compact') : n <= 3 ? 'tall' : n === 4 ? 'wide' : 'compact'
  const cols = portrait ? 1 : n <= 3 ? n : n === 4 ? 2 : 3
  const delays = useBeats().seq(champs.map((_, i) => intro + i * per))
  return (
    <Stage seed="jogos-b">
      <SceneTitle kicker="Quem mais jogou cada jogo" title="Reis e rainhas dos jogos" />
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 30, alignContent: 'center', marginTop: 30 }}>
        {champs.map((g, i) => <ChampionCard key={g.game_id} game={g} delay={delays[i]} variant={variant} />)}
      </div>
    </Stage>
  )
}

type CardVariant = 'tall' | 'wide' | 'compact'
const CARD = {
  tall: { avatar: 200, label: 30, name: 52, value: 46, pad: '44px 36px' },
  wide: { avatar: 170, label: 28, name: 54, value: 44, pad: '30px 40px' },
  compact: { avatar: 130, label: 24, name: 40, value: 36, pad: '26px 30px' },
}

function ChampionCard({ game, delay, variant }: { game: ReturnType<typeof gameChampions>[number]; delay: number; variant: CardVariant }) {
  const p = useEnter(delay, 13)
  const s = CARD[variant]
  const row = variant !== 'tall'
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 32, borderRadius: 34, background: C.card, boxShadow: `inset 0 0 0 2px ${C.line}`,
      padding: s.pad, flexDirection: row ? 'row' : 'column', textAlign: row ? 'left' : 'center',
      opacity: p, transform: `translateY(${interpolate(p, [0, 1], [50, 0])}px) scale(${0.9 + 0.1 * p})`, minWidth: 0,
    }}>
      <Avatar person={game.top} size={s.avatar} ring={C.gold} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, alignItems: row ? 'flex-start' : 'center', maxWidth: '100%' }}>
        <span style={{ fontSize: s.label, fontWeight: 800, letterSpacing: 4, textTransform: 'uppercase', color: C.gold }}>{game.label}</span>
        <Name person={game.top} style={{ fontSize: s.name, maxWidth: '100%' }} />
        <span style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: s.value, color: C.goldSoft }}>{fmt(game.top.count)} partidas</span>
      </div>
    </div>
  )
}
