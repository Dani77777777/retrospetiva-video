import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'
import { extname, join } from 'node:path'
import { userDir } from './paths'
import type { AddressInfo } from 'node:net'

// Servidor local (só 127.0.0.1) que serve as músicas escolhidas, as fotos preparadas e os
// trechos dos vídeos dos eventos. Serve a pré-visualização
// (Remotion Player) e a exportação (o Chrome do Remotion e o compositor descarregam a
// música por http). Só responde aos ficheiros escolhidos, cada um num endereço com um código
// aleatório; não serve mais nada do computador.

const TYPES: Record<string, string> = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac' }

let server: Server | null = null
let port = 0
/** Músicas escolhidas: código do endereço → ficheiro. */
const music = new Map<string, { path: string; type: string }>()
/** Código das fotos preparadas para o vídeo (muda a cada arranque da app). */
const photoToken = randomBytes(16).toString('hex')
export const videoPhotosDir = () => join(userDir(), 'fotos-video')
const PHOTO_FILE = /^[a-f0-9]{1,40}-\d{1,16}\.jpg$/
/** Trechos dos vídeos dos eventos já convertidos (H.264) e a imagem do início de cada um. */
export const videoClipsDir = () => join(userDir(), 'videos-trechos')
export const CLIP_FILE = /^[a-f0-9]{1,40}-\d{1,16}-\d{1,7}-\d{1,4}\.(mp4|jpg)$/

/** Envia um ficheiro, com pedidos parciais (o <video> e o compositor do Remotion usam-nos). */
function sendFile(req: IncomingMessage, res: ServerResponse, path: string, type: string) {
  let size: number
  try {
    size = statSync(path).size
  } catch {
    res.writeHead(404); res.end(); return
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
  if (range) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start >= size || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return
    }
    res.writeHead(206, {
      'Content-Type': type, 'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1,
    })
    if (req.method === 'HEAD') { res.end(); return }
    createReadStream(path, { start, end }).pipe(res)
    return
  }
  res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size })
  if (req.method === 'HEAD') { res.end(); return }
  createReadStream(path).pipe(res)
}

function ensureServer(): Promise<number> {
  if (server) return Promise.resolve(port)
  return new Promise((resolve, reject) => {
    const s = createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Headers', 'Range')
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges')
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }
      // Fotos da cena "O nosso ano" (já reduzidas e com a orientação certa).
      const f = /^\/foto\/([a-f0-9]{32})\/([^/]+)$/.exec((req.url ?? '').split('?')[0])
      if (f) {
        const file = join(videoPhotosDir(), f[2])
        if (f[1] !== photoToken || !PHOTO_FILE.test(f[2]) || !existsSync(file)) { res.writeHead(404); res.end(); return }
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': statSync(file).size, 'Cache-Control': 'max-age=3600' })
        if (req.method === 'HEAD') { res.end(); return }
        createReadStream(file).pipe(res)
        return
      }
      // Trechos dos vídeos dos eventos (H.264) e a imagem do início de cada um.
      const c = /^\/trecho\/([a-f0-9]{32})\/([^/]+)$/.exec((req.url ?? '').split('?')[0])
      if (c) {
        if (c[1] !== photoToken || !CLIP_FILE.test(c[2]) || (req.method !== 'GET' && req.method !== 'HEAD')) { res.writeHead(404); res.end(); return }
        sendFile(req, res, join(videoClipsDir(), c[2]), c[2].endsWith('.mp4') ? 'video/mp4' : 'image/jpeg')
        return
      }
      const m = /^\/musica\/([a-f0-9]{32})\.[a-z0-9]+$/.exec((req.url ?? '').split('?')[0])
      const track = m && music.get(m[1])
      if (!track || (req.method !== 'GET' && req.method !== 'HEAD')) {
        res.writeHead(404); res.end(); return
      }
      sendFile(req, res, track.path, track.type)
    })
    s.on('error', reject)
    s.listen(0, '127.0.0.1', () => {
      server = s
      port = (s.address() as AddressInfo).port
      resolve(port)
    })
  })
}

/** Passa a servir este ficheiro e devolve o endereço dele. */
export async function serveMusic(path: string): Promise<string> {
  const ext = extname(path).toLowerCase()
  const type = TYPES[ext]
  if (!type) throw new Error('Formato não suportado. Usa um ficheiro MP3 ou M4A.')
  const p = await ensureServer()
  const token = randomBytes(16).toString('hex')
  music.set(token, { path, type })
  return `http://127.0.0.1:${p}/musica/${token}${ext}`
}

/** Deixa de servir uma música (pelo endereço que serveMusic devolveu). */
export function stopServingMusic(url: string) {
  const m = /\/musica\/([a-f0-9]{32})\./.exec(url)
  if (m) music.delete(m[1])
}

/** O ficheiro de uma música que está a ser servida (pelo endereço). */
export const musicPath = (url: string) => music.get(/\/musica\/([a-f0-9]{32})\./.exec(url)?.[1] ?? '')?.path ?? null

export const isMusicExtension = (path: string) => !!TYPES[extname(path).toLowerCase()]

const photoFile = (id: string, mtimeMs: number) => `${id.replace(/[^a-f0-9]/g, '')}-${Math.trunc(mtimeMs)}.jpg`

/** Endereços das fotos já preparadas (as que faltam não aparecem). */
export async function videoPhotoUrls(items: { id: string; mtimeMs: number }[]): Promise<Record<string, string>> {
  const p = await ensureServer()
  const out: Record<string, string> = {}
  for (const it of items) {
    const name = photoFile(it.id, it.mtimeMs)
    if (existsSync(join(videoPhotosDir(), name))) out[it.id] = `http://127.0.0.1:${p}/foto/${photoToken}/${name}`
  }
  return out
}

/** Endereço de um trecho de vídeo (ou da imagem dele) já guardado em videoClipsDir(). */
export async function clipUrl(name: string): Promise<string> {
  const p = await ensureServer()
  return `http://127.0.0.1:${p}/trecho/${photoToken}/${name}`
}

/** Guarda uma foto preparada (JPEG) e devolve o endereço dela. */
export async function storeVideoPhoto(id: string, mtimeMs: number, bytes: Uint8Array): Promise<string> {
  if (!(bytes instanceof Uint8Array) || bytes.length < 100 || bytes.length > 15_000_000) throw new Error('Foto inválida.')
  mkdirSync(videoPhotosDir(), { recursive: true })
  const name = photoFile(id, mtimeMs)
  writeFileSync(join(videoPhotosDir(), name), bytes)
  const p = await ensureServer()
  return `http://127.0.0.1:${p}/foto/${photoToken}/${name}`
}
