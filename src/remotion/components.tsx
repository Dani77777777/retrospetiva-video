import { createContext, useContext, type CSSProperties, type ReactNode } from 'react'
import { AbsoluteFill, Easing, Img, interpolate, random, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { SECTION_LABELS, shortName, type HighlightPerson } from '../shared/highlights'
import { localGap } from '../shared/beat'
import { BODY, C, DISPLAY, SECTION_COLORS, fmt } from './theme'
import type { VideoProps } from './props'

// ── Contexto: os props do vídeo ficam acessíveis a todas as cenas ────────────

export const VideoCtx = createContext<VideoProps | null>(null)
export function useVideo(): VideoProps {
  const v = useContext(VideoCtx)
  if (!v) throw new Error('VideoCtx em falta')
  return v
}

// ── Formato ───────────────────────────────────────────────────────────────

/** Vídeo ao alto (1080×1920, Reels/WhatsApp) ou deitado (1920×1080, TV/projetor). */
export function useLayout() {
  const { width, height } = useVideoConfig()
  const portrait = height > width
  /** Escolhe o valor do formato atual. */
  const pick = <T,>(landscape: T, portraitValue: T): T => (portrait ? portraitValue : landscape)
  return { portrait, width, height, pick }
}

/** Versão curta (estado do WhatsApp)? */
export function useShortCut() {
  return useVideo().cut === 'short'
}

// ── Ritmo da música ───────────────────────────────────────────────────────
// Batidas e inícios de compasso em fotogramas do vídeo (vazios sem sincronização),
// e o fotograma onde começa a cena atual (para converter para tempo da cena).

export const BeatCtx = createContext<{ beats: number[]; bars: number[] }>({ beats: [], bars: [] })
export const SceneStartCtx = createContext(0)

/** Índice da última posição de `list` (ordenada) que é ≤ v; -1 se nenhuma. */
function lastAtOrBefore(list: number[], v: number): number {
  let lo = 0, hi = list.length - 1, ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (list[mid] <= v) { ans = mid; lo = mid + 1 } else hi = mid - 1
  }
  return ans
}

/**
 * Acerta momentos da cena (fotogramas relativos à cena) às batidas da música.
 * Sem sincronização devolve os momentos tal e qual, por isso as cenas usam-no sempre.
 */
export function useBeats() {
  const { beats, bars } = useContext(BeatCtx)
  const start = useContext(SceneStartCtx)
  return makeBeats(beats, bars, start)
}

export type Beats = ReturnType<typeof makeBeats>

/** O mesmo que useBeats, fora dos componentes (ex.: para saber onde caem os vídeos com som). */
export function makeBeats(beats: number[], bars: number[], start: number) {
  const beatLen = (local: number) => localGap(beats, start + local, 15)
  const nearest = (list: number[], local: number, min: number, max: number, reach: number) => {
    if (!list.length) return null
    const g = start + local
    const i = lastAtOrBefore(list, g)
    let best: number | null = null
    for (const j of [i - 1, i, i + 1, i + 2]) {
      const b = list[j]
      if (b === undefined) continue
      const l = b - start
      if (l < min || l > max || Math.abs(b - g) > reach) continue
      if (best === null || Math.abs(l - local) < Math.abs(best - local)) best = l
    }
    return best
  }
  /** Batida mais próxima (dentro de 1,5 batidas), entre min e max. */
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
  const beat = (local: number, min = 0, max = Infinity) => nearest(beats, local, min, max, beatLen(local) * 1.5) ?? clamp(local, min, max)
  /** Início de compasso mais próximo (dentro de um compasso); senão a batida mais próxima. */
  const bar = (local: number, min = 0, max = Infinity) => nearest(bars, local, min, max, beatLen(local) * 4) ?? beat(local, min, max)
  /** Vários momentos, cada um na sua batida (sempre por ordem e sem repetir batidas). */
  const seq = (locals: number[]) => {
    const out: number[] = []
    let prev = -Infinity
    for (const t of locals) {
      const v = beat(t, prev === -Infinity ? 0 : prev + 1)
      const val = v <= prev ? prev + Math.max(4, Math.round(beatLen(t) / 2)) : v
      out.push(val)
      prev = val
    }
    return out
  }
  return { on: beats.length > 0, beat, bar, seq }
}

