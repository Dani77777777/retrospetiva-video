// Worker das miniaturas: lê a foto pelo protocolo retro-foto://, descodifica (com a
// orientação certa) já reduzida e devolve um JPEG pequeno.
import { decodePhoto } from './decode'

export const THUMB_HEIGHT = 320

type Job = { id: string; name: string; url: string }
type Post = (m: unknown, transfer?: Transferable[]) => void

self.onmessage = async (ev: MessageEvent<Job>) => {
  const { id, name, url } = ev.data
  const post = (self as unknown as { postMessage: Post }).postMessage.bind(self)
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(res.status === 404 ? 'em falta' : `HTTP ${res.status}`)
    const bmp = await decodePhoto(await res.blob(), name, THUMB_HEIGHT)
    const canvas = new OffscreenCanvas(bmp.width, bmp.height)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0)
    bmp.close()
    const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
    const bytes = new Uint8Array(await out.arrayBuffer())
    post({ id, bytes }, [bytes.buffer])
  } catch (e) {
    post({ id, error: e instanceof Error ? e.message : String(e) })
  }
}
