import { app, powerSaveBlocker } from 'electron'
import { existsSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { resourcesRoot } from './paths'
import type { RenderProgress } from '../shared/types'

// Exportação do MP4 com o Remotion, no processo principal (guia oficial do Remotion
// para Electron). Na app instalada o projeto Remotion já vem empacotado
// (resources/remotion-bundle) e os binários vêm em resources/binaries/<plataforma>-<arq>/:
//   compositor/                 ffmpeg, ffprobe e o compositor do Remotion
//   chrome-headless-shell/…     o Chrome que tira as fotografias de cada fotograma
// Em desenvolvimento usa os do node_modules.

const COMPOSITION_ID = 'Retrospetiva'

/** Bundle do Remotion: instalada vem em resources/remotion-bundle; em desenvolvimento, na pasta do projeto. */
function bundleDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'remotion-bundle') : join(resourcesRoot(), 'resources', 'remotion-bundle')
}

function binariesDir(): string | null {
  if (!app.isPackaged) return null
  const dir = join(process.resourcesPath, 'binaries', `${process.platform}-${process.arch}`)
  return existsSync(dir) ? dir : null
}

/** Procura o executável do Chrome Headless Shell dentro da pasta (a estrutura muda com a versão). */
function findBrowser(dir: string, depth = 0): string | null {
  if (depth > 5 || !existsSync(dir)) return null
  const name = process.platform === 'win32' ? 'chrome-headless-shell.exe' : 'chrome-headless-shell'
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry)
    if (entry === name && statSync(p).isFile()) return p
    if (statSync(p).isDirectory()) {
      const found = findBrowser(p, depth + 1)
      if (found) return found
    }
  }
  return null
}

function remotionPaths() {
  const bin = binariesDir()
  if (app.isPackaged && !bin) throw new Error(`Faltam os ficheiros de exportação desta app (${process.platform}-${process.arch}). Reinstala a app.`)
  const serveUrl = bundleDir()
  if (!existsSync(join(serveUrl, 'index.html'))) {
    throw new Error(app.isPackaged ? 'Falta o projeto do vídeo nesta app. Reinstala a app.' : 'Falta o bundle do Remotion: corre "npm run bundle:remotion".')
  }
  const browserExecutable = bin ? findBrowser(join(bin, 'chrome-headless-shell')) : null
  if (bin && !browserExecutable) throw new Error('Falta o Chrome de exportação nesta app. Reinstala a app.')
  return { serveUrl, binariesDirectory: bin ? join(bin, 'compositor') : null, browserExecutable }
}

let active: { cancel: () => void; blocker: number } | null = null

export const isRendering = () => active !== null

export function cancelRender() {
  active?.cancel()
}

/** Exporta o vídeo para `output`. Escreve primeiro num ficheiro temporário ao lado e só no fim lhe dá o nome final. */
export async function renderVideo(
  inputProps: Record<string, unknown>,
  output: string,
  onProgress: (p: RenderProgress) => void,
): Promise<{ output: string; seconds: number }> {
  if (active) throw new Error('Já há uma exportação a decorrer.')
  // Carregado só aqui: se faltar alguma coisa ao Remotion, a app abre na mesma e o erro aparece ao exportar.
  const { makeCancelSignal, renderMedia, selectComposition } = await import('@remotion/renderer')
  const { cancelSignal, cancel } = makeCancelSignal()
  const blocker = powerSaveBlocker.start('prevent-app-suspension')
  active = { cancel, blocker }
  const tmp = output.replace(/\.mp4$/i, '') + '.a-exportar.mp4'
  const t0 = Date.now()
  let cancelled = false
  const origCancel = cancel
  active.cancel = () => { cancelled = true; origCancel() }

  try {
    onProgress({ stage: 'preparar', progress: 0, renderedFrames: 0, encodedFrames: 0, totalFrames: 0 })
    const paths = remotionPaths()
    const composition = await selectComposition({
      serveUrl: paths.serveUrl, id: COMPOSITION_ID, inputProps,
      browserExecutable: paths.browserExecutable, binariesDirectory: paths.binariesDirectory,
      logLevel: 'warn',
    })
    if (cancelled) throw new Error('cancelado')
    const total = composition.durationInFrames
    let last = 0
    await renderMedia({
      serveUrl: paths.serveUrl, composition, inputProps,
      codec: 'h264', audioCodec: 'aac', pixelFormat: 'yuv420p',
      // Sem música o MP4 leva na mesma uma faixa AAC (silêncio): alguns leitores e TVs precisam dela.
      enforceAudioTrack: true,
      crf: 18, jpegQuality: 90,
      // bt709 com gama limitada ("tv"): sem isto o MP4 sai yuvj420p (gama completa) e
      // algumas TVs e projetores mostram as cores lavadas.
      colorSpace: 'bt709',
      outputLocation: tmp, overwrite: true,
      browserExecutable: paths.browserExecutable, binariesDirectory: paths.binariesDirectory,
      cancelSignal,
      logLevel: 'warn',
      onProgress: ({ progress, renderedFrames, encodedFrames, stitchStage }) => {
        const now = Date.now()
        if (now - last < 200 && progress < 1) return
        last = now
        onProgress({
          stage: stitchStage === 'muxing' ? 'juntar' : renderedFrames < total ? 'fotogramas' : 'codificar',
          progress, renderedFrames, encodedFrames, totalFrames: total,
        })
      },
    })
    rmSync(output, { force: true })
    renameSync(tmp, output)
    return { output, seconds: Math.round((Date.now() - t0) / 1000) }
  } catch (e) {
    rmSync(tmp, { force: true })
    if (cancelled) throw new Error('CANCELADO')
    throw e
  } finally {
    powerSaveBlocker.stop(blocker)
    active = null
  }
}
