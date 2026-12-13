// Cena "O nosso ano": onde começa e quanto dura cada parte (título, cartões, fotos, vídeos).
// Lógica pura (testada em ourYearLayout.test.ts), usada pela cena e pela música (que baixa
// durante os vídeos com som).
import { FPS, OUR_YEAR } from './timeline'
import type { OurYear, OurYearPhoto } from './props'

/** Cruzamento entre partes (fotogramas). */
export const XF = 12
/** Parte mais curta (fotogramas). */
const MIN_PART = 30
/** Uma foto ou um cartão nunca fica com menos do que isto, mesmo com muitos vídeos. */
const MIN_FLEX = 45

type Ev = OurYear['events'][number]
export type MediaSeg = { kind: 'photo' | 'video'; ev: Ev; photo: OurYearPhoto; i: number; from: number; dur: number }
export type Seg =
  | { kind: 'intro'; from: number; dur: number }
  | { kind: 'card'; ev: Ev; n: number; from: number; dur: number }
  | MediaSeg

type Bar = (local: number, min?: number, max?: number) => number
const noSnap: Bar = (v, min = 0, max = Infinity) => Math.min(max, Math.max(min, v))

export const clipFrames = (m: OurYearPhoto) => Math.max(1, Math.floor((m.duration ?? 0) * FPS))

/**
 * Divide os `frames` da cena pelas partes. As fotos e os cartões esticam ou encolhem com a
 * cena; os vídeos ficam com a duração do trecho (nunca mais: o vídeo acabava e ficava parado).
 * Com a música sincronizada, cada troca cai num início de compasso, mas um vídeo só pode ser
 * cortado mais cedo, nunca prolongado.
 */
export function layoutOurYear(ourYear: OurYear | null | undefined, frames: number, bar: Bar = noSnap): Seg[] {
  const events = (ourYear?.events ?? []).filter((e) => e.photos.length)
  type Raw = { kind: Seg['kind']; sec: number; ev?: Ev; photo?: OurYearPhoto; i?: number; n?: number }
  const raw: Raw[] = [{ kind: 'intro', sec: OUR_YEAR.introSeconds }]
  events.forEach((ev, n) => {
    raw.push({ kind: 'card', sec: OUR_YEAR.eventCardSeconds, ev, n })
    ev.photos.forEach((photo, i) => raw.push({ kind: photo.kind === 'video' ? 'video' : 'photo', sec: OUR_YEAR.photoSeconds, ev, photo, i }))
  })
  const last = raw.length - 1
  const isVideo = (r: Raw) => r.kind === 'video'

  // Tempo de cada parte até a seguinte começar. Um vídeo: o trecho todo, menos o cruzamento
  // com a parte seguinte (que entra por cima dos últimos fotogramas dele).
  let videoSlots = raw.map((r, k) => (isVideo(r) ? clipFrames(r.photo!) - (k < last ? XF : 0) : 0))
  const nFlex = raw.filter((r) => !isVideo(r)).length
  const fixed = videoSlots.reduce((a, b) => a + b, 0)
  const room = frames - MIN_FLEX * nFlex
  if (fixed > room && fixed > 0) {
    const k = Math.max(0, room) / fixed
    videoSlots = videoSlots.map((v) => Math.floor(v * k))
  }
  const flexFrames = Math.max(0, frames - videoSlots.reduce((a, b) => a + b, 0))
  const flexSec = raw.reduce((a, r) => a + (isVideo(r) ? 0 : r.sec), 0)
  const slots = raw.map((r, k) => (isVideo(r) ? Math.max(MIN_PART, videoSlots[k]) : (flexFrames * r.sec) / Math.max(1e-6, flexSec)))

  const starts: number[] = [0]
  let natural = 0
  for (let k = 1; k <= last; k++) {
    natural += slots[k - 1]
    const prev = starts[k - 1]
    let min = prev + MIN_PART
    let max = isVideo(raw[k - 1]) ? prev + videoSlots[k - 1] : frames - MIN_PART
    // O último vídeo tem de chegar ao fim da cena.
    if (k === last && isVideo(raw[k])) min = Math.max(min, frames - clipFrames(raw[k].photo!))
    max = Math.max(max, min)
    starts.push(Math.round(bar(Math.min(max, Math.max(min, Math.round(natural))), min, max)))
  }

  return raw.map((r, k) => {
    const from = starts[k]
    const end = k < last ? starts[k + 1] : frames
    const dur = Math.max(1, end - from + (k < last ? XF : 0))
    if (r.kind === 'intro') return { kind: 'intro', from, dur }
    if (r.kind === 'card') return { kind: 'card', ev: r.ev!, n: r.n!, from, dur }
    return { kind: r.kind, ev: r.ev!, photo: r.photo!, i: r.i!, from, dur }
  })
}

/** Quanto a música baixa durante um vídeo com som (fração do volume). */
export const DUCK_LEVEL = 0.2
const DUCK_RAMP = 15

/** Intervalos (fotogramas do vídeo inteiro) dos vídeos com som. */
export function soundRanges(segs: Seg[], sceneStart: number): [number, number][] {
  return segs
    .filter((s): s is MediaSeg => s.kind === 'video' && !!s.photo.sound)
    .map((s) => [sceneStart + s.from, sceneStart + s.from + Math.min(s.dur, clipFrames(s.photo))])
}

/** Fator do volume da música neste fotograma (1 = normal; DUCK_LEVEL durante os vídeos com som). */
export function duckFactor(frame: number, ranges: [number, number][]): number {
  let f = 1
  for (const [a, b] of ranges) {
    if (frame < a - DUCK_RAMP || frame > b + DUCK_RAMP) continue
    const inside = frame < a ? (frame - (a - DUCK_RAMP)) / DUCK_RAMP : frame > b ? (b + DUCK_RAMP - frame) / DUCK_RAMP : 1
    f = Math.min(f, 1 - (1 - DUCK_LEVEL) * Math.max(0, Math.min(1, inside)))
  }
  return f
}
