// Fotogramas de verificação do vídeo com os dados de exemplo → exports/stills/.
// Uso: node scripts/stills.mjs [--provisional] [--hide-photos] [--portrait] [--short]   (precisa de npm run bundle:remotion antes)
import { build } from 'esbuild'
import { renderStill, selectComposition } from '@remotion/renderer'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const portrait = process.argv.includes('--portrait')
const short = process.argv.includes('--short')
const outDir = join(root, 'exports', 'stills' + (portrait ? '-vertical' : '') + (short ? '-curto' : ''))
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

// Carrega os dados de exemplo e a linha do tempo (TypeScript) com o esbuild.
const tmp = join(root, 'exports', '.stills-lib.mjs')
await build({
  stdin: { contents: "export { DEMO_HIGHLIGHTS } from './src/shared/demo'; export { planForProps } from './src/remotion/timeline'; export { SCENES } from './src/shared/scenes'", resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: tmp, logLevel: 'error',
})
const { DEMO_HIGHLIGHTS, planForProps, SCENES } = await import(pathToFileURL(tmp).href)

const logo = `data:image/png;base64,${readFileSync(join(root, 'clubs', 'logos', 'desbravadores.png')).toString('base64')}`
// "Fotos" de teste: círculos coloridos em SVG para alguns membros (testa o caminho das fotos).
const photo = (hue) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},70%,60%)"/><stop offset="1" stop-color="hsl(${hue + 40},70%,35%)"/></linearGradient></defs><rect width="200" height="200" fill="url(#g)"/><circle cx="100" cy="80" r="38" fill="rgba(255,255,255,.85)"/><ellipse cx="100" cy="185" rx="70" ry="55" fill="rgba(255,255,255,.85)"/></svg>`).toString('base64')}`
const highlights = JSON.parse(JSON.stringify(DEMO_HIGHLIGHTS))
const photos = {}
for (const [i, t] of highlights.top.entries()) {
  if (i % 2 === 0) { t.avatar_url = `https://exemplo/${t.user_id}.png`; photos[t.avatar_url] = photo(i * 37) }
}
// As mesmas pessoas noutros destaques ficam com a mesma foto.
const byId = Object.fromEntries(highlights.top.map((t) => [t.user_id, t.avatar_url]))
const fix = (p) => { if (p && byId[p.user_id]) p.avatar_url = byId[p.user_id] }
for (const k of ['most_plays', 'daily_streak', 'weekly_questions', 'attendance', 'vanaarca_best', 'vanaquest_streak']) fix(highlights[k])
for (const g of highlights.games) fix(g.top)
for (const s of highlights.best_by_section) fix(s)
for (const f of [highlights.family, ...highlights.families]) for (const m of f?.members ?? []) fix(m)

const inputProps = {
  club: { nome: 'Desbravadores de Abrantes', siteUrl: 'desbravadores-abrantes.vercel.app', logo },
  year: 2026, provisional: process.argv.includes('--provisional'), highlights, photos,
  hidePhotos: process.argv.includes('--hide-photos'), scenes: SCENES.map((s) => s.id),
  format: portrait ? 'portrait' : 'landscape', cut: short ? 'short' : 'full',
}

const serveUrl = join(root, 'resources', 'remotion-bundle')
const composition = await selectComposition({ serveUrl, id: 'Retrospetiva', inputProps })
const plan = planForProps(inputProps)
console.log(`Duração: ${(composition.durationInFrames / 30).toFixed(1)} s · ${composition.width}×${composition.height}`)

// Onde tirar fotogramas em cada cena (fração da cena).
const SHOTS = {
  abertura: [0.12, 0.6, 0.95], numeros: [0.5, 0.95], jogos: [0.25, 0.9], recordes: [0.06, 0.22, 0.95],
  classes: [0.95], familias: [0.55, 0.95], podio: [0.12, 0.3, 0.5, 0.62, 0.8, 0.97], fecho: [0.15, 0.7],
}
let start = 0
for (const s of plan.scenes) {
  for (const f of SHOTS[s.id] ?? [0.5]) {
    const frame = Math.min(composition.durationInFrames - 1, start + Math.round(s.frames * f))
    const output = join(outDir, `${s.id}-${String(Math.round(f * 100)).padStart(2, '0')}.png`)
    await renderStill({ serveUrl, composition, inputProps, frame, output, scale: 0.5 })
  }
  console.log(`${s.id}: ${(s.frames / 30).toFixed(1)} s`)
  start += s.frames - 20
}
rmSync(tmp, { force: true })
console.log('Fotogramas em', outDir)
