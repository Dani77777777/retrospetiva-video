// Mede a exportação de um troço do vídeo (dados de exemplo) com várias opções.
// Uso: node scripts/bench-render.mjs <fotogramas> <concorrência|default> [bt709|default]
import { build } from 'esbuild'
import { renderMedia, selectComposition } from '@remotion/renderer'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const [framesArg = '300', concArg = 'default', colorArg = 'bt709'] = process.argv.slice(2)
const tmp = join(root, 'exports', '.bench-lib.mjs')
mkdirSync(dirname(tmp), { recursive: true })
await build({
  stdin: { contents: "export { DEMO_HIGHLIGHTS } from './src/shared/demo'; export { SCENES } from './src/shared/scenes'", resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: tmp, logLevel: 'error',
})
const { DEMO_HIGHLIGHTS, SCENES } = await import(pathToFileURL(tmp).href)
rmSync(tmp, { force: true })

const logo = `data:image/png;base64,${readFileSync(join(root, 'clubs', 'logos', 'desbravadores.png')).toString('base64')}`
const inputProps = {
  club: { nome: 'Desbravadores de Abrantes', siteUrl: 'desbravadores-abrantes.vercel.app', logo },
  year: 2026, provisional: true, highlights: DEMO_HIGHLIGHTS, photos: {}, hidePhotos: false, scenes: SCENES.map((s) => s.id), music: null,
}
const serveUrl = join(root, 'resources', 'remotion-bundle')
const out = join(root, 'exports', 'test', `bench-${framesArg}-${concArg}-${colorArg}.mp4`)
const composition = await selectComposition({ serveUrl, id: 'Retrospetiva', inputProps })
const n = Number(framesArg)
// Troço do meio do vídeo (números/jogos), que tem mais elementos do que a abertura.
const start = Math.min(composition.durationInFrames - n, 400)
const t0 = Date.now()
await renderMedia({
  serveUrl, composition, inputProps, codec: 'h264', audioCodec: 'aac', pixelFormat: 'yuv420p', enforceAudioTrack: true,
  crf: 18, jpegQuality: 90, outputLocation: out, overwrite: true, frameRange: [start, start + n - 1], logLevel: 'error',
  concurrency: concArg === 'default' ? null : Number(concArg),
  colorSpace: colorArg === 'default' ? undefined : colorArg,
  chromiumOptions: process.env.GL ? { gl: process.env.GL } : undefined,
})
const s = (Date.now() - t0) / 1000
const ffprobe = join(root, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffprobe.exe')
const probe = execFileSync(ffprobe, ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=pix_fmt,color_range,color_space', '-of', 'compact=p=0', out]).toString().trim()
console.log(`${n} fotogramas · concorrência ${concArg} · cor ${colorArg}: ${s.toFixed(1)} s (${(n / s).toFixed(1)} fps) → vídeo de 2:33 ≈ ${Math.round((4579 / n) * s / 60)} min · ${probe}`)
