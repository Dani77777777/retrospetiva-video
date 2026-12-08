import { describe, expect, it } from 'vitest'
import { DEMO_HIGHLIGHTS } from '../shared/demo'
import { SCENES } from '../shared/scenes'
import { FPS, formatDuration, musicTooShort, musicVolume, planForProps, planVideo, TRANSITION_FRAMES } from './timeline'

const ALL = SCENES.map((s) => s.id)

describe('planVideo', () => {
  it('com todos os dados fica entre 2 e 3 minutos', () => {
    const p = planVideo(DEMO_HIGHLIGHTS, ALL)
    expect(p.scenes.map((s) => s.id)).toEqual(ALL.filter((id) => id !== 'nossoano')) // sem fotos, sem a cena das fotos
    expect(p.totalFrames).toBeGreaterThanOrEqual(120 * FPS)
    expect(p.totalFrames).toBeLessThanOrEqual(180 * FPS)
    expect(p.short).toBe(false)
  })

  it('com poucas cenas estica até aos 2 minutos', () => {
    const p = planVideo(DEMO_HIGHLIGHTS, ['abertura', 'numeros', 'recordes', 'podio', 'fecho'])
    expect(p.totalFrames).toBeGreaterThanOrEqual(120 * FPS - 1)
  })

  it('sem dados nenhuns não estica de mais e avisa que é curto', () => {
    const p = planVideo({}, ALL)
    expect(p.scenes.map((s) => s.id)).toEqual(['abertura', 'fecho'])
    expect(p.short).toBe(true)
    expect(p.totalFrames).toBeLessThan(60 * FPS)
  })

  it('a abertura entra sempre, mesmo desligada', () => {
    const p = planVideo(DEMO_HIGHLIGHTS, ['podio'])
    expect(p.scenes[0].id).toBe('abertura')
    expect(p.scenes.map((s) => s.id)).toEqual(['abertura', 'podio'])
  })

  it('cenas desligadas e cenas sem dados não entram', () => {
    const p = planVideo({ ...DEMO_HIGHLIGHTS, games: [], most_plays: null }, ALL.filter((id) => id !== 'familias'))
    expect(p.scenes.map((s) => s.id)).not.toContain('jogos')
    expect(p.scenes.map((s) => s.id)).not.toContain('familias')
  })
})

describe('formatDuration', () => {
  it('formata minutos e segundos', () => {
    expect(formatDuration(157 * FPS)).toBe('2:37')
    expect(formatDuration(65 * FPS)).toBe('1:05')
  })
})

describe('musicVolume', () => {
  const total = 150 * FPS
  it('fade in nos primeiros 2 segundos', () => {
    expect(musicVolume(0, { totalFrames: total, musicSeconds: 200, volume: 0.8 })).toBe(0)
    expect(musicVolume(FPS, { totalFrames: total, musicSeconds: 200, volume: 0.8 })).toBeCloseTo(0.4)
    expect(musicVolume(10 * FPS, { totalFrames: total, musicSeconds: 200, volume: 0.8 })).toBeCloseTo(0.8)
  })
  it('música mais comprida: fade out até 0 no fim do vídeo', () => {
    expect(musicVolume(total - 3 * FPS, { totalFrames: total, musicSeconds: 200, volume: 1 })).toBeCloseTo(1)
    expect(musicVolume(total - 1.5 * FPS, { totalFrames: total, musicSeconds: 200, volume: 1 })).toBeCloseTo(0.5)
    expect(musicVolume(total, { totalFrames: total, musicSeconds: 200, volume: 1 })).toBe(0)
  })
  it('música mais curta: sem fade out (acaba sozinha)', () => {
    expect(musicVolume(total - FPS, { totalFrames: total, musicSeconds: 100, volume: 1 })).toBe(1)
  })
})

describe('musicTooShort', () => {
  it('avisa só quando a música acaba antes do vídeo', () => {
    expect(musicTooShort(100, 150 * FPS)).toBe(true)
    expect(musicTooShort(149.5, 150 * FPS)).toBe(false)
    expect(musicTooShort(200, 150 * FPS)).toBe(false)
  })
})

describe('sincronização com o ritmo', () => {
  // 120 BPM: uma batida a cada 0,5 s, compasso (4 batidas) a cada 2 s, a começar aos 0,3 s.
  const beats = Array.from({ length: 480 }, (_, i) => 0.3 + i * 0.5)
  const bars = beats.filter((_, i) => i % 4 === 0)
  const ALL_IDS = SCENES.map((s) => s.id)

  it('cada corte (meio da transição) e o fim caem num início de compasso', () => {
    const p = planVideo(DEMO_HIGHLIGHTS, ALL_IDS, { beats, bars })
    const barFrames = new Set(bars.map((t) => Math.round(t * FPS)))
    for (const s of p.scenes.slice(1)) expect(barFrames.has(s.start + TRANSITION_FRAMES / 2)).toBe(true)
    expect(barFrames.has(p.totalFrames)).toBe(true)
    expect(p.totalFrames).toBeGreaterThanOrEqual(120 * FPS)
    expect(p.totalFrames).toBeLessThanOrEqual(180 * FPS)
  })

  it('os cortes mexem no máximo um compasso em relação ao natural', () => {
    const natural = planVideo(DEMO_HIGHLIGHTS, ALL_IDS)
    const synced = planVideo(DEMO_HIGHLIGHTS, ALL_IDS, { beats, bars })
    synced.scenes.forEach((s, i) => expect(Math.abs(s.start - natural.scenes[i].start)).toBeLessThanOrEqual(2 * FPS))
  })

  it('música mais curta do que o vídeo: depois do fim da música fica como estava', () => {
    const shortBars = bars.filter((t) => t < 60)
    const natural = planVideo(DEMO_HIGHLIGHTS, ALL_IDS)
    const synced = planVideo(DEMO_HIGHLIGHTS, ALL_IDS, { beats: beats.filter((t) => t < 60), bars: shortBars })
    const last = synced.scenes[synced.scenes.length - 1]
    expect(Math.abs(last.start - natural.scenes[natural.scenes.length - 1].start)).toBeLessThanOrEqual(2 * FPS)
    expect(synced.totalFrames).toBeGreaterThan(120 * FPS)
  })

  it('planForProps só sincroniza com o interruptor ligado e ritmo detetado', () => {
    const music = { src: 'x', durationInSeconds: 240, volume: 1, beat: { bpm: 120, beats, downbeat: 0, confidence: 0.3 } }
    const base = { highlights: DEMO_HIGHLIGHTS, scenes: ALL_IDS, music }
    expect(planForProps({ ...base, syncToMusic: true }).bars.length).toBeGreaterThan(0)
    expect(planForProps({ ...base, syncToMusic: false }).bars.length).toBe(0)
    expect(planForProps({ ...base, syncToMusic: true, music: { ...music, beat: { ...music.beat, confidence: 0.01 } } }).bars.length).toBe(0)
  })
})

