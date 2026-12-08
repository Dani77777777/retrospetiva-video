import { describe, expect, it } from 'vitest'
import { dateFromFilename, exifToLocal, formatEventDate, suggestEvent } from './dates'
import type { ClubEvent } from './types'

describe('dateFromFilename', () => {
  it.each([
    ['IMG-20261114-WA0201.jpg', '2026-11-14'],
    ['VID-20261114-WA0007.mp4', '2026-11-14'],
    ['IMG_20261114_153012.jpg', '2026-11-14T15:30:12'],
    ['PXL_20261114_153012345.jpg', '2026-11-14T15:30:12'],
    ['20261114_153012.jpg', '2026-11-14T15:30:12'],
    ['Screenshot_20261114-153012.png', '2026-11-14T15:30:12'],
    ['WhatsApp Image 2026-11-14 at 15.30.12.jpeg', '2026-11-14T15:30:12'],
    ['WhatsApp Image 2026-11-14 at 15.30.12 (1).jpeg', '2026-11-14T15:30:12'],
    ['Foto 2026-11-14.jpg', '2026-11-14'],
  ])('%s → %s', (name, expected) => {
    expect(dateFromFilename(name)).toBe(expected)
  })
  it.each(['foto1_lukeny.jpeg', 'vitoria, VanaCamp.jpeg', 'IMG_9999.JPG', 'DSC01234.jpg', 'IMG-20261341-WA0001.jpg', '1234567890123.jpg'])('sem data: %s', (name) => {
    expect(dateFromFilename(name)).toBeNull()
  })
})

describe('exifToLocal', () => {
  it('lê o texto EXIF e a Date do exifr (hora local tal e qual)', () => {
    expect(exifToLocal('2026:11:14 15:30:12')).toBe('2026-11-14T15:30:12')
    expect(exifToLocal(new Date(Date.UTC(2026, 10, 14, 15, 30, 12)))).toBe('2026-11-14T15:30:12')
    expect(exifToLocal('0000:00:00 00:00:00')).toBeNull()
    expect(exifToLocal(null)).toBeNull()
  })
})

const ev = (id: string, start: string, end: string | null = null): ClubEvent => ({ id, title: id, location: null, start, end })
// Novembro: Lisboa = UTC. Julho: Lisboa = UTC+1.
const events = [
  ev('ja', '2026-11-14T16:00:00Z', '2026-11-14T17:30:00Z'),
  ev('manha', '2026-11-14T09:00:00Z', '2026-11-14T11:00:00Z'),
  ev('acampamento', '2026-07-30T08:00:00Z', '2026-08-02T15:00:00Z'),
  ev('noite', '2026-03-07T23:30:00Z'), // 23:30 em Lisboa
]

describe('suggestEvent', () => {
  it('foto do WhatsApp (só data) num dia com dois eventos: o primeiro do dia', () => {
    expect(suggestEvent('2026-11-14', events)).toBe('manha')
  })
  it('com hora: o evento mais perto dessa hora', () => {
    expect(suggestEvent('2026-11-14T16:45:00', events)).toBe('ja')
    expect(suggestEvent('2026-11-14T10:10:00', events)).toBe('manha')
    expect(suggestEvent('2026-11-14T15:00:00', events)).toBe('ja')
  })
  it('eventos de vários dias contam todos os dias', () => {
    expect(suggestEvent('2026-07-31', events)).toBe('acampamento')
    expect(suggestEvent('2026-08-02T18:00:00', events)).toBe('acampamento')
    expect(suggestEvent('2026-08-03', events)).toBeNull()
  })
  it('usa o dia em hora de Lisboa (evento às 23:30 de Lisboa)', () => {
    expect(suggestEvent('2026-03-07T23:45:00', events)).toBe('noite')
    expect(suggestEvent('2026-03-08', events)).toBeNull()
  })
  it('noutro fuso (Açores = UTC-1): o evento das 00:30 UTC é no dia anterior', () => {
    const az = [ev('cedo', '2026-11-15T00:30:00Z')]
    expect(suggestEvent('2026-11-14T23:40:00', az, 'Atlantic/Azores')).toBe('cedo')
    expect(suggestEvent('2026-11-14T23:40:00', az, 'Europe/Lisbon')).toBeNull()
  })
  it('sem data ou sem evento nesse dia: null', () => {
    expect(suggestEvent(null, events)).toBeNull()
    expect(suggestEvent('2026-05-01', events)).toBeNull()
  })
})

describe('formatEventDate', () => {
  it('um dia e vários dias, em pt-PT', () => {
    expect(formatEventDate(events[0])).toBe('14 de novembro de 2026')
    expect(formatEventDate(events[2])).toBe('30 de julho a 2 de agosto de 2026')
    expect(formatEventDate(ev('x', '2026-05-01T09:00:00Z', '2026-05-03T09:00:00Z'))).toBe('1–3 de maio de 2026')
  })
})
