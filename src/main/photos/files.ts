import { dialog, type BrowserWindow } from 'electron'
import { createHash } from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import exifr from 'exifr'
import { dateFromFilename, exifToLocal } from '../../shared/photos/dates'
import { isVideoFile, MEDIA_EXTENSIONS, PHOTO_EXTENSIONS, VIDEO_EXTENSIONS, type PhotoEntry } from '../../shared/photos/types'
import { allowPhotos } from './protocol'
import { scanVideo } from '../videos'

// Importar fotos e vídeos: ficheiros soltos ou pastas (com subpastas). Nas fotos lê só o
// tamanho, a data de modificação e o EXIF (data e hora); a imagem em si é lida depois, pela
// interface. Nos vídeos lê a duração, o tamanho e a data de gravação (ffprobe) e guarda logo
// a miniatura (a interface não descodifica vídeos).

const MAX_FILES = 20_000
const isPhoto = (f: string) => MEDIA_EXTENSIONS.includes(extname(f).slice(1).toLowerCase())

export const photoId = (path: string) => createHash('sha1').update(path.normalize('NFC').toLowerCase()).digest('hex').slice(0, 20)

export async function pickPhotoFiles(win: BrowserWindow | null): Promise<string[]> {
  const opts = {
    title: 'Escolher fotos e vídeos',
    properties: ['openFile' as const, 'multiSelections' as const],
    filters: [
      { name: 'Fotos e vídeos', extensions: MEDIA_EXTENSIONS },
      { name: 'Só fotos', extensions: PHOTO_EXTENSIONS },
      { name: 'Só vídeos', extensions: VIDEO_EXTENSIONS },
    ],
  }
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  return r.canceled ? [] : r.filePaths.filter(isPhoto)
}

/** Uma só foto (a foto de grupo da direção). */
export async function pickOnePhoto(win: BrowserWindow | null): Promise<string | null> {
  const opts = {
    title: 'Escolher a foto de grupo da direção',
    properties: ['openFile' as const],
    filters: [{ name: 'Fotos', extensions: PHOTO_EXTENSIONS }],
  }
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  const path = r.canceled ? undefined : r.filePaths[0]
  if (!path) return null
  if (!PHOTO_EXTENSIONS.includes(extname(path).slice(1).toLowerCase())) throw new Error('Formato não suportado. Usa uma foto JPG, PNG, WebP ou HEIC.')
  return path
}

export async function pickPhotoFolders(win: BrowserWindow | null): Promise<string[]> {
  const opts = { title: 'Escolher pastas com fotos e vídeos', properties: ['openDirectory' as const, 'multiSelections' as const] }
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

async function scanOne(path: string, timeZone?: string): Promise<PhotoEntry | null> {
  let st
  try {
    st = statSync(path)
  } catch {
    return null
  }
  if (!st.isFile() || st.size === 0) return null
  if (isVideoFile(path)) return scanOneVideo(path, Math.trunc(st.mtimeMs), st.size, timeZone)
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

async function scanOneVideo(path: string, mtimeMs: number, size: number, timeZone?: string): Promise<PhotoEntry | null> {
  const id = photoId(path)
  allowPhotos([{ id, path }])
  let probe
  try {
    probe = await scanVideo(path, mtimeMs, id, timeZone)
  } catch {
    return null // não é um vídeo que o ffmpeg consiga ler
  }
  let takenAt = probe.takenAt
  let dateSource: PhotoEntry['dateSource'] = takenAt ? 'exif' : null
  // WhatsApp ("VID-20261114-WA0001.mp4", "WhatsApp Video 2026-11-14 at 15.30.12.mp4"): a data no nome.
  if (!takenAt || /^(VID-|WhatsApp)/i.test(basename(path))) {
    const fromName = dateFromFilename(basename(path))
    if (fromName) { takenAt = fromName; dateSource = 'nome' }
  }
  return {
    id, kind: 'video', path, name: basename(path), size, mtimeMs,
    takenAt, dateSource, eventId: null, suggestedEventId: null, video: probe.meta,
  }
}

/** Lê os ficheiros (em paralelo) e devolve as entradas novas. */
export async function scanPhotos(paths: string[], onProgress?: (done: number, total: number) => void, timeZone?: string): Promise<PhotoEntry[]> {
  const list = [...new Set(paths)].slice(0, MAX_FILES)
  const out: PhotoEntry[] = []
  let next = 0
  let done = 0
  const worker = async () => {
    while (next < list.length) {
      const p = list[next++]
      const e = await scanOne(p, timeZone)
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
