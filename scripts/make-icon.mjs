// Gera build/icon.png (1024×1024, fundo transparente) a partir de scripts/icon/index.tsx.
// O electron-builder faz o .ico (Windows) e o .icns (Mac) a partir deste PNG.
import { bundle } from '@remotion/bundler'
import { renderStill, selectComposition } from '@remotion/renderer'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const logo = `data:image/png;base64,${readFileSync(join(root, 'clubs', 'logos', 'desbravadores.png')).toString('base64')}`
const outDir = join(tmpdir(), `retro-icon-${Date.now()}`)
const serveUrl = await bundle({ entryPoint: join(root, 'scripts', 'icon', 'index.tsx'), outDir })
const inputProps = { logo }
const composition = await selectComposition({ serveUrl, id: 'Icone', inputProps })
mkdirSync(join(root, 'build'), { recursive: true })
const output = join(root, 'build', 'icon.png')
await renderStill({ serveUrl, composition, inputProps, output, imageFormat: 'png', overwrite: true })
rmSync(outDir, { recursive: true, force: true })
console.log('Ícone em', output)
