// Teste das fotos dentro do Electron: download pelo IPC + descodificação no Chromium
// (orientação EXIF e redução). Uso: node scripts/test-photos.mjs [url-de-uma-foto]
import { _electron as electron } from 'playwright-core'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const userData = mkdtempSync(join(tmpdir(), 'retro-photos-'))
const app = await electron.launch({ args: [root], env: { ...process.env, RETRO_USER_DATA: userData } })

/** Insere um bloco EXIF com Orientation = `o` a seguir ao início do JPEG. */
function withExifOrientation(jpeg, o) {
  const tiff = Buffer.from([
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // "MM", 42, IFD em 8
    0x00, 0x01, // 1 entrada
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, o, 0x00, 0x00, // Orientation, SHORT, 1, valor
    0x00, 0x00, 0x00, 0x00, // sem próximo IFD
  ])
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff])
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]), payload])
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)])
}

// A mesma lógica de src/renderer/src/photos.ts (normalizePhoto), corrida na página.
const NORMALIZE = async ({ bytes, type }) => {
  const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], type ? { type } : undefined), { imageOrientation: 'from-image' })
  const scale = Math.min(1, 512 / Math.min(bmp.width, bmp.height))
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale)
  const c = document.createElement('canvas'); c.width = w; c.height = h
  c.getContext('2d').drawImage(bmp, 0, 0, w, h)
  const url = c.toDataURL('image/jpeg', 0.9)
  return { w, h, kb: Math.round(url.length / 1024) }
}

let failed = false
try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')

  // 1. Foto deitada (400×200) com EXIF "rodar 90°" → tem de sair de pé (200×400).
  const base = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 200
    const g = c.getContext('2d'); g.fillStyle = '#c00'; g.fillRect(0, 0, 400, 200); g.fillStyle = '#fff'; g.fillRect(0, 0, 100, 200)
    const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9))
    return Array.from(new Uint8Array(await b.arrayBuffer()))
  })
  const rotated = withExifOrientation(Buffer.from(base), 6)
  const r1 = await page.evaluate(NORMALIZE, { bytes: Array.from(rotated), type: 'image/jpeg' })
  const ok1 = r1.w === 200 && r1.h === 400
  console.log(`EXIF rodar 90°: ${r1.w}×${r1.h} ${ok1 ? 'OK (de pé)' : 'FALHOU (continua deitada)'}`)
  failed ||= !ok1

  // 2. Foto grande verdadeira (se for dada), pelo IPC do processo principal.
  const url = process.argv[2]
  if (url) {
    const r2 = await page.evaluate(async ({ url }) => {
      const t0 = performance.now()
      const f = await window.api.images.download(url)
      if (!f) return null
      const t1 = performance.now()
      const bmp = await createImageBitmap(new Blob([f.bytes], { type: f.type }), { imageOrientation: 'from-image' })
      const scale = Math.min(1, 512 / Math.min(bmp.width, bmp.height))
      const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale)
      const c = document.createElement('canvas'); c.width = w; c.height = h
      c.getContext('2d').drawImage(bmp, 0, 0, w, h)
      const data = c.toDataURL('image/jpeg', 0.9)
      return { mb: (f.bytes.length / 1048576).toFixed(1), type: f.type, dl: Math.round(t1 - t0), dec: Math.round(performance.now() - t1), orig: `${bmp.width}×${bmp.height}`, w, h, kb: Math.round(data.length / 1024) }
    }, { url })
    if (!r2) { console.log('Download: FALHOU'); failed = true }
    else console.log(`Download: ${r2.mb} MB (${r2.type}) em ${r2.dl} ms; ${r2.orig} → ${r2.w}×${r2.h}, ${r2.kb} KB em ${r2.dec} ms`)
  }
} finally {
  await app.close()
  rmSync(userData, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