/** 0–1: "pancada" que decai depois de cada batida (mais forte no início do compasso). */
export function useBeatPulse(): number {
  const { beats, bars } = useContext(BeatCtx)
  const start = useContext(SceneStartCtx)
  const frame = useCurrentFrame()
  if (!beats.length) return 0
  const g = start + frame
  const i = lastAtOrBefore(beats, g)
  if (i < 0) return 0
  const b = beats[i]
  const strong = bars[lastAtOrBefore(bars, g)] === b
  return (strong ? 1 : 0.55) * Math.exp(-(g - b) / 6)
}

// ── Animações ─────────────────────────────────────────────────────────────

/** 0 → 1 com mola, a começar no fotograma `delay` (relativo à cena). */
export function useEnter(delay = 0, damping = 16, durationInFrames?: number) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  return spring({ frame: frame - delay, fps, config: { damping, mass: 0.9 }, durationInFrames })
}

/** 1 → 0 nos últimos fotogramas antes de `end` (para sair de cena). */
export function useExit(end: number, length = 12) {
  const frame = useCurrentFrame()
  return interpolate(frame, [end - length, end], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) })
}

/** Número que conta de 0 até `value` entre `start` e `start + duration` (fotogramas). */
export function Counter({ value, start = 0, duration = 40, style, suffix }: { value: number; start?: number; duration?: number; style?: CSSProperties; suffix?: string }) {
  const frame = useCurrentFrame()
  const t = interpolate(frame, [start, start + duration], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
  return <span style={{ fontVariantNumeric: 'tabular-nums', ...style }}>{fmt(value * t)}{suffix}</span>
}

// ── Fundo ─────────────────────────────────────────────────────────────────

export function Background({ seed = 'bg', glow: glowBase = 1 }: { seed?: string; glow?: number }) {
  const frame = useCurrentFrame()
  // Com a música sincronizada, o brilho dourado dá um pequeno pulso em cada batida.
  const pulse = useBeatPulse()
  const glow = glowBase * (1 + 0.45 * pulse)
  const drift = frame * 0.25
  const a = Math.sin(frame / 90) * 8
  const b = Math.cos(frame / 110) * 10
  return (
    <AbsoluteFill style={{ background: `linear-gradient(180deg, ${C.navy}, ${C.navyDeep})`, overflow: 'hidden' }}>
      <AbsoluteFill style={{
        background: `radial-gradient(45% 40% at ${50 + a}% -5%, rgba(250,204,21,${0.3 * glow}), transparent 70%),
                     radial-gradient(40% 45% at ${-5 + b * 0.5}% 60%, rgba(99,102,241,0.30), transparent 70%),
                     radial-gradient(40% 45% at ${105 - b * 0.5}% 90%, rgba(239,68,68,0.16), transparent 70%)`,
      }} />
      {/* grelha subtil, como no Ranking do site */}
      <AbsoluteFill style={{
        opacity: 0.06,
        backgroundImage: 'linear-gradient(rgba(255,255,255,.9) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.9) 1px, transparent 1px)',
        backgroundSize: '64px 64px',
        backgroundPosition: `${drift}px ${drift * 0.6}px`,
      }} />
      <Sparkles seed={seed} boost={pulse} />
    </AbsoluteFill>
  )
}

/** Pontinhos dourados a subir devagar. */
function Sparkles({ seed, count = 28, boost = 0 }: { seed: string; count?: number; boost?: number }) {
  const frame = useCurrentFrame()
  const { width, height } = useVideoConfig()
  return (
    <AbsoluteFill>
      {Array.from({ length: count }, (_, i) => {
        const x = random(`${seed}-x-${i}`) * width
        const speed = 0.4 + random(`${seed}-s-${i}`) * 0.9
        const size = 2 + random(`${seed}-r-${i}`) * 5
        const y = (height + 40 - ((random(`${seed}-y-${i}`) * height + frame * speed) % (height + 80)))
        const tw = Math.min(1, 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(frame / (12 + i) + i)) + 0.35 * boost)
        return <div key={i} style={{ position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: 99, background: C.goldSoft, opacity: tw, boxShadow: `0 0 ${size * 3}px ${C.gold}` }} />
      })}
    </AbsoluteFill>
  )
}

