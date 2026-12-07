import { safeStorage } from 'electron'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { userDir } from './paths'
import type { ClubFileEntry } from '../shared/types'

// Definições guardadas neste computador (pasta de dados da app).

export type StoredCustomClub = ClubFileEntry & { id: string }

export type Settings = {
  lastClubId: string | null
  customClubs: StoredCustomClub[]
}

const DEFAULTS: Settings = { lastClubId: null, customClubs: [] }

function writeAtomic(file: string, data: string | Buffer) {
  const tmp = `${file}.tmp`
  writeFileSync(tmp, data, { mode: 0o600 })
  renameSync(tmp, file)
}

const settingsFile = () => join(userDir(), 'definicoes.json')

export function readSettings(): Settings {
  try {
    const raw = JSON.parse(readFileSync(settingsFile(), 'utf8'))
    return {
      lastClubId: typeof raw.lastClubId === 'string' ? raw.lastClubId : null,
      customClubs: Array.isArray(raw.customClubs) ? raw.customClubs : [],
    }
  } catch {
    return { ...DEFAULTS, customClubs: [] }
  }
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const next = { ...readSettings(), ...patch }
  mkdirSync(userDir(), { recursive: true })
  writeAtomic(settingsFile(), JSON.stringify(next, null, 2))
  return next
}

// ── Sessões do Supabase, um ficheiro por clube ──────────────────────────────
// No Windows ficam cifradas com o safeStorage (DPAPI, sem perguntas ao utilizador).
// No Mac não se usa o safeStorage: com a assinatura ad-hoc, o Porta-chaves pediria a
// palavra-passe do Mac sempre que a app fosse reinstalada. O ficheiro fica só legível
// pelo utilizador (0600) dentro da pasta de dados da app.

const sessionsDir = () => join(userDir(), 'sessoes')
const safeId = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '_')
const sessionFile = (clubId: string) => join(sessionsDir(), `${safeId(clubId)}.dat`)
const useEncryption = () => process.platform === 'win32' && safeStorage.isEncryptionAvailable()

function readSessionMap(clubId: string): Record<string, string> {
  const file = sessionFile(clubId)
  if (!existsSync(file)) return {}
  try {
    const buf = readFileSync(file)
    const text = buf.subarray(0, 4).toString() === 'enc:'
      ? safeStorage.decryptString(buf.subarray(4))
      : buf.toString('utf8')
    const map = JSON.parse(text)
    return map && typeof map === 'object' ? map : {}
  } catch {
    return {}
  }
}

function writeSessionMap(clubId: string, map: Record<string, string>) {
  mkdirSync(sessionsDir(), { recursive: true })
  const file = sessionFile(clubId)
  if (Object.keys(map).length === 0) {
    rmSync(file, { force: true })
    return
  }
  const text = JSON.stringify(map)
  const data = useEncryption()
    ? Buffer.concat([Buffer.from('enc:'), safeStorage.encryptString(text)])
    : Buffer.from(text, 'utf8')
  writeAtomic(file, data)
}

export const sessionGet = (clubId: string, key: string) => readSessionMap(clubId)[key] ?? null

export function sessionSet(clubId: string, key: string, value: string) {
  const map = readSessionMap(clubId)
  map[key] = value
  writeSessionMap(clubId, map)
}

export function sessionRemove(clubId: string, key: string) {
  const map = readSessionMap(clubId)
  delete map[key]
  writeSessionMap(clubId, map)
}

export function sessionClear(clubId: string) {
  rmSync(sessionFile(clubId), { force: true })
}
