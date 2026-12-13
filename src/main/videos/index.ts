import { ipcMain } from 'electron'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { allowedPath, thumbName, thumbsDir } from '../photos/protocol'
import { clipUrl, videoClipsDir } from '../media-server'
import { faceFrames, fitSize, grabFrame, makeClip, probeVideo, sampleVideo, type Probe } from './ffmpeg'
import type { VideoAnalysis } from '../../shared/photos/types'
import type { PreparedClip, ClipRequest } from '../../shared/types'

// Vídeos dos eventos no processo principal: ler (ao importar), analisar, tirar imagens
// para a linha do tempo e preparar os trechos que entram no vídeo.

const probes = new Map<string, Promise<Probe>>()
/** ffprobe com cache (por caminho e data de modificação). */
export function probeCached(path: string, timeZone?: string): Promise<Probe> {
  const st = statSync(path)
  const key = `${path}|${Math.trunc(st.mtimeMs)}|${timeZone ?? ''}`
  let p = probes.get(key)
  if (!p) {
    p = probeVideo(path, timeZone)
    p.catch(() => probes.delete(key))
    probes.set(key, p)
  }
  return p
}

function pathOf(id: string): string {
  const p = allowedPath(id)
  if (!p || !existsSync(p)) throw new Error('O vídeo não está no sítio (em falta).')
  return p
}

/** Limita quantos ffmpeg pesados correm ao mesmo tempo. */
function limiter(max: number) {
  let active = 0
  const queue: (() => void)[] = []
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= max) await new Promise<void>((r) => queue.push(r))
    active++
    try { return await fn() } finally {
      active--
      queue.shift()?.()
    }
  }
}
const light = limiter(3)
const heavy = limiter(1)

/** Ao importar: lê o vídeo e guarda a miniatura (o renderer não descodifica vídeos). */
export async function scanVideo(path: string, mtimeMs: number, id: string, timeZone?: string) {
  const probe = await light(() => probeCached(path, timeZone))
  const thumb = join(thumbsDir(), thumbName(id, mtimeMs))
  if (!existsSync(thumb)) {
    try {
      const { w, h } = fitSize(probe.meta, 480)
      const s = 320 / h
      const jpg = await light(() => grabFrame(path, Math.min(probe.meta.duration * 0.3, 3), { w: Math.max(2, 2 * Math.round((w * s) / 2)), h: 320 }, { fast: true, hdr: probe.hdr }))
      mkdirSync(thumbsDir(), { recursive: true })
      writeFileSync(thumb, jpg)
    } catch {
      // sem miniatura: a grelha mostra "Não abre", mas o vídeo continua na lista
    }
  }
  return probe
}

/** Análise do vídeo e as imagens para a interface procurar caras (sem elas, a análise vale na mesma). */
export async function analyseVideo(id: string, signal?: AbortSignal): Promise<{ analysis: VideoAnalysis; frames: { t: number; jpg: Uint8Array }[] }> {
  const path = pathOf(id)
  const mtimeMs = Math.trunc(statSync(path).mtimeMs)
  const probe = await probeCached(path)
  const samples = await heavy(() => sampleVideo(path, probe, signal))
  const frames = await heavy(() => faceFrames(path, probe, signal)).catch(() => [])
  return { analysis: { v: 1, mtimeMs, samples }, frames }
}

const strips = new Map<string, Promise<Uint8Array[]>>()
/** Imagens espalhadas pelo vídeo, para escolher o trecho (fotogramas-chave: rápido). */
export function filmstrip(id: string, count: number): Promise<Uint8Array[]> {
  const path = pathOf(id)
  const n = Math.max(2, Math.min(40, Math.trunc(count)))
  const key = `${path}|${Math.trunc(statSync(path).mtimeMs)}|${n}`
  let p = strips.get(key)
  if (!p) {
    p = (async () => {
      const probe = await probeCached(path)
      const h = 120
      const w = Math.max(2, 2 * Math.round((h * probe.meta.width) / probe.meta.height / 2))
      const times = Array.from({ length: n }, (_, k) => ((k + 0.5) * probe.meta.duration) / n)
      return Promise.all(times.map((t) => light(async () => {
        try {
          return new Uint8Array(await grabFrame(path, t, { w, h }, { fast: true, hdr: probe.hdr, quality: 5 }))
        } catch {
          return new Uint8Array()
        }
      })))
    })()
    p.catch(() => strips.delete(key))
    strips.set(key, p)
  }
  return p
}