describe('versão curta (estado do WhatsApp)', () => {
  const ALL_IDS = SCENES.map((s) => s.id)
  it('só abertura, números, pódio e fecho, entre 45 e 58 s', () => {
    const p = planVideo(DEMO_HIGHLIGHTS, ALL_IDS, null, 'short')
    expect(p.scenes.map((s) => s.id)).toEqual(['abertura', 'numeros', 'podio', 'fecho'])
    expect(p.totalFrames).toBeGreaterThanOrEqual(45 * FPS)
    expect(p.totalFrames).toBeLessThanOrEqual(58 * FPS)
  })
  it('com a música sincronizada nunca passa dos 58 s', () => {
    for (const bpm of [70, 96, 120, 128, 150, 174]) {
      const period = 60 / bpm
      const beats = Array.from({ length: 400 }, (_, i) => 0.21 + i * period)
      const bars = beats.filter((_, i) => i % 4 === 0)
      const p = planVideo(DEMO_HIGHLIGHTS, ALL_IDS, { beats, bars }, 'short')
      expect(p.totalFrames).toBeLessThanOrEqual(58 * FPS)
      expect(p.totalFrames).toBeGreaterThanOrEqual(40 * FPS)
    }
  })
  it('a completa com qualquer andamento fica até 3 minutos', () => {
    for (const bpm of [70, 96, 128, 174]) {
      const period = 60 / bpm
      const beats = Array.from({ length: 600 }, (_, i) => 0.21 + i * period)
      const bars = beats.filter((_, i) => i % 4 === 0)
      expect(planVideo(DEMO_HIGHLIGHTS, ALL_IDS, { beats, bars }).totalFrames).toBeLessThanOrEqual(180 * FPS)
    }
  })
})

describe('cena "O nosso ano" (fotos dos eventos)', () => {
  const ALL_IDS = SCENES.map((s) => s.id)
  it('entra a seguir aos números só com fotos, e o vídeo passa a 3–5 minutos', () => {
    const p = planVideo(DEMO_HIGHLIGHTS, ALL_IDS, null, 'full', [4, 0, 3, 4])
    expect(p.scenes.map((s) => s.id).slice(0, 3)).toEqual(['abertura', 'numeros', 'nossoano'])
    expect(p.totalFrames).toBeGreaterThanOrEqual(180 * FPS)
    expect(p.totalFrames).toBeLessThanOrEqual(300 * FPS)
    expect(p.long).toBe(false)
    expect(p.maxSeconds).toBe(300)
  })
  it('sem fotos (ou desligada) não entra e fica nos 2–3 minutos', () => {
    expect(planVideo(DEMO_HIGHLIGHTS, ALL_IDS, null, 'full', [0, 0]).scenes.map((s) => s.id)).not.toContain('nossoano')
    const off = planVideo(DEMO_HIGHLIGHTS, ALL_IDS.filter((id) => id !== 'nossoano'), null, 'full', [4, 4])
    expect(off.scenes.map((s) => s.id)).not.toContain('nossoano')
    expect(off.maxSeconds).toBe(180)
  })
  it('fotos a mais: passa dos 5 minutos e avisa', () => {
    const p = planVideo(DEMO_HIGHLIGHTS, ALL_IDS, null, 'full', Array(20).fill(8))
    expect(p.long).toBe(true)
  })
  it('a versão curta nunca leva a cena das fotos', () => {
    expect(planVideo(DEMO_HIGHLIGHTS, ALL_IDS, null, 'short', [4, 4]).scenes.map((s) => s.id)).not.toContain('nossoano')
  })
})

describe('arredondamentos', () => {
  it('esticado até ao mínimo, nunca fica um fotograma abaixo (3:00 e não 2:59)', () => {
    const ALL_IDS = SCENES.map((s) => s.id)
    for (const fotos of [[1], [4], [2, 3], [4, 1, 2]]) {
      const p = planVideo(DEMO_HIGHLIGHTS, ALL_IDS.filter((id) => !['jogos', 'recordes'].includes(id)), null, 'full', fotos)
      if (!p.short) expect(p.totalFrames).toBeGreaterThanOrEqual(180 * FPS)
    }
    expect(formatDuration(planVideo(DEMO_HIGHLIGHTS, ALL_IDS, null, 'full', [4]).totalFrames)).not.toBe('2:59')
  })
})
