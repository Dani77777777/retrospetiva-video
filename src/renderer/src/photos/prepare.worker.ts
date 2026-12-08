// Worker que prepara as fotos escolhidas para o vídeo: orientação certa, lado maior com
// 1920 px no máximo e JPEG — a exportação não tem de descodificar fotos de 12 MP.
// Também prepara as cópias pequenas (1024 px) que vão para a IA. Como a foto é desenhada
// de novo num canvas, o JPEG novo não leva EXIF (nem GPS, nem dados do telemóvel).
import { decodePhoto } from './decode'

type Job = { id: string; name: string; url: string; aspect?: number; maxSide?: number; quality?: number }
type Post = (m: unknown, transfer?: Transferable[]) => void

self.onmessage = async (ev: MessageEvent<Job>) => {
  const { id, name, url, aspect, maxSide = 1920, quality = 0.88 } = ev.data
  const MAX_SIDE = maxSide
  const post = (self as unknown as { postMessage: Post }).postMessage.bind(self)
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(res.status === 404 ? 'em falta' : `HTTP ${res.status}`)
    const blob = await res.blob()
    // Com a proporção conhecida (da análise), já se descodifica à altura certa.
    const h = aspect ? Math.round(aspect >= 1 ? MAX_SIDE / aspect : MAX_SIDE) : undefined
    let bmp = await decodePhoto(blob, name, h)
    if (Math.max(bmp.width, bmp.height) > MAX_SIDE + 2) {
      const s = MAX_SIDE / Math.max(bmp.width, bmp.height)
      const scaled = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * s), resizeHeight: Math.round(bmp.height * s), resizeQuality: 'high' })
      bmp.close()
      bmp = scaled
    }
    const c = new OffscreenCanvas(bmp.width, bmp.height)
    c.getContext('2d')!.drawImage(bmp, 0, 0)
    const out = await c.convertToBlob({ type: 'image/jpeg', quality })
    const bytes = new Uint8Array(await out.arrayBuffer())
    post({ id, bytes, aspect: bmp.width / bmp.height }, [bytes.buffer])
    bmp.close()
  } catch (e) {
    post({ id, error: e instanceof Error ? e.message : String(e) })
  }
}
