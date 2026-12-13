import { describe, expect, it } from 'vitest'
import { bestWindow, clampClip, resolveClip, scoreSamples, videoScore } from './video'
import { autoSelect } from './library'
import { DEFAULT_PHOTO_SETTINGS, type PhotoEntry, type PhotoLibrary, type VideoSample } from './types'

/** Amostras a cada 0,5 s; `good(t)` diz se nesse momento o vídeo está bom. */
const samples = (duration: number, good: (t: number) => boolean): VideoSample[] => {
  const out: VideoSample[] = []
  for (let t = 0; t <= duration; t += 0.5) out.push(good(t) ? [t, 0.05, 0.5, 0.04] : [t, 0.004, 0.08, 0.3])
  return out
}

describe('scoreSamples', () => {
  it('nítido, bem exposto e com algum movimento é melhor do que escuro, mole e a abanar', () => {
    const [good, bad] = scoreSamples([[0, 0.05, 0.5, 0.04], [0.5, 0.004, 0.08, 0.3]])
    expect(good).toBeGreaterThan(0.8)
    expect(bad).toBeLessThan(0.3)
  })
  it('parado é razoável, mas pior do que com vida', () => {
    const [still, alive] = scoreSamples([[0, 0.05, 0.5, 0], [0.5, 0.05, 0.5, 0.05]])
    expect(still).toBeLessThan(alive)
    expect(still).toBeGreaterThan(0.6)
  })
})

describe('bestWindow', () => {
  it('encontra o melhor momento a meio de um vídeo comprido', () => {
    const s = samples(40, (t) => t >= 20 && t <= 27)
    const w = bestWindow(s, 40, 6)
    expect(w.duration).toBe(6)
    expect(w.start).toBeGreaterThanOrEqual(20)
    expect(w.start + w.duration).toBeLessThanOrEqual(27.01)
    expect(w.score).toBeGreaterThan(8)
  })
  it('com caras: prefere o momento com pessoas à paisagem igualmente nítida', () => {
    const s = samples(40, () => true) // tudo igualmente bom tecnicamente
    const faces: [number, number, number][] = []
    for (let t = 0; t <= 40; t += 1) faces.push([t, t >= 30 && t <= 37 ? 4 : 0, t >= 30 && t <= 37 ? 0.08 : 0])
    const w = bestWindow(s, 40, 6, faces)
    expect(w.start).toBeGreaterThanOrEqual(29.5)
    expect(w.start + w.duration).toBeLessThanOrEqual(37.6)
  })
  it('vídeo mais curto do que o trecho: entra quase inteiro', () => {
    const w = bestWindow(samples(4, () => true), 4, 6)
    expect(w.start).toBeLessThanOrEqual(0.5)
    expect(w.duration).toBeGreaterThanOrEqual(3.5)
    expect(w.start + w.duration).toBeLessThanOrEqual(4)
  })
  it('sem amostras: um pouco depois do início', () => {
    const w = bestWindow([], 30, 6)
    expect(w).toMatchObject({ duration: 6, score: 0 })
    expect(w.start).toBeGreaterThan(0)
    expect(w.start + 6).toBeLessThanOrEqual(30)
  })
})

describe('trechos', () => {
  const v = (extra: Partial<PhotoEntry> = {}): PhotoEntry => ({
    id: 'v', kind: 'video', path: 'D:/v.mp4', name: 'v.mp4', size: 1, mtimeMs: 7, takenAt: null, dateSource: null, eventId: 'ja', suggestedEventId: null,
    video: { duration: 30, width: 1080, height: 1920, hasAudio: true }, ...extra,
  })
  it('clampClip não deixa passar do fim nem dos limites', () => {
    expect(clampClip({ start: 28, duration: 6, sound: false }, 30)).toEqual({ start: 24, duration: 6, sound: false })
    expect(clampClip({ start: 0, duration: 60, sound: true }, 30)).toMatchObject({ duration: 15 })
    expect(clampClip({ start: 0, duration: 6, sound: false }, 1.5)).toMatchObject({ start: 0, duration: 1.5 })
  })
  it('sem escolha do admin segue a análise; com escolha, fica a do admin', () => {
    const analysed = v({ videoAnalysis: { v: 1, mtimeMs: 7, samples: samples(30, (t) => t >= 10 && t <= 17) } })
    const auto = resolveClip(analysed)!
    expect(auto.start).toBeGreaterThanOrEqual(10)
    expect(auto.sound).toBe(false)
    expect(resolveClip({ ...analysed, clip: { start: 2, duration: 4, sound: true, manual: true } })).toEqual({ start: 2, duration: 4, sound: true, manual: true })
    // Só o som (sem mexer no trecho): continua a seguir a análise.
    expect(resolveClip({ ...analysed, clip: { start: 0, duration: 6, sound: true } })).toMatchObject({ start: auto.start, sound: true })
  })
  it('análise de outra versão do ficheiro não conta', () => {
    expect(videoScore(v({ videoAnalysis: { v: 1, mtimeMs: 1, samples: samples(30, () => true) } }))).toBeNull()
  })
})

describe('autoSelect com vídeos', () => {
  const photo = (id: string, takenAt: string): PhotoEntry => ({
    id, path: `D:/${id}.jpg`, name: `${id}.jpg`, size: 1, mtimeMs: 1, takenAt, dateSource: 'exif', eventId: 'ja', suggestedEventId: null,
    analysis: { v: 2, mtimeMs: 1, sharp: 0.03, mean: 0.5, dark: 0, bright: 0, hash: id === 'a' ? '0000000000000000' : 'ffffffffffffffff', faces: 2, faceArea: 0.1, aspect: 4 / 3 },
  })
  const video = (id: string, takenAt: string, good: boolean): PhotoEntry => ({
    id, kind: 'video', path: `D:/${id}.mp4`, name: `${id}.mp4`, size: 1, mtimeMs: 1, takenAt, dateSource: 'exif', eventId: 'ja', suggestedEventId: null,
    video: { duration: 20, width: 1920, height: 1080, hasAudio: true },
    videoAnalysis: { v: 1, mtimeMs: 1, samples: samples(20, () => good) },
  })
  const lib = (photos: PhotoEntry[]): PhotoLibrary => ({ version: 1, clubId: 'c', year: 2026, photos, selection: {}, settings: DEFAULT_PHOTO_SETTINGS })

  it('junta o melhor vídeo às fotos, pela ordem do evento', () => {
    const l = lib([photo('a', '2026-11-14T15:00:00'), video('bom', '2026-11-14T15:30:00', true), video('mau', '2026-11-14T15:40:00', false), photo('c', '2026-11-14T16:00:00')])
    const r = autoSelect(l, ['ja'])
    expect(r.selection.ja.chosen).toEqual(['a', 'bom', 'c'])
    expect(r.selection.ja.cover).not.toBe('bom') // a capa é uma foto
  })
  it('evento só com vídeos: entra o vídeo e é a capa', () => {
    const r = autoSelect(lib([video('v1', '2026-11-14T15:30:00', true)]), ['ja'])
    expect(r.selection.ja).toMatchObject({ chosen: ['v1'], cover: 'v1', auto: true })
  })
  it('vídeos fracos não entram sozinhos', () => {
    const r = autoSelect(lib([video('mau', '2026-11-14T15:30:00', false)]), ['ja'])
    expect(r.selection.ja?.chosen ?? []).toEqual([])
  })
})
