// Datas das fotos e sugestão de evento. Lógica pura (testada em dates.test.ts).
import type { ClubEvent } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

function valid(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): boolean {
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return false
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

const local = (y: number, mo: number, d: number, time?: [number, number, number]) =>
  `${y}-${pad(mo)}-${pad(d)}` + (time ? `T${pad(time[0])}:${pad(time[1])}:${pad(time[2])}` : '')

/**
 * Data no nome do ficheiro (as fotos do WhatsApp não têm EXIF). Exemplos:
 * IMG-20261114-WA0201.jpg · IMG_20261114_153012.jpg · PXL_20261114_153012345.jpg ·
 * 20261114_153012.jpg (Samsung) · Screenshot_20261114-153012.png ·
 * WhatsApp Image 2026-11-14 at 15.30.12.jpeg · Foto 2026-11-14 15 30 12.jpg
 */
export function dateFromFilename(name: string): string | null {
  const base = name.replace(/\.[^.]+$/, '')
  // "2026-11-14 at 15.30.12" / "2026-11-14 15.30.12" / "2026-11-14_15-30-12"
  let m = /(20\d{2})-(\d{2})-(\d{2})(?:(?: at |[ _T])(\d{2})[.:_ -](\d{2})[.:_ -](\d{2}))?/.exec(base)
  if (m) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]]
    const t = m[4] ? ([+m[4], +m[5], +m[6]] as [number, number, number]) : undefined
    if (valid(y, mo, d, ...(t ?? []))) return local(y, mo, d, t)
  }
  // "20261114_153012", "20261114-153012", "20261114" (com algo à volta que não seja dígito)
  // (o Pixel junta os milissegundos à hora: PXL_20261114_153012345)
  m = /(?<!\d)(20\d{2})(\d{2})(\d{2})(?:[_-]?(\d{2})(\d{2})(\d{2})(?:\d{1,3})?)?(?!\d)/.exec(base)
  if (m) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]]
    const t = m[4] ? ([+m[4], +m[5], +m[6]] as [number, number, number]) : undefined
    if (t && valid(y, mo, d, ...t)) return local(y, mo, d, t)
    if (valid(y, mo, d)) return local(y, mo, d)
  }
  return null
}

/** Date do EXIF (DateTimeOriginal, sem fuso) → "AAAA-MM-DDTHH:MM:SS". */
export function exifToLocal(d: Date | string | null | undefined): string | null {
  if (!d) return null
  if (typeof d === 'string') {
    const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(d)
    return m && valid(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]) ? local(+m[1], +m[2], +m[3], [+m[4], +m[5], +m[6]]) : null
  }
  if (Number.isNaN(d.getTime())) return null
  // O exifr devolve a hora local da máquina como se fosse UTC: ler os campos UTC tal e qual.
  const y = d.getUTCFullYear(), mo = d.getUTCMonth() + 1, day = d.getUTCDate()
  return valid(y, mo, day) ? local(y, mo, day, [d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()]) : null
}

/** Instante ISO (UTC) → data e hora locais "AAAA-MM-DDTHH:MM:SS" no fuso dado. */
export function isoToZoned(iso: string, timeZone: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]),
  )
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`
}

/**
 * Evento sugerido para uma foto: o que acontece no dia em que foi tirada (os eventos de
 * vários dias contam todos os dias). Se houver vários nesse dia e a foto tiver hora,
 * fica o mais perto dessa hora; sem hora, o primeiro do dia.
 */
export function suggestEvent(takenAt: string | null, events: ClubEvent[], timeZone = 'Europe/Lisbon'): string | null {
  if (!takenAt) return null
  const day = takenAt.slice(0, 10)
  const hasTime = takenAt.length > 10
  const t = hasTime ? Date.parse(takenAt + 'Z') : NaN // comparar como "hora local" nos dois lados
  let best: { id: string; dist: number } | null = null
  for (const e of events) {
    const startL = isoToZoned(e.start, timeZone)
    const endL = isoToZoned(e.end ?? e.start, timeZone)
    if (day < startL.slice(0, 10) || day > endL.slice(0, 10)) continue
    let dist = 0
    if (hasTime) {
      const s = Date.parse(startL + 'Z'), en = Date.parse(endL + 'Z')
      dist = t < s ? s - t : t > en ? t - en : 0
    } else {
      dist = Date.parse(startL + 'Z') // sem hora: o primeiro do dia
    }
    if (!best || dist < best.dist) best = { id: e.id, dist }
  }
  return best?.id ?? null
}

/** "14 de novembro de 2026" (ou "14–16 de novembro de 2026" nos eventos de vários dias). */
export function formatEventDate(e: ClubEvent, timeZone = 'Europe/Lisbon'): string {
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-PT', { timeZone, ...opts }).format(new Date(iso))
  const s = isoToZoned(e.start, timeZone).slice(0, 10)
  const en = e.end ? isoToZoned(e.end, timeZone).slice(0, 10) : s
  if (s === en) return fmt(e.start, { day: 'numeric', month: 'long', year: 'numeric' })
  if (s.slice(0, 7) === en.slice(0, 7)) return `${+s.slice(8)}–${fmt(e.end!, { day: 'numeric', month: 'long', year: 'numeric' })}`
  return `${fmt(e.start, { day: 'numeric', month: 'long' })} a ${fmt(e.end!, { day: 'numeric', month: 'long', year: 'numeric' })}`
}
