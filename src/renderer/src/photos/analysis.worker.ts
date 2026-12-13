// Worker do nível 1: lê a foto (retro-foto://), descodifica reduzida com a orientação
// certa e calcula nitidez, exposição, dHash e caras (MediaPipe BlazeFace, dentro da app,
// sem internet). Nada sai do computador.
import { decodePhoto } from './decode'
import { dHash, exposureStats, tiledSharpness, toGray } from '../../../shared/photos/metrics'
import type { PhotoAnalysis } from '../../../shared/photos/types'
import { detectFaces, getDetector } from './faces'

type Job = { id: string; name: string; url: string; mtimeMs: number }

async function analyse(job: Job): Promise<PhotoAnalysis> {
  const res = await fetch(job.url)
  if (!res.ok) throw new Error(res.status === 404 ? 'em falta' : `HTTP ${res.status}`)
  const bmp = await decodePhoto(await res.blob(), job.name, 960)
  try {
    // Métricas com o lado maior a 640 px (a nitidez depende do tamanho: sempre o mesmo).
    const s = 640 / Math.max(bmp.width, bmp.height)
    const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s))
    const c = new OffscreenCanvas(w, h)
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bmp, 0, 0, w, h)
    const g = toGray(ctx.getImageData(0, 0, w, h).data, w, h)
    const exp = exposureStats(g)
    const det = await getDetector()
    let faces: number | null = null, faceArea = 0
    if (det) {
      const boxes = detectFaces(det, bmp)
      faces = boxes.length
      faceArea = Math.min(1, boxes.reduce((a, b) => a + b.w * b.h, 0))
    }
    return {
      v: 2, mtimeMs: job.mtimeMs, sharp: tiledSharpness(g, w, h), mean: exp.mean, dark: exp.dark, bright: exp.bright,
      hash: dHash(g, w, h), faces, faceArea, aspect: bmp.width / bmp.height,
    }
  } finally {
    bmp.close()
  }
}

self.onmessage = async (ev: MessageEvent<Job>) => {
  const post = (self as unknown as { postMessage: (m: unknown) => void }).postMessage.bind(self)
  try {
    post({ id: ev.data.id, analysis: await analyse(ev.data) })
  } catch (e) {
    post({ id: ev.data.id, error: e instanceof Error ? e.message : String(e) })
  }
}
