import { nativeImage } from 'electron'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { clubsDir, userDir } from './paths'
import { readSettings, sessionClear, updateSettings, type StoredCustomClub } from './store'
import { checkPublicKey, normalizeSiteUrl, normalizeSupabaseUrl, projectRef } from '../shared/club-validation'
import type { Club, ClubFileEntry, CustomClubInput } from '../shared/types'

const MAX_LOGO_PX = 1024
const GENERIC_LOGO = 'desbravadores.png'

/** Imagem → data URL PNG, reduzida a 1024 px no máximo (para não pesar no vídeo). */
function imageToDataUrl(file: string): string | null {
  if (!existsSync(file)) return null
  const ext = extname(file).toLowerCase()
  if (ext === '.svg') return `data:image/svg+xml;base64,${readFileSync(file).toString('base64')}`
  let img = nativeImage.createFromPath(file)
  if (img.isEmpty()) return null
  const { width, height } = img.getSize()
  if (Math.max(width, height) > MAX_LOGO_PX) {
    img = width >= height ? img.resize({ width: MAX_LOGO_PX, quality: 'best' }) : img.resize({ height: MAX_LOGO_PX, quality: 'best' })
  }
  return img.toDataURL()
}

function validTimeZone(tz: string | undefined): string | null {
  if (!tz) return null
  try {
    new Intl.DateTimeFormat('pt-PT', { timeZone: tz })
    return tz
  } catch {
    console.error('fusoHorario inválido no clubs.json:', tz)
    return null
  }
}

let genericCache: string | null = null
function genericLogo(): string {
  if (genericCache === null) genericCache = imageToDataUrl(join(clubsDir(), 'logos', GENERIC_LOGO)) ?? ''
  return genericCache
}

function toClub(entry: ClubFileEntry, id: string, custom: boolean, logoFile: string | null): Club {
  const own = logoFile ? imageToDataUrl(logoFile) : null
  return {
    id,
    nome: entry.nome.trim(),
    supabaseUrl: normalizeSupabaseUrl(entry.supabaseUrl) ?? entry.supabaseUrl,
    anonKey: entry.anonKey.trim(),
    siteUrl: normalizeSiteUrl(entry.siteUrl ?? ''),
    logoDataUrl: own ?? genericLogo(),
    genericLogo: !own,
    custom,
    timeZone: validTimeZone(entry.fusoHorario) ?? 'Europe/Lisbon',
  }
}

/** Clubes do clubs.json (os que estiverem mal preenchidos são ignorados, com aviso na consola). */
function fileClubs(): Club[] {
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(join(clubsDir(), 'clubs.json'), 'utf8'))
  } catch (e) {
    console.error('clubs.json ilegível:', e)
    return []
  }
  const list = Array.isArray(raw) ? raw : []
  const out: Club[] = []
  for (const item of list as ClubFileEntry[]) {
    const url = normalizeSupabaseUrl(item?.supabaseUrl ?? '')
    if (!item?.nome || !url || checkPublicKey(item.anonKey ?? '') !== null) {
      console.error('Clube ignorado no clubs.json (falta nome, URL ou chave anon válida):', item?.nome)
      continue
    }
    const logo = item.logo ? join(clubsDir(), 'logos', item.logo) : null
    out.push(toClub(item, projectRef(url), false, logo))
  }
  return out
}

const customLogoFile = (id: string) => join(userDir(), 'logos', `${id}.png`)

function customClubs(): Club[] {
  return readSettings().customClubs.map((c) => toClub(c, c.id, true, customLogoFile(c.id)))
}

export function listClubs(): { clubs: Club[]; lastClubId: string | null } {
  const clubs = [...fileClubs(), ...customClubs()]
  const last = readSettings().lastClubId
  return { clubs, lastClubId: clubs.some((c) => c.id === last) ? last : null }
}

export function saveCustomClub(input: CustomClubInput): Club {
  const nome = input.nome?.trim()
  if (!nome) throw new Error('Escreve o nome do clube.')
  const url = normalizeSupabaseUrl(input.supabaseUrl ?? '')
  if (!url) throw new Error('O URL do Supabase não parece certo (ex.: https://abcdefgh.supabase.co).')
  const keyError = checkPublicKey(input.anonKey ?? '')
  if (keyError) throw new Error(keyError)

  const id = `custom-${projectRef(url)}`
  const entry: StoredCustomClub = { id, nome, supabaseUrl: url, anonKey: input.anonKey.trim(), siteUrl: normalizeSiteUrl(input.siteUrl ?? '') }

  if (input.logoPath) {
    const img = nativeImage.createFromPath(input.logoPath)
    if (img.isEmpty()) throw new Error('Não consegui abrir a imagem do logo (usa PNG ou JPG).')
    const { width, height } = img.getSize()
    const resized = Math.max(width, height) > MAX_LOGO_PX
      ? (width >= height ? img.resize({ width: MAX_LOGO_PX, quality: 'best' }) : img.resize({ height: MAX_LOGO_PX, quality: 'best' }))
      : img
    mkdirSync(join(userDir(), 'logos'), { recursive: true })
    writeFileSync(customLogoFile(id), resized.toPNG())
  }

  const others = readSettings().customClubs.filter((c) => c.id !== id)
  updateSettings({ customClubs: [...others, entry], lastClubId: id })
  return toClub(entry, id, true, customLogoFile(id))
}

export function removeCustomClub(id: string) {
  const s = readSettings()
  updateSettings({
    customClubs: s.customClubs.filter((c) => c.id !== id),
    lastClubId: s.lastClubId === id ? null : s.lastClubId,
  })
  rmSync(customLogoFile(id), { force: true })
  sessionClear(id)
}

export function pickedLogoPreview(path: string): string | null {
  return imageToDataUrl(path)
}
