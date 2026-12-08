import { net, protocol } from 'electron'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { userDir } from '../paths'
import type { PhotoEntry } from '../../shared/photos/types'

// Protocolo retro-foto:// para a interface ver as fotos do computador (o renderer não lê
// ficheiros diretamente). Só serve as fotos que estão nas marcações abertas, pelo id:
//   retro-foto://f/<id>               a foto original
//   retro-foto://t/<id>-<mtime>.jpg    a miniatura em cache (404 se ainda não existir)

export const PHOTO_SCHEME = 'retro-foto'

/** Chamar antes de app.whenReady(). */
export function registerPhotoScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: PHOTO_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
  ])
}

const allowed = new Map<string, string>()

/** Acrescenta fotos à lista das que se podem servir. */
export function allowPhotos(photos: Pick<PhotoEntry, 'id' | 'path'>[]) {
  for (const p of photos) allowed.set(p.id, p.path)
}

export const thumbsDir = () => join(userDir(), 'miniaturas')
const thumbName = (id: string, mtimeMs: number) => `${id.replace(/[^a-f0-9]/g, '')}-${Math.trunc(mtimeMs)}.jpg`

export function saveThumb(id: string, mtimeMs: number, bytes: Uint8Array) {
  if (!allowed.has(id) || !(bytes instanceof Uint8Array) || bytes.length > 2_000_000) return
  mkdirSync(thumbsDir(), { recursive: true })
  writeFileSync(join(thumbsDir(), thumbName(id, mtimeMs)), bytes)
}

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
}

/** Chamar depois de app.whenReady(). */
export function handlePhotoScheme() {
  protocol.handle(PHOTO_SCHEME, async (req) => {
    const u = new URL(req.url)
    const part = decodeURIComponent(u.pathname.replace(/^\//, ''))
    if (u.host === 'f') {
      const path = allowed.get(part)
      if (!path || !existsSync(path)) return new Response('', { status: 404 })
      const ext = path.split('.').pop()?.toLowerCase() ?? ''
      const res = await net.fetch(pathToFileURL(path).toString())
      return new Response(res.body, { status: res.status, headers: { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': 'no-store' } })
    }
    if (u.host === 't') {
      const m = /^([a-f0-9]+)-(\d+)\.jpg$/.exec(part)
      if (!m || !allowed.has(m[1])) return new Response('', { status: 404 })
      const file = join(thumbsDir(), part)
      if (!existsSync(file)) return new Response('', { status: 404 })
      return net.fetch(pathToFileURL(file).toString())
    }
    return new Response('', { status: 404 })
  })
}
