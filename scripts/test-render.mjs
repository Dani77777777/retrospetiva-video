// Teste rápido da exportação fora da app: renderiza alguns segundos do bundle
// (resources/remotion-bundle) para exports/teste.mp4. Uso: node scripts/test-render.mjs
import { ensureBrowser, renderMedia, selectComposition } from '@remotion/renderer'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const serveUrl = join(root, 'resources', 'remotion-bundle')
const out = join(root, 'exports', 'teste.mp4')
mkdirSync(dirname(out), { recursive: true })

const inputProps = {
  club: { nome: 'Clube de Teste', siteUrl: 'clube.pt', logo: '' },
  year: 2026, provisional: true, highlights: {}, photos: {}, hidePhotos: false, scenes: [],
}

const browser = await ensureBrowser()
console.log('Browser:', browser.type, browser.path ?? '')
const composition = await selectComposition({ serveUrl, id: 'Retrospetiva', inputProps })
console.log(`Composição: ${composition.width}x${composition.height} @ ${composition.fps} fps, ${composition.durationInFrames} frames`)
const t0 = Date.now()
await renderMedia({
  serveUrl, composition, inputProps, codec: 'h264', audioCodec: 'aac', outputLocation: out,
  onProgress: ({ progress }) => process.stdout.write(`\r${Math.round(progress * 100)}%   `),
})
console.log(`\nFeito em ${((Date.now() - t0) / 1000).toFixed(1)} s → ${out}`)
