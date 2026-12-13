import { describe, expect, it } from 'vitest'
import { clipFrames, duckFactor, DUCK_LEVEL, layoutOurYear, soundRanges, XF } from './ourYearLayout'
import { planVideo, ourYearMedia, FPS } from './timeline'
import { SCENES } from '../shared/scenes'
import { DEMO_HIGHLIGHTS } from '../shared/demo'
import type { OurYear, OurYearPhoto } from './props'

const photo = (): OurYearPhoto => ({ src: 'f.jpg', aspect: 4 / 3 })
const video = (duration: number, sound = false): OurYearPhoto => ({ src: 'v.mp4', aspect: 9 / 16, kind: 'video', duration, sound, poster: 'v.jpg' })
const year = (...events: OurYearPhoto[][]): OurYear => ({
  events: events.map((photos, i) => ({ id: `e${i}`, title: `Evento ${i}`, date: '1 de janeiro', location: null, photos, cover: 0 })),
})

/** Uma grelha de compassos a cada 2 s (para simular a música sincronizada). */
const bars = (every = 60) => (local: number, min = 0, max = Infinity) => {
  const b = Math.round(local / every) * every
  return b >= min && b <= max ? b : Math.min(max, Math.max(min, local))
}

describe('layoutOurYear', () => {
  it('os vídeos nunca duram mais do que o trecho, com ou sem compassos e esticada ou não', () => {
    const y = year([photo(), video(6), photo()], [video(4.5, true)], [video(8), photo(), photo()])
    for (const frames of [900, 1400, 2200]) {
      for (const bar of [undefined, bars()]) {
        const segs = layoutOurYear(y, frames, bar)
        for (const s of segs) {
          if (s.kind === 'video') expect(s.dur).toBeLessThanOrEqual(clipFrames(s.photo))
        }
        // Por ordem, sem buracos, e a última parte acaba no fim da cena.
        for (let k = 1; k < segs.length; k++) expect(segs[k].from).toBeGreaterThan(segs[k - 1].from)
        expect(segs[segs.length - 1].from + segs[segs.length - 1].dur).toBe(frames)
      }
    }
  })
  it('com a cena esticada, são as fotos que ficam mais tempo', () => {
    const y = year([photo(), video(5), photo()])
    const segs = layoutOurYear(y, 1200)
    const v = segs.find((s) => s.kind === 'video')!
    const p = segs.find((s) => s.kind === 'photo')!
    expect(v.dur).toBe(clipFrames(v.kind === 'video' ? v.photo : photo()))
    expect(p.dur).toBeGreaterThan(5 * FPS)
  })
  it('a duração base da cena conta os trechos de vídeo pela duração deles', () => {
    const ids = SCENES.map((s) => s.id)
    const withVideo = planVideo(DEMO_HIGHLIGHTS, ids, null, 'full', ourYearMedia(year([photo(), video(10)])))
    const onlyPhoto = planVideo(DEMO_HIGHLIGHTS, ids, null, 'full', ourYearMedia(year([photo()])))
    const a = withVideo.scenes.find((s) => s.id === 'nossoano')!.frames
    const b = onlyPhoto.scenes.find((s) => s.id === 'nossoano')!.frames
    expect(a).toBeGreaterThan(b)
  })
})

describe('música durante os vídeos com som', () => {
  it('baixa só durante os vídeos com som, com rampas suaves', () => {
    const y = year([photo(), video(6, true), photo(), video(6, false)])
    const segs = layoutOurYear(y, 1500)
    const ranges = soundRanges(segs, 1000)
    expect(ranges).toHaveLength(1)
    const [a, b] = ranges[0]
    expect(b - a).toBeLessThanOrEqual(6 * FPS)
    expect(duckFactor(a + 20, ranges)).toBeCloseTo(DUCK_LEVEL)
    expect(duckFactor(a - 100, ranges)).toBe(1)
    const mid = duckFactor(a - 7, ranges)
    expect(mid).toBeGreaterThan(DUCK_LEVEL)
    expect(mid).toBeLessThan(1)
    expect(XF).toBeGreaterThan(0)
  })
})