/** Explosão de confetes dourados/coloridos a partir de `start`. */
export function Confetti({ start, count = 120, seed = 'confetti' }: { start: number; count?: number; seed?: string }) {
  const frame = useCurrentFrame()
  const { width, height } = useVideoConfig()
  const t = frame - start
  if (t < 0) return null
  const colors = [C.gold, C.goldSoft, '#ffffff', '#f59e0b', '#60a5fa', '#f87171', '#34d399']
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {Array.from({ length: count }, (_, i) => {
        const angle = -Math.PI / 2 + (random(`${seed}-a-${i}`) - 0.5) * Math.PI * 1.1
        const v = 18 + random(`${seed}-v-${i}`) * 26
        const x = width / 2 + Math.cos(angle) * v * t
        const y = height * 0.55 + Math.sin(angle) * v * t + 0.55 * t * t
        const rot = t * (6 + random(`${seed}-r-${i}`) * 14) * (i % 2 ? 1 : -1)
        const w = 10 + random(`${seed}-w-${i}`) * 12
        const opacity = interpolate(t, [0, 10, 70, 100], [0, 1, 1, 0], { extrapolateRight: 'clamp' })
        return <div key={i} style={{ position: 'absolute', left: x, top: y, width: w, height: w * 0.45, background: colors[i % colors.length], transform: `rotate(${rot}deg)`, opacity, borderRadius: 2 }} />
      })}
    </AbsoluteFill>
  )
}

// ── Pessoas ───────────────────────────────────────────────────────────────

export function Avatar({ person, size, ring, style }: { person: HighlightPerson; size: number; ring?: string; style?: CSSProperties }) {
  const { photos, hidePhotos } = useVideo()
  const src = !hidePhotos && person.avatar_url ? photos[person.avatar_url] : undefined
  const initial = (person.name ?? '?').trim().charAt(0).toUpperCase() || '?'
  const box: CSSProperties = {
    width: size, height: size, borderRadius: 999, flexShrink: 0, overflow: 'hidden',
    boxShadow: ring ? `0 0 0 ${Math.max(4, size * 0.04)}px ${ring}, 0 ${size * 0.08}px ${size * 0.3}px rgba(0,0,0,0.45)` : `0 ${size * 0.08}px ${size * 0.3}px rgba(0,0,0,0.45)`,
    display: 'flex', alignItems: 'center', justifyContent: 'center', ...style,
  }
  if (src) {
    return <div style={box}><Img src={src} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /></div>
  }
  return (
    <div style={{ ...box, background: `linear-gradient(135deg, ${C.navyMid}, ${C.navy})`, color: C.gold, fontFamily: DISPLAY, fontWeight: 800, fontSize: size * 0.44 }}>
      {initial}
    </div>
  )
}

/**
 * Etiqueta da classe. Para os dirigentes, a "classe" é a que lideram: a etiqueta diz
 * "Dirigente dos Tições" (com contorno dourado), para não parecerem desbravadores.
 */
