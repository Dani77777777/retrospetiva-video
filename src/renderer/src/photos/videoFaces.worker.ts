// Worker das caras nos vídeos: recebe imagens JPEG espalhadas pelo vídeo (tiradas pelo
// processo principal) e devolve, para cada uma, quantas caras tem e a área que ocupam.
import { detectFaces, getDetector } from './faces'
import type { VideoFaces } from '../../../shared/photos/types'

type Job = { id: string; frames: { t: number; jpg: Uint8Array }[] }

self.onmessage = async (ev: MessageEvent<Job>) => {
  const post = (self as unknown as { postMessage: (m: unknown) => void }).postMessage.bind(self)
  const { id, frames } = ev.data
  try {
    const det = await getDetector()
    if (!det) { post({ id, faces: null }); return }
    const out: VideoFaces = []
    for (const f of frames) {
      try {
        const bmp = await createImageBitmap(new Blob([f.jpg as BlobPart], { type: 'image/jpeg' }))
        const boxes = detectFaces(det, bmp)
        bmp.close()
        out.push([f.t, boxes.length, Math.round(Math.min(1, boxes.reduce((a, b) => a + b.w * b.h, 0)) * 10000) / 10000])
      } catch {
        // imagem estragada: ignorar
      }
    }
    post({ id, faces: out })
  } catch (e) {
    post({ id, error: e instanceof Error ? e.message : String(e) })
  }
}
