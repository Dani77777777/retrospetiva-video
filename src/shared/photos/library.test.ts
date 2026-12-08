import { describe, expect, it } from 'vitest'
import { applySuggestions, autoSelect, confirmSuggestions, countPhotos, markPhotos, mergeScanned, removePhotos, setSelection } from './library'
import { DEFAULT_PHOTO_SETTINGS, type ClubEvent, type PhotoEntry, type PhotoLibrary } from './types'

const photo = (id: string, extra: Partial<PhotoEntry> = {}): PhotoEntry => ({
  id, path: `D:/fotos/${id}.jpg`, name: `${id}.jpg`, size: 1000 + id.length, mtimeMs: 1,
  takenAt: null, dateSource: null, eventId: null, suggestedEventId: null, ...extra,
})
const lib = (photos: PhotoEntry[], selection: PhotoLibrary['selection'] = {}): PhotoLibrary =>
  ({ version: 1, clubId: 'c', year: 2026, photos, selection, settings: DEFAULT_PHOTO_SETTINGS })
const events: ClubEvent[] = [
  { id: 'ja', title: 'JA', location: 'Igreja', start: '2026-11-14T16:00:00Z', end: '2026-11-14T17:30:00Z' },
  { id: 'camp', title: 'Acampamento', location: null, start: '2026-07-30T08:00:00Z', end: '2026-08-02T15:00:00Z' },
]

describe('mergeScanned', () => {
  it('acrescenta fotos novas e não repete as que já lá estão', () => {
    const r = mergeScanned(lib([photo('a')]), [photo('a'), photo('b')], new Set())
    expect(r.added).toBe(1)
    expect(r.duplicates).toBe(1)
    expect(r.library.photos.map((p) => p.id)).toEqual(['a', 'b'])
  })
  it('foto em falta que aparece noutra pasta: volta a ligar, com as marcações', () => {
    const before = lib([photo('a', { eventId: 'ja' })], { ja: { chosen: ['a'], cover: 'a' } })
    const moved = { ...photo('novo-id'), name: 'a.jpg', size: photo('a').size, path: 'E:/outra/a.jpg' }
    const r = mergeScanned(before, [moved], new Set(['a']))
    expect(r.relinked).toBe(1)
    expect(r.added).toBe(0)
    expect(r.library.photos[0]).toMatchObject({ id: 'a', path: 'E:/outra/a.jpg', eventId: 'ja' })
    expect(r.library.selection.ja.chosen).toEqual(['a'])
  })
})

describe('applySuggestions', () => {
  it('sugere pelo dia e não mexe nas confirmadas', () => {
    const l = lib([
      photo('wa', { takenAt: '2026-11-14', dateSource: 'nome' }),
      photo('ok', { takenAt: '2026-11-14', eventId: 'camp' }),
      photo('sem', {}),
      photo('tirada', { takenAt: '2026-11-14', noSuggestion: true }),
    ])
    const r = applySuggestions(l, events, 'Europe/Lisbon')
    expect(r.photos.map((p) => [p.id, p.eventId, p.suggestedEventId])).toEqual([
      ['wa', null, 'ja'], ['ok', 'camp', null], ['sem', null, null], ['tirada', null, null],
    ])
  })
  it('evento que desapareceu da época: a foto volta a ficar sem evento (ou com sugestão)', () => {
    const r = applySuggestions(lib([photo('x', { eventId: 'apagado', takenAt: '2026-07-31' })]), events, 'Europe/Lisbon')
    expect(r.photos[0]).toMatchObject({ eventId: null, suggestedEventId: 'camp' })
  })
})

describe('marcar, confirmar, tirar e remover', () => {
  const base = lib(
    [photo('a', { suggestedEventId: 'ja' }), photo('b', { eventId: 'ja' }), photo('c')],
    { ja: { chosen: ['b'], cover: 'b' } },
  )
  it('confirmar a sugestão', () => {
    const r = confirmSuggestions(base, ['a', 'c'])
    expect(r.photos.map((p) => p.eventId)).toEqual(['ja', 'ja', null])
  })
  it('marcar noutro evento tira a foto da escolha do evento antigo', () => {
    const r = markPhotos(base, ['b'], 'camp')
    expect(r.photos[1].eventId).toBe('camp')
    expect(r.selection.ja).toEqual({ chosen: [], cover: null })
  })
  it('tirar o evento: deixa de sugerir', () => {
    const r = markPhotos(base, ['a'], null)
    expect(r.photos[0]).toMatchObject({ eventId: null, suggestedEventId: null, noSuggestion: true })
  })
  it('remover da lista também tira da escolha', () => {
    const r = removePhotos(base, ['b'])
    expect(r.photos.map((p) => p.id)).toEqual(['a', 'c'])
    expect(r.selection.ja.chosen).toEqual([])
  })
  it('contagens para os filtros', () => {
    expect(countPhotos(base, new Set(['c']))).toEqual({ total: 3, pending: 1, none: 1, missing: 1, byEvent: { ja: 1 } })
  })
})

describe('escolha por evento', () => {
  const an = (sharp: number, hash: string, faces = 1) => ({ v: 2 as const, mtimeMs: 1, sharp, mean: 0.45, dark: 0, bright: 0, hash, faces, faceArea: 0.02, aspect: 1.33 })
  const hashes = ['00ff00ff00ff00ff', 'ff00ff00ff00ff00', '0f0f0f0f0f0f0f0f', 'f0f0f0f0f0f0f0f0', '3333333333333333', 'cccccccccccccccc']
  const photos = hashes.map((h, i) => photo(`p${i}`, { eventId: 'ja', takenAt: `2026-11-14T16:0${i}:00`, analysis: an(0.004, h, 6 - i) }))
  it('pré-seleciona automaticamente e não mexe quando o admin já escolheu', () => {
    const l1 = autoSelect(lib(photos), ['ja'])
    expect(l1.selection.ja.chosen).toEqual(['p0', 'p1', 'p3', 'p4'])
    expect(l1.selection.ja.auto).toBe(true)
    const l2 = setSelection(l1, 'ja', { chosen: ['p5', 'p4'] })
    expect(l2.selection.ja).toMatchObject({ chosen: ['p5', 'p4'], cover: 'p5', auto: false })
    expect(autoSelect(l2, ['ja'])).toBe(l2)
  })
  it('capa fora da escolha passa para a primeira', () => {
    const l = setSelection(lib(photos, { ja: { chosen: ['p0', 'p1'], cover: 'p1' } }), 'ja', { chosen: ['p0'] })
    expect(l.selection.ja.cover).toBe('p0')
  })
})
