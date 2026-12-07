import { createReadStream, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { randomBytes } from 'node:crypto'
import { extname } from 'node:path'
import type { AddressInfo } from 'node:net'

// Servidor local (só 127.0.0.1) que serve a música escolhida. Serve a pré-visualização
// (Remotion Player) e a exportação (o Chrome do Remotion e o compositor descarregam a
// música por http). Só responde ao ficheiro escolhido, num endereço com um código
// aleatório; não serve mais nada do computador.

const TYPES: Record<string, string> = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac' }

let server: Server | null = null
let port = 0
let current: { token: string; path: string; type: string; ext: string } | null = null

function ensureServer(): Promise<number> {
  if (server) return Promise.resolve(port)
  return new Promise((resolve, reject) => {
    const s = createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Headers', 'Range')
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges')
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }
      const m = /^\/musica\/([a-f0-9]{32})\.[a-z0-9]+$/.exec((req.url ?? '').split('?')[0])
      if (!current || !m || m[1] !== current.token || (req.method !== 'GET' && req.method !== 'HEAD')) {
        res.writeHead(404); res.end(); return
      }
      let size: number
      try {
        size = statSync(current.path).size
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
          'Content-Type': current.type, 'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1,
        })
        if (req.method === 'HEAD') { res.end(); return }
        createReadStream(current.path, { start, end }).pipe(res)
        return
      }
      res.writeHead(200, { 'Content-Type': current.type, 'Accept-Ranges': 'bytes', 'Content-Length': size })
      if (req.method === 'HEAD') { res.end(); return }
      createReadStream(current.path).pipe(res)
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
  current = { token: randomBytes(16).toString('hex'), path, type, ext }
  return `http://127.0.0.1:${p}/musica/${current.token}${ext}`
}

export function stopServingMusic() {
  current = null
}

export const isMusicExtension = (path: string) => !!TYPES[extname(path).toLowerCase()]
