// Worker do nível 1: lê a foto (retro-foto://), descodifica reduzida com a orientação
// certa e calcula nitidez, exposição, dHash e caras (MediaPipe BlazeFace, dentro da app,
// sem internet). Nada sai do computador.
import { FaceDetector } from '@mediapipe/tasks-vision'
// Os ficheiros do MediaPipe vão dentro da app (o package.json não os exporta: caminho relativo,
// que o Vite copia como ficheiros estáticos).
const wasmLoaderPath = new URL('../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js', import.meta.url).href
const wasmBinaryPath = new URL('../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm', import.meta.url).href
const modelUrl = new URL('./models/blaze_face_short_range.tflite', import.meta.url).href
import { decodePhoto } from './decode'
import { dHash, exposureStats, tiledSharpness, toGray } from '../../../shared/photos/metrics'
import type { PhotoAnalysis } from '../../../shared/photos/types'

type Job = { id: string; name: string; url: string; mtimeMs: number }
type Box = { x: number; y: number; w: number; h: number }

let detector: Promise<FaceDetector | null> | null = null
function getDetector() {
  if (!detector) {
    detector = FaceDetector.createFromOptions(
      { wasmLoaderPath, wasmBinaryPath },
      { baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: 0.5 },
    ).catch((e) => {
      console.warn('Deteção de caras indisponível:', e)
      return null
    })
  }
  return detector
}

const iou = (a: Box, b: Box) => {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y), x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h)
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  return i / (a.w * a.h + b.w * b.h - i || 1)
}

/**
 * Caras na imagem inteira (lado maior 640) e em 4 partes sobrepostas (60 % cada):
 * o modelo de curto alcance não vê as caras pequenas das fotos de grupo na imagem inteira.
 */
function detectFaces(det: FaceDetector, bmp: ImageBitmap): Box[] {
  const W = bmp.width, H = bmp.height
  const boxes: Box[] = []
  const scale = 640 / Math.max(W, H)
  const whole = new OffscreenCanvas(Math.round(W * scale), Math.round(H * scale))
  whole.getContext('2d')!.drawImage(bmp, 0, 0, whole.width, whole.height)
  for (const d of det.detect(whole).detections) {
    const b = d.boundingBox
    if (b) boxes.push({ x: b.originX / whole.width, y: b.originY / whole.height, w: b.width / whole.width, h: b.height / whole.height })
  }
  const tw = Math.round(W * 0.6), th = Math.round(H * 0.6)
  for (const [ox, oy] of [[0, 0], [W - tw, 0], [0, H - th], [W - tw, H - th]]) {
    const t = new OffscreenCanvas(tw, th)
    t.getContext('2d')!.drawImage(bmp, ox, oy, tw, th, 0, 0, tw, th)
    for (const d of det.detect(t).detections) {
      const b = d.boundingBox
      if (b) boxes.push({ x: (ox + b.originX) / W, y: (oy + b.originY) / H, w: b.width / W, h: b.height / H })
    }
  }
  const out: Box[] = []
  for (const b of boxes) if (!out.some((o) => iou(o, b) > 0.3)) out.push(b)
  return out
}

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
