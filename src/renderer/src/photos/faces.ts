// Deteção de caras (MediaPipe BlazeFace, dentro da app, sem internet). Usada pelos workers
// da análise das fotos e das imagens dos vídeos.
import { FaceDetector } from '@mediapipe/tasks-vision'
// Os ficheiros do MediaPipe vão dentro da app (o package.json não os exporta: caminho relativo,
// que o Vite copia como ficheiros estáticos).
const wasmLoaderPath = new URL('../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js', import.meta.url).href
const wasmBinaryPath = new URL('../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm', import.meta.url).href
const modelUrl = new URL('./models/blaze_face_short_range.tflite', import.meta.url).href

export type Box = { x: number; y: number; w: number; h: number }

let detector: Promise<FaceDetector | null> | null = null
export function getDetector() {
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
export function detectFaces(det: FaceDetector, bmp: ImageBitmap): Box[] {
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