export function SectionPill({ section, role, size = 22, wrap = false }: { section?: string | null; role?: string | null; size?: number; /** pode passar para duas linhas (vertical) */ wrap?: boolean }) {
  const label = SECTION_LABELS[section ?? '']
  const leader = role === 'dirigente'
  if (!label && !leader) return null
  const text = leader ? (label ? `Dirigente dos ${label}` : 'Dirigente') : label
  return (
    <span style={{
      display: 'inline-block', background: label ? SECTION_COLORS[section!] : 'transparent', color: leader && !label ? C.goldSoft : C.white,
      padding: `${size * 0.28}px ${size * 0.75}px`, fontSize: size, fontWeight: 800, letterSpacing: size * 0.08,
      textTransform: 'uppercase', fontFamily: BODY, lineHeight: wrap ? 1.2 : 1, whiteSpace: wrap ? 'normal' : 'nowrap', textAlign: 'center',
      borderRadius: wrap ? size : 999,
      boxShadow: leader ? `inset 0 0 0 ${Math.max(2, size * 0.12)}px ${C.gold}` : undefined,
    }}>{text}</span>
  )
}

export const Name = ({ person, style }: { person: HighlightPerson; style?: CSSProperties }) => (
  <span style={{ fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...style }}>{shortName(person.name)}</span>
)

// ── Texto ─────────────────────────────────────────────────────────────────

/** Cabeçalho das cenas: kicker dourado + título grande + traço. Entra com mola. */
export function SceneTitle({ kicker, title, delay = 0, align = 'left' }: { kicker: string; title: ReactNode; delay?: number; align?: 'left' | 'center' }) {
  const p = useEnter(delay, 18)
  const bar = useEnter(delay + 8, 20)
  const { pick } = useLayout()
  return (
    <div style={{ textAlign: align, opacity: p, transform: `translateY(${interpolate(p, [0, 1], [30, 0])}px)` }}>
      <div style={{ fontSize: pick(30, 32), fontWeight: 800, letterSpacing: pick(8, 6), textTransform: 'uppercase', color: C.gold }}>{kicker}</div>
      <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: pick(92, 96), lineHeight: 1.02, letterSpacing: -2, marginTop: 12 }}>{title}</div>
      <div style={{ width: 140 * bar, height: 9, borderRadius: 9, background: C.gold, marginTop: 24, marginLeft: align === 'center' ? 'auto' : 0, marginRight: align === 'center' ? 'auto' : 0 }} />
    </div>
  )
}

/** Marca do clube no canto (logo + Retrospetiva {ano}), nas cenas de conteúdo. */
export function ClubTag() {
  const { club, year } = useVideo()
  const p = useEnter(4, 20)
  const { pick } = useLayout()
  return (
    <div style={{ position: 'absolute', left: pick(80, 70), bottom: pick(52, 90), display: 'flex', alignItems: 'center', gap: 18, opacity: 0.9 * p }}>
      {club.logo && <Img src={club.logo} style={{ width: 58, height: 58, objectFit: 'contain' }} />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: 4, textTransform: 'uppercase', color: C.gold }}>Retrospetiva {year}</span>
        <span style={{ fontSize: 22, fontWeight: 600, color: C.muted }}>{club.nome}</span>
      </div>
    </div>
  )
}

/** Cena com fundo, área de conteúdo com margens e a marca do clube. */
export function Stage({ children, seed, glow, tag = true }: { children: ReactNode; seed: string; glow?: number; tag?: boolean }) {
  const { pick } = useLayout()
  return (
    <AbsoluteFill style={{ fontFamily: BODY, color: C.white }}>
      <Background seed={seed} glow={glow} />
      <AbsoluteFill style={{ padding: pick('84px 110px 140px', '170px 70px 220px') }}>{children}</AbsoluteFill>
      {tag && <ClubTag />}
    </AbsoluteFill>
  )
}

/** Marca "PROVISÓRIA" (época ainda aberta), por cima de todas as cenas. */
export function ProvisionalBadge() {
  const frame = useCurrentFrame()
  const pulse = 0.85 + 0.15 * Math.sin(frame / 15)
  return (
    <div style={{
      position: 'absolute', top: 44, right: 56, fontFamily: BODY, fontSize: 26, fontWeight: 800, letterSpacing: 5,
      color: C.navyDeep, background: C.gold, borderRadius: 999, padding: '12px 28px', opacity: pulse,
      boxShadow: '0 6px 24px rgba(0,0,0,0.35)',
    }}>
      PROVISÓRIA
    </div>
  )
}
