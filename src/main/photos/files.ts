import { dialog, type BrowserWindow } from 'electron'
import { createHash } from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import exifr from 'exifr'
import { dateFromFilename, exifToLocal } from '../../shared/photos/dates'
import { PHOTO_EXTENSIONS, type PhotoEntry } from '../../shared/photos/types'
import { allowPhotos } from './protocol'

// Importar fotos: ficheiros soltos ou pastas (com subpastas). Lê só o tamanho, a data de
// modificação e o EXIF (data e hora); a imagem em si é lida depois, pela interface.

const MAX_FILES = 20_000
const isPhoto = (f: string) => PHOTO_EXTENSIONS.includes(extname(f).slice(1).toLowerCase())

export const photoId = (path: string) => createHash('sha1').update(path.normalize('NFC').toLowerCase()).digest('hex').slice(0, 20)

export async function pickPhotoFiles(win: BrowserWindow | null): Promise<string[]> {
  const opts = {
    title: 'Escolher fotos',
    properties: ['openFile' as const, 'multiSelections' as const],
    filters: [{ name: 'Fotos', extensions: PHOTO_EXTENSIONS }],
  }
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  return r.canceled ? [] : r.filePaths.filter(isPhoto)
}

export async function pickPhotoFolders(win: BrowserWindow | null): Promise<string[]> {
  const opts = { title: 'Escolher pastas com fotos', properties: ['openDirectory' as const, 'multiSelections' as const] }
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  if (r.canceled) return []
  const out: string[] = []
  const walk = (dir: string, depth: number) => {
    if (depth > 12 || out.length >= MAX_FILES) return
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return // pasta sem permissão: ignorar
    }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name.startsWith('$')) continue
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p, depth + 1)
      else if (e.isFile() && isPhoto(e.name)) out.push(p)
      if (out.length >= MAX_FILES) return
    }
  }
  for (const d of r.filePaths) walk(d, 0)
  return out
}

async function scanOne(path: string): Promise<PhotoEntry | null> {
  let st
  try {
    st = statSync(path)
  } catch {
    return null
  }
  if (!st.isFile() || st.size === 0) return null
  let takenAt: string | null = null
  let dateSource: PhotoEntry['dateSource'] = null
  try {
    const t = await exifr.parse(path, { pick: ['DateTimeOriginal', 'CreateDate'], reviveValues: true })
    takenAt = exifToLocal(t?.DateTimeOriginal ?? t?.CreateDate ?? null)
    if (takenAt) dateSource = 'exif'
  } catch {
    // sem EXIF (ex.: fotos do WhatsApp)
  }
  if (!takenAt) {
    takenAt = dateFromFilename(basename(path))
    if (takenAt) dateSource = 'nome'
  }
  return {
    id: photoId(path), path, name: basename(path), size: st.size, mtimeMs: Math.trunc(st.mtimeMs),
    takenAt, dateSource, eventId: null, suggestedEventId: null,
  }
}

/** Lê os ficheiros (em paralelo) e devolve as entradas novas. */
export async function scanPhotos(paths: string[], onProgress?: (done: number, total: number) => void): Promise<PhotoEntry[]> {
  const list = [...new Set(paths)].slice(0, MAX_FILES)
  const out: PhotoEntry[] = []
  let next = 0
  let done = 0
  const worker = async () => {
    while (next < list.length) {
      const p = list[next++]
      const e = await scanOne(p)
      if (e) out.push(e)
      done++
      if (done % 25 === 0 || done === list.length) onProgress?.(done, list.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, list.length) }, worker))
  allowPhotos(out)
  // Mesma ordem em que os ficheiros foram escolhidos.
  const order = new Map(list.map((p, i) => [p, i]))
  return out.sort((a, b) => (order.get(a.path) ?? 0) - (order.get(b.path) ?? 0))
}
