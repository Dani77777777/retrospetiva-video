import { describe, expect, it } from 'vitest'
import { preselect, scoreEvent } from './score'
import type { PhotoAnalysis, PhotoEntry } from './types'

const a = (x: Partial<PhotoAnalysis>): PhotoAnalysis => ({
  v: 2, mtimeMs: 1, sharp: 0.004, mean: 0.45, dark: 0.02, bright: 0.01, hash: '0123456789abcdef', faces: 2, faceArea: 0.03, aspect: 4 / 3, ...x,
})
const p = (id: string, an?: Partial<PhotoAnalysis>, takenAt = `2026-11-14T16:${id.padStart(2, '0')}:00`): PhotoEntry => ({
  id, path: id, name: `${id}.jpg`, size: 1, mtimeMs: 1, takenAt, dateSource: 'exif', eventId: 'e', suggestedEventId: null,
  analysis: an ? a(an) : undefined,
})
// hashes bem diferentes (para não contarem como repetidas)
const H = ['00ff00ff00ff00ff', 'ff00ff00ff00ff00', '0f0f0f0f0f0f0f0f', 'f0f0f0f0f0f0f0f0', '3333333333333333', 'cccccccccccccccc', 'aaaaaaaaaaaaaaaa', '5555555555555555']

describe('scoreEvent', () => {
  const photos = [
    p('1', { hash: H[0], faces: 4, faceArea: 0.08 }),
    p('2', { hash: H[1], faces: 0 }),
    p('3', { hash: H[2], sharp: 0.0004 }), // tremida (abaixo do mínimo)
    p('4', { hash: H[3], mean: 0.06, dark: 0.8 }), // muito escura
    p('5', { hash: H[4], mean: 0.93, bright: 0.5 }), // queimada
    p('6', { hash: '00ff00ff00ff00fe', faces: 1 }), // quase igual à 1 (rajada)
    p('7', { hash: H[5], sharp: 0.0025 }), // abaixo do mínimo absoluto (0,003)
    p('8'), // sem análise
  ]
  const s = scoreEvent(photos, 30)

  it('põe de parte tremidas, escuras, queimadas e repetidas', () => {
    expect(s.get('3')!.flags).toContain('tremida')
    expect(s.get('7')!.flags).toContain('tremida')
    expect(s.get('4')!.flags).toContain('escura')
    expect(s.get('5')!.flags).toContain('queimada')
    expect(s.get('6')!.flags).toEqual(['repetida'])
    expect(s.get('6')!.duplicateOf).toBe('1')
  })
  it('caras contam: a foto com 4 caras fica acima da sem caras', () => {
    expect(s.get('1')!.score).toBeGreaterThan(s.get('2')!.score)
    expect(s.get('1')!.score).toBeLessThanOrEqual(10)
  })
  it('candidatas: só as sem nada contra; a sem análise fica de fora', () => {
    expect([...s.values()].filter((x) => x.candidate).map((x) => x.id).sort()).toEqual(['1', '2'])
    expect(s.get('8')).toMatchObject({ score: 0, candidate: false, flags: [] })
  })
  it('respeita o máximo de candidatas', () => {
    const many = Array.from({ length: 8 }, (_, i) => p(String(i + 1), { hash: H[i], faces: i }))
    const r = scoreEvent(many, 3)
    expect([...r.values()].filter((x) => x.candidate)).toHaveLength(3)
  })
})

describe('preselect', () => {
  it('a melhor de cada parte do evento (início, meio, fim), pela ordem, e a capa é a melhor', () => {
    const many = Array.from({ length: 6 }, (_, i) => p(String(i + 1), { hash: H[i], faces: 6 - i }))
    const s = scoreEvent(many, 30)
    const r = preselect(many, s, 3)
    expect(r.chosen).toEqual(['1', '3', '5'])
    expect(r.cover).toBe('1')
  })
  it('sem hora (WhatsApp): a ordem do nome conta como linha do tempo (WA9 antes de WA10)', () => {
    const list = ['WA9', 'WA10', 'WA11', 'WA12'].map((name, i) => ({ ...p(String(i + 1), { hash: H[i], faces: i === 3 ? 5 : 1 }, '2026-11-14'), name: `IMG-20261114-${name}.jpg` }))
    const r = preselect(list, scoreEvent(list, 30), 2)
    expect(r.chosen).toEqual(['1', '4'])
  })
  it('evita duas parecidas (mesmo enquadramento) quando há alternativas', () => {
    const list = [
      p('1', { hash: '00ff00ff00ff00ff', faces: 5 }),
      p('2', { hash: '00ff00ff00ff0f0f', faces: 5 }), // 8 bits da 1: parecida, não repetida
      p('3', { hash: 'cccccccccccccccc', faces: 1 }),
    ]
    const s = scoreEvent(list, 30)
    expect(s.get('2')!.flags).toEqual([])
    expect(preselect(list, s, 2).chosen).toEqual(['1', '3'])
    expect(preselect(list, s, 3).chosen).toEqual(['1', '2', '3']) // faltam fotos: entra na mesma
  })
  it('sem candidatas: nada escolhido', () => {
    expect(preselect([p('1', { sharp: 0.0001 })], scoreEvent([p('1', { sharp: 0.0001 })], 30), 4)).toEqual({ chosen: [], cover: null })
  })
})
