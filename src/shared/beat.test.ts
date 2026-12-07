import { describe, expect, it } from 'vitest'
import { barTimes, beatTimes, beatUsable, detectBeat } from './beat'

const SR = 11025

/** Gerador pseudo-aleatório com semente (os testes dão sempre o mesmo resultado). */
function rng(seed: number) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1
}

/**
 * Música sintética: bombo (60 Hz) em cada batida, mais forte no início do compasso
 * (batida `accent` de cada 4), prato (ruído curto) nos contratempos e ruído de fundo.
 */
function song({ bpm, offset, seconds, accent, drift = 0 }: { bpm: number; offset: number; seconds: number; accent: number; drift?: number }) {
  const x = new Float32Array(SR * seconds)
  const r = rng(42)
  for (let i = 0; i < x.length; i++) x[i] = r() * 0.02
  const times: number[] = []
  let period = 60 / bpm
  for (let k = 0, t = offset; t < seconds; k++, t += period, period = 60 / (bpm + drift * (t / seconds))) {
    times.push(t)
    const start = Math.round(t * SR)
    const amp = k % 4 === accent ? 0.9 : 0.45
    for (let i = 0; i < SR * 0.12 && start + i < x.length; i++) {
      x[start + i] += amp * Math.sin((2 * Math.PI * 60 * i) / SR) * Math.exp(-i / (SR * 0.04))
    }
    const hat = Math.round((t + period / 2) * SR)
    for (let i = 0; i < SR * 0.02 && hat + i < x.length; i++) x[hat + i] += r() * 0.25 * Math.exp(-i / (SR * 0.006))
  }
  return { x, times }
}

/** Fração das batidas verdadeiras com uma batida detetada a menos de 40 ms. */
const hitRate = (detected: number[], truth: number[]) =>
  truth.filter((t) => detected.some((d) => Math.abs(d - t) < 0.04)).length / truth.length

/** Diferença entre dois momentos, em fração de batida (0 = em cima). */
const phaseError = (a: number, b: number, bpm: number) => {
  const p = 60 / bpm
  const d = (((a - b) % p) + p) % p
  return Math.min(d, p - d) / p
}

describe('detectBeat', () => {
  it('100 BPM com a primeira batida aos 0,37 s', () => {
    const s = song({ bpm: 100, offset: 0.37, seconds: 40, accent: 2 })
    const b = detectBeat(s.x, SR)
    expect(b).not.toBeNull()
    expect(b!.bpm).toBeGreaterThan(99.4)
    expect(b!.bpm).toBeLessThan(100.6)
    expect(phaseError(b!.beats[0], 0.37, 100)).toBeLessThan(0.06)
    expect(hitRate(b!.beats, s.times)).toBeGreaterThan(0.95)
    expect(beatUsable(b)).toBe(true)
  })

  it('andamento a variar (ao vivo, 96 → 104 BPM): as batidas acompanham', () => {
    const s = song({ bpm: 96, offset: 0.2, seconds: 90, accent: 0, drift: 8 })
    const b = detectBeat(s.x, SR)!
    expect(hitRate(b.beats, s.times)).toBeGreaterThan(0.9)
  })

  it('128 BPM e o início do compasso certo', () => {
    const b = detectBeat(song({ bpm: 128, offset: 0.12, seconds: 40, accent: 1 }).x, SR)!
    expect(Math.abs(b.bpm - 128)).toBeLessThan(0.7)
    // O 1.º início de compasso tem de cair na batida com acento (0,12 + 1 batida).
    const firstBar = barTimes(b, 40)[0]
    expect(phaseError(firstBar, 0.12 + 60 / 128, 128 / 4)).toBeLessThan(0.06)
  })

  it('ruído sem ritmo: não é utilizável', () => {
    const r = rng(7)
    const x = new Float32Array(SR * 30)
    for (let i = 0; i < x.length; i++) x[i] = r() * 0.3
    expect(beatUsable(detectBeat(x, SR))).toBe(false)
  })

  it('música demasiado curta: null', () => {
    expect(detectBeat(new Float32Array(SR * 3), SR)).toBeNull()
  })
})

describe('grelha', () => {
  it('batidas e inícios de compasso', () => {
    const b = { bpm: 120, beats: [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75, 4.25, 4.75], downbeat: 1, confidence: 0.3 }
    expect(beatTimes(b, 2.3)).toEqual([0.25, 0.75, 1.25, 1.75, 2.25])
    expect(barTimes(b, 5)).toEqual([0.75, 2.75, 4.75])
  })
})
