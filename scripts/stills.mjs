// Fotogramas de verificação do vídeo com os dados de exemplo → exports/stills/.
// Uso: node scripts/stills.mjs [--provisional] [--hide-photos] [--portrait] [--short] [--fotos "<pasta>"] [--so <cena>]
// (precisa de npm run bundle:remotion antes). Com --fotos, a cena "O nosso ano" leva fotos dessa pasta.
import { build } from 'esbuild'
import { renderStill, selectComposition } from '@remotion/renderer'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const portrait = process.argv.includes('--portrait')
const short = process.argv.includes('--short')
const outDir = join(root, 'exports', 'stills' + (portrait ? '-vertical' : '') + (short ? '-curto' : ''))
// Com --so só se refazem os fotogramas dessa cena (os outros ficam).
const only = process.argv.includes('--so') ? process.argv[process.argv.indexOf('--so') + 1] : null
if (!only) rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

// Carrega os dados de exemplo e a linha do tempo (TypeScript) com o esbuild.
const tmp = join(root, 'exports', `.stills-lib-${process.pid}.mjs`)
await build({
  stdin: { contents: "export { DEMO_HIGHLIGHTS, DEMO_BOARD } from './src/shared/demo'; export { planForProps } from './src/remotion/timeline'; export { SCENES } from './src/shared/scenes'", resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: tmp, logLevel: 'error',
})
const { DEMO_HIGHLIGHTS, DEMO_BOARD, planForProps, SCENES } = await import(pathToFileURL(tmp).href)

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

/** Largura/altura de um JPEG (marcador SOF), sem bibliotecas. */
function jpegSize(buf) {
  let i = 2
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue }
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2)
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) }
    i += 2 + len
  }
  return { w: 4, h: 3 }
}
const fotosDir = process.argv.includes('--fotos') ? process.argv[process.argv.indexOf('--fotos') + 1] : null
let ourYear = null
if (fotosDir) {
  const files = (await import('node:fs')).readdirSync(fotosDir).filter((f) => /^IMG-.*.jpe?g$/i.test(f))
  const pick = (k) => files.filter((_, i) => i % 19 === k).slice(0, 4)
  const photo = (f) => { const b = readFileSync(join(fotosDir, f)); const { w, h } = jpegSize(b); return { src: `data:image/jpeg;base64,${b.toString('base64')}`, aspect: w / h } }
  ourYear = { events: [
    { id: 'e1', title: 'Investidura', date: '21 de março de 2026', location: 'Igreja de Abrantes', caption: null, photos: pick(3).map(photo), cover: 0 },
    { id: 'e2', title: 'Acampamento de verão', date: '30 de julho a 2 de agosto de 2026', location: 'Serra da Lousã', caption: 'Quatro dias de aventura e amizade.', photos: pick(7).slice(0, 3).map(photo), cover: 1 },
    { id: 'e3', title: 'JA', date: '14 de novembro de 2026', location: 'Igreja', caption: null, photos: pick(11).map(photo), cover: 0 },
  ] }
}

// Direção: três pessoas (uma sem foto) e uma "foto de grupo" 3:2 desenhada.
const board = { people: DEMO_BOARD.map((p, i) => ({ ...p, avatar_url: i < 2 ? `https://exemplo/${p.user_id}.png` : null })), photo: null }
board.people.forEach((p, i) => { if (p.avatar_url) photos[p.avatar_url] = photo(200 + i * 80) })
const figure = (x, hue) => `<circle cx="${x}" cy="330" r="85" fill="hsl(${hue},60%,75%)"/><rect x="${x - 120}" y="430" width="240" height="370" rx="90" fill="hsl(${hue},60%,45%)"/>`
board.photo = { aspect: 1.5, src: `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#7fb38a"/>${figure(300, 20)}${figure(600, 210)}${figure(900, 330)}</svg>`).toString('base64')}` }

const inputProps = {
  club: { nome: 'Desbravadores de Abrantes', siteUrl: 'desbravadores-abrantes.vercel.app', logo },
  year: 2026, provisional: process.argv.includes('--provisional'), highlights, photos,
  hidePhotos: process.argv.includes('--hide-photos'), scenes: SCENES.map((s) => s.id),
  format: portrait ? 'portrait' : 'landscape', cut: short ? 'short' : 'full', ourYear, board,
}

const serveUrl = join(root, 'resources', 'remotion-bundle')
const composition = await selectComposition({ serveUrl, id: 'Retrospetiva', inputProps })
const plan = planForProps(inputProps)
console.log(`Duração: ${(composition.durationInFrames / 30).toFixed(1)} s · ${composition.width}×${composition.height}`)

// Onde tirar fotogramas em cada cena (fração da cena).
const SHOTS = {
  nossoano: [0.03, 0.075, 0.12, 0.2, 0.42, 0.55],
  abertura: [0.12, 0.6, 0.95], numeros: [0.5, 0.95], jogos: [0.25, 0.9], recordes: [0.06, 0.22, 0.95],
  classes: [0.95], familias: [0.55, 0.95], podio: [0.12, 0.3, 0.5, 0.62, 0.8, 0.97], fecho: [0.15, 0.7],
  direcao: [0.15, 0.45, 0.62, 0.9],
}
let start = 0
for (const s of plan.scenes) {
  for (const f of only && s.id !== only ? [] : SHOTS[s.id] ?? [0.5]) {
    const frame = Math.min(composition.durationInFrames - 1, start + Math.round(s.frames * f))
    const output = join(outDir, `${s.id}-${String(Math.round(f * 100)).padStart(2, '0')}.png`)
    await renderStill({ serveUrl, composition, inputProps, frame, output, scale: 0.5 })
  }
  console.log(`${s.id}: ${(s.frames / 30).toFixed(1)} s`)
  start += s.frames - 20
}
rmSync(tmp, { force: true })
console.log('Fotogramas em', outDir)
