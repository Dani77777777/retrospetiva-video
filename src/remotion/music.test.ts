import { describe, expect, it } from 'vitest'
import { localGap, type BeatInfo } from '../shared/beat'
import { musicBeats, musicMissing, musicSeconds, placeTracks, trackVolume } from './music'
import { FPS } from './props'

const t = (durationInSeconds: number, beat: BeatInfo | null = null) => ({ src: String(durationInSeconds), durationInSeconds, beat })
const beat = (step: number, seconds: number, confidence = 0.3): BeatInfo => ({
  bpm: 60 / step, beats: Array.from({ length: Math.floor(seconds / step) }, (_, i) => i * step), downbeat: 0, confidence,
})
/** Volume de todas as músicas somadas em potência, num fotograma do vídeo. */
const power = (list: ReturnType<typeof placeTracks>, f: number) =>
  list.filter((p) => f >= p.from && f < p.from + p.frames).reduce((s, p) => s + trackVolume(p, f - p.from) ** 2, 0)

describe('uma música', () => {
  const total = 150 * FPS
  it('mais comprida do que o vídeo: fade in de 2 s e fade out de 3 s no fim', () => {
    const [p] = placeTracks([t(200)], total)
    expect(p.frames).toBe(total)
    expect(trackVolume(p, 0)).toBe(0)
    expect(trackVolume(p, FPS)).toBeCloseTo(0.5)
    expect(trackVolume(p, 10 * FPS)).toBe(1)
    expect(trackVolume(p, total - 1.5 * FPS)).toBeCloseTo(0.5)
    expect(trackVolume(p, total)).toBe(0)
  })
  it('mais curta: acaba sozinha, e diz quanto falta', () => {
    const [p] = placeTracks([t(100)], total)
    expect(trackVolume(p, 99 * FPS)).toBe(1)
    expect(musicMissing([t(100)], total)).toBe(50)
    expect(musicMissing([t(149.5)], total)).toBe(0)
    expect(musicMissing([t(200)], total)).toBe(0)
  })
})

describe('várias músicas', () => {
  it('seguem pela ordem da lista, com 2 s misturados', () => {
    const p = placeTracks([t(60), t(40), t(90)], 150 * FPS)
    expect(p.map((x) => [x.index, x.from / FPS])).toEqual([[0, 0], [1, 58], [2, 96]])
    expect(p[2].from + p[2].frames).toBe(150 * FPS)
    expect(musicSeconds([t(60), t(40), t(90)])).toBe(186)
    expect(musicMissing([t(60), t(40)], 150 * FPS)).toBe(52)
  })
  it('na passagem o som não vai abaixo nem há silêncio', () => {
    const p = placeTracks([t(60), t(40), t(90)], 150 * FPS)
    for (let f = 3 * FPS; f < 147 * FPS; f++) expect(power(p, f)).toBeCloseTo(1, 5)
  })
  it('as que começariam no fim do vídeo não entram', () => {
    expect(placeTracks([t(200), t(60)], 150 * FPS)).toHaveLength(1)
    const p = placeTracks([t(149.5), t(60)], 150 * FPS)
    expect(p).toHaveLength(1)
    expect(p[0].fadeOut).toBe(0)
  })
  it('músicas muito curtas: a mistura encolhe e nada fica negativo', () => {
    const p = placeTracks([t(3), t(1), t(0.5), t(2)], 60 * FPS)
    expect(p).toHaveLength(4)
    for (const x of p) expect(x.fadeIn + x.fadeOut).toBeLessThanOrEqual(x.frames)
    for (let i = 1; i < p.length; i++) expect(p[i].from).toBeGreaterThan(p[i - 1].from)
  })
  it('sem músicas', () => {
    expect(placeTracks([], 100)).toEqual([])
    expect(musicSeconds([])).toBe(0)
  })
})

describe('ritmo de várias músicas', () => {
  it('cada uma dá as suas batidas, no sítio onde toca, sem se misturarem', () => {
    const m = musicBeats([t(60, beat(0.5, 60)), t(60, beat(0.4, 60))])!
    expect(m.beats.every((b, i) => i === 0 || b > m.beats[i - 1])).toBe(true)
    expect(m.beats).toContain(58.5) // ainda manda a primeira (a passagem vai dos 58 aos 60 s)
    expect(m.beats.find((b) => b >= 59)).toBeCloseTo(58 + 0.4 * 3)
    expect(m.bars[1] - m.bars[0]).toBeCloseTo(2)
    expect(m.bars.at(-1)! - m.bars.at(-2)!).toBeCloseTo(1.6)
  })
  it('uma sem ritmo no meio deixa um buraco; todas sem ritmo: null', () => {
    const m = musicBeats([t(30, beat(0.5, 30)), t(30), t(30, beat(0.5, 30))])!
    expect(m.beats.filter((b) => b > 30 && b < 56)).toEqual([])
    expect(m.beats.some((b) => b > 60)).toBe(true)
    expect(musicBeats([t(30), t(30, beat(0.5, 30, 0.01))])).toBeNull()
  })
  it('localGap: o intervalo do sítio, mesmo ao lado de um buraco ou de uma emenda', () => {
    const list = [0, 10, 20, 30, 100, 116, 132, 148]
    expect(localGap(list, 12, 99)).toBe(10)
    expect(localGap(list, 60, 99)).toBe(16)
    expect(localGap(list, 120, 99)).toBe(16)
    expect(localGap([0, 10, 20, 21, 31, 41], 20, 99)).toBe(10)
    expect(localGap([5], 5, 99)).toBe(99)
  })
})
