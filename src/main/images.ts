import { net } from 'electron'

// Fotos de perfil: o processo principal só as descarrega (sem CORS). A interface
// descodifica-as e reduz-as no Chromium (src/renderer/src/photos.ts), que respeita a
// orientação EXIF das fotos tiradas com o telemóvel e lê os mesmos formatos que o site.

/** As fotos dos telemóveis chegam a ter 10 MB ou mais; acima disto não é uma foto de perfil. */
const MAX_BYTES = 40 * 1024 * 1024
const TIMEOUT_MS = 30_000

export async function downloadImage(url: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await net.fetch(url, { signal: ctrl.signal })
    if (!res.ok) return null
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    // Alguns ficheiros do Storage vêm como application/octet-stream: a interface confirma se é imagem.
    if (type && !type.startsWith('image/') && type !== 'application/octet-stream' && type !== 'binary/octet-stream') return null
    const len = Number(res.headers.get('content-length') ?? 0)
    if (len > MAX_BYTES) return null
    const buf = new Uint8Array(await res.arrayBuffer())
    if (buf.length === 0 || buf.length > MAX_BYTES) return null
    return { bytes: buf, type: type.startsWith('image/') ? type : '' }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
