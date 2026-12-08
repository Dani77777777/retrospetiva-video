// Descodificar uma foto (dentro de um worker), com a orientação EXIF aplicada.
// JPEG/PNG/WebP: o Chromium. HEIC/HEIF (iPhone): libheif (WebAssembly), só quando é preciso.

type HeifImage = {
  get_width(): number
  get_height(): number
  display(target: { data: Uint8ClampedArray; width: number; height: number }, cb: (r: { data: Uint8ClampedArray } | null) => void): void
}
type Libheif = { HeifDecoder: new () => { decode(buf: ArrayBuffer | Uint8Array): HeifImage[] } }

let heif: Promise<Libheif> | null = null
const loadHeif = () => {
  if (!heif) heif = import('libheif-js/libheif-wasm/libheif-bundle.mjs').then((m) => (m.default as () => Libheif)())
  return heif
}

export const isHeic = (name: string, type = '') => /\.(heic|heif)$/i.test(name) || /image\/hei[cf]/.test(type)

async function decodeHeic(buf: ArrayBuffer): Promise<ImageBitmap> {
  const lib = await loadHeif()
  const images = new lib.HeifDecoder().decode(new Uint8Array(buf))
  if (!images.length) throw new Error('HEIC sem imagens')
  const img = images[0]
  const width = img.get_width()
  const height = img.get_height()
  const data = await new Promise<Uint8ClampedArray>((resolve, reject) => {
    img.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (r) => (r ? resolve(r.data) : reject(new Error('HEIC ilegível'))))
  })
  return createImageBitmap(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height))
}

/**
 * Descodifica a foto. Com `maxHeight`, o Chromium já descodifica reduzido (muito mais
 * rápido nas fotos de 12 MP).
 */
export async function decodePhoto(blob: Blob, name: string, maxHeight?: number): Promise<ImageBitmap> {
  if (isHeic(name, blob.type)) {
    const full = await decodeHeic(await blob.arrayBuffer())
    if (!maxHeight || full.height <= maxHeight) return full
    const scaled = await createImageBitmap(full, { resizeHeight: maxHeight, resizeQuality: 'high' })
    full.close()
    return scaled
  }
  if (!maxHeight) return createImageBitmap(blob, { imageOrientation: 'from-image' })
  // Uma só descodificação, já à altura pedida (a largura segue a proporção).
  return createImageBitmap(blob, { imageOrientation: 'from-image', resizeHeight: maxHeight, resizeQuality: 'medium' })
}
