// Fotos de perfil → data URLs pequenas e direitas, prontas para o vídeo.
//
// - createImageBitmap com imageOrientation 'from-image' aplica a orientação EXIF
//   (as fotos tiradas ao alto com o telemóvel ficavam deitadas);
// - o lado mais curto fica com 512 px no máximo (o vídeo nunca as mostra maiores
//   do que ~400 px), para os props do vídeo não pesarem dezenas de MB.

const MAX_SHORT_SIDE = 512
const CONCURRENCY = 4

export async function normalizePhoto(bytes: Uint8Array, type: string): Promise<string | null> {
  let bmp: ImageBitmap | null = null
  try {
    const blob = new Blob([bytes as BlobPart], type ? { type } : undefined)
    bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SHORT_SIDE / Math.min(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * scale))
    const h = Math.max(1, Math.round(bmp.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    // Fundo para as fotos PNG com transparência (o JPEG não tem alfa).
    ctx.fillStyle = '#1e3a8a'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bmp, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', 0.9)
  } catch {
    return null // não é uma imagem que o Chromium consiga ler: fica com a inicial
  } finally {
    bmp?.close()
  }
}

/** Descarrega (processo principal) e normaliza (aqui) as fotos. Devolve url → data URL. */
export async function photosToDataUrls(urls: string[], onProgress?: (done: number, total: number) => void): Promise<Record<string, string>> {
  const unique = [...new Set(urls)]
  const out: Record<string, string> = {}
  let next = 0
  let done = 0
  async function worker() {
    while (next < unique.length) {
      const url = unique[next++]
      const file = await window.api.images.download(url).catch(() => null)
      if (file) {
        const data = await normalizePhoto(file.bytes, file.type)
        if (data) out[url] = data
      }
      onProgress?.(++done, unique.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, unique.length) }, worker))
  return out
}
