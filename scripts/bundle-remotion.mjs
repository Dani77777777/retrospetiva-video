// Empacota o projeto Remotion (src/remotion) para resources/remotion-bundle.
// Corre antes de compilar a app: a app instalada nunca empacota nada, só usa esta pasta.
import { bundle } from '@remotion/bundler'
import { rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'resources', 'remotion-bundle')

rmSync(outDir, { recursive: true, force: true })
let last = -1
const location = await bundle({
  entryPoint: join(root, 'src', 'remotion', 'index.ts'),
  outDir,
  onProgress: (p) => {
    const step = Math.floor(p / 25) * 25
    if (step !== last) { last = step; console.log(`Remotion: ${step}%`) }
  },
})
console.log(`Projeto Remotion empacotado em ${location}`)
