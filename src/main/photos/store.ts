import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { userDir } from '../paths'
import { DEFAULT_PHOTO_SETTINGS, type PhotoLibrary } from '../../shared/photos/types'
import { allowPhotos } from './protocol'

// Marcações das fotos, um ficheiro por clube e por época:
// <dados da app>/fotos/<clube>/<ano>.json. As fotos NÃO são copiadas: só o caminho.

const safe = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '_')
const libFile = (clubId: string, year: number) => join(userDir(), 'fotos', safe(clubId), `${Math.trunc(year)}.json`)

export function emptyLibrary(clubId: string, year: number): PhotoLibrary {
  return { version: 1, clubId, year, photos: [], selection: {}, settings: { ...DEFAULT_PHOTO_SETTINGS } }
}

/** As fotos dos eventos e a foto de grupo da direção. */
const withBoard = (lib: PhotoLibrary) => (lib.board?.photo ? [...lib.photos, lib.board.photo] : lib.photos)

/** Lê as marcações e diz quais fotos já não estão no sítio ("em falta"). */
export function loadLibrary(clubId: string, year: number): { library: PhotoLibrary; missing: string[] } {
  let library = emptyLibrary(clubId, year)
  try {
    const raw = JSON.parse(readFileSync(libFile(clubId, year), 'utf8'))
    if (raw && raw.version === 1 && Array.isArray(raw.photos)) {
      library = { ...library, ...raw, clubId, year, settings: { ...DEFAULT_PHOTO_SETTINGS, ...(raw.settings ?? {}) } }
    }
  } catch {
    // ainda não há marcações para esta época
  }
  const all = withBoard(library)
  const missing = all.filter((p) => !existsSync(p.path)).map((p) => p.id)
  allowPhotos(all)
  return { library, missing }
}

export function saveLibrary(lib: PhotoLibrary) {
  if (!lib || lib.version !== 1 || !lib.clubId || !Number.isFinite(lib.year) || !Array.isArray(lib.photos)) {
    throw new Error('Marcações inválidas.')
  }
  const file = libFile(lib.clubId, lib.year)
  mkdirSync(join(file, '..'), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(lib), { mode: 0o600 })
  renameSync(tmp, file)
  allowPhotos(withBoard(lib))
}