const clipName = (r: ClipRequest, ext: 'mp4' | 'jpg') =>
  `${r.id.replace(/[^a-f0-9]/g, '')}-${Math.trunc(r.mtimeMs)}-${Math.round(r.start * 10)}-${Math.round(r.duration * 10)}.${ext}`

/** Trechos que já estão preparados (os que faltam não aparecem). */
export async function preparedClips(items: ClipRequest[]): Promise<Record<string, PreparedClip>> {
  const out: Record<string, PreparedClip> = {}
  for (const r of items) {
    const mp4 = clipName(r, 'mp4'), jpg = clipName(r, 'jpg')
    if (existsSync(join(videoClipsDir(), mp4)) && existsSync(join(videoClipsDir(), jpg))) {
      out[r.id] = { src: await clipUrl(mp4), poster: await clipUrl(jpg), key: mp4 }
    }
  }
  return out
}

const preparing = new Map<string, Promise<PreparedClip>>()
/** Prepara um trecho (H.264 + imagem do início) e devolve os endereços. Um de cada vez. */
export function prepareClip(r: ClipRequest, onProgress?: (f: number) => void): Promise<PreparedClip> {
  const mp4 = clipName(r, 'mp4'), jpg = clipName(r, 'jpg')
  const existing = preparing.get(mp4)
  if (existing) return existing
  const job = heavy(async () => {
    const dir = videoClipsDir()
    const out = join(dir, mp4), poster = join(dir, jpg)
    if (!existsSync(out) || !existsSync(poster)) {
      const path = pathOf(r.id)
      const probe = await probeCached(path)
      mkdirSync(dir, { recursive: true })
      const tmp = join(dir, `${mp4}.tmp.mp4`)
      try {
        await makeClip(path, probe, { start: r.start, duration: r.duration }, tmp, onProgress)
        // A imagem do início (fundo desfocado e capa): do próprio trecho, já em H.264 e com as cores certas.
        const { w, h } = fitSize(probe.meta, 1280)
        writeFileSync(poster, await grabFrame(tmp, 0.05, { w, h }, { quality: 3 }))
        renameSync(tmp, out)
      } finally {
        rmSync(tmp, { force: true })
      }
      pruneOtherClips(r.id, [mp4, jpg])
    }
    return { src: await clipUrl(mp4), poster: await clipUrl(jpg), key: mp4 }
  })
  preparing.set(mp4, job)
  job.finally(() => preparing.delete(mp4)).catch(() => {})
  return job
}

/** Apaga os trechos antigos do mesmo vídeo (o admin mudou o corte). */
function pruneOtherClips(id: string, keep: string[]) {
  const prefix = `${id.replace(/[^a-f0-9]/g, '')}-`
  try {
    for (const f of readdirSync(videoClipsDir())) {
      if (f.startsWith(prefix) && !keep.includes(f) && !f.includes('.tmp')) rmSync(join(videoClipsDir(), f), { force: true })
    }
  } catch {
    // não faz mal
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const clipReq = (x: unknown): ClipRequest => {
  const o = (x ?? {}) as Record<string, unknown>
  const r = { id: str(o.id), mtimeMs: Number(o.mtimeMs), start: Number(o.start), duration: Number(o.duration) }
  if (!/^[a-f0-9]{1,40}$/.test(r.id) || !Number.isFinite(r.mtimeMs) || !(r.start >= 0) || !(r.duration > 0 && r.duration <= 60)) throw new Error('Trecho inválido.')
  return r
}

const analyses = new Map<string, AbortController>()

export function registerVideoIpc() {
  ipcMain.handle('videos:analyse', async (_e, id: unknown) => {
    const ctrl = new AbortController()
    analyses.set(str(id), ctrl)
    try { return await analyseVideo(str(id), ctrl.signal) } finally { analyses.delete(str(id)) }
  })
  ipcMain.handle('videos:cancelAnalysis', () => { for (const c of analyses.values()) c.abort() })
  ipcMain.handle('videos:filmstrip', (_e, id: unknown, count: unknown) => filmstrip(str(id), Number(count) || 12))
  ipcMain.handle('videos:prepared', async (_e, items: unknown) => preparedClips(Array.isArray(items) ? items.map(clipReq) : []))
  ipcMain.handle('videos:prepare', (e, item: unknown) => {
    const r = clipReq(item)
    let last = 0
    return prepareClip(r, (f) => {
      const now = Date.now()
      if (now - last < 250 || e.sender.isDestroyed()) return
      last = now
      e.sender.send('videos:prepareProgress', r.id, f)
    })
  })
}
