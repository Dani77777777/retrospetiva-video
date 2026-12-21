// Várias músicas: gera três (tons e ritmos diferentes), junta-as na app, muda a ordem com as setas
// e a arrastar, tira e volta a juntar, e confirma no som exportado que tocam por essa ordem.
// Uso: npx electron-vite build && node scripts/smoke-music.mjs   (precisa de npm run bundle:remotion;
// capturas em exports/musicas/). Serve as duas apps (Retrospetiva em Vídeo e Retrospetiva Nacional).
import { _electron as electron } from 'playwright-core'
import { renderMedia, selectComposition } from '@remotion/renderer'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const shots = join(root, 'exports', 'musicas')
mkdirSync(shots, { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'retro-musica-'))
const ff = join(root, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
const ok = (c, nome) => { if (!c) throw new Error(`FALHOU: ${nome}`); console.log('✓', nome) }
const SR = 22050

/** Uma música: um tom contínuo, bombo em cada batida e (opcional) silêncio no fim. */
function musica(nome, hz, bpm, segundos, silencio = 0) {
  const n = Math.round((segundos + silencio) * SR), d = Buffer.alloc(44 + n * 2), passo = (60 / bpm) * SR
  d.write('RIFF'); d.writeUInt32LE(36 + n * 2, 4); d.write('WAVEfmt ', 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22)
  d.writeUInt32LE(SR, 24); d.writeUInt32LE(SR * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write('data', 36); d.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < segundos * SR; i++) {
    const k = i % passo, forte = Math.floor(i / passo) % 4 === 0 ? 0.5 : 0.3
    d.writeInt16LE(Math.round((0.2 * Math.sin((2 * Math.PI * hz * i) / SR) + forte * Math.exp(-k / (SR * 0.05)) * Math.sin((2 * Math.PI * 60 * k) / SR)) * 32767), 44 + i * 2)
  }
  const wav = join(tmp, 'x.wav'), out = join(tmp, nome)
  writeFileSync(wav, d)
  execFileSync(ff, ['-v', 'error', '-y', '-i', wav, '-c:a', 'aac', '-f', 'mp4', out])
  return out
}
const HZ = { 'Alfa.m4a': 440, 'Beta.m4a': 880, 'Gama.m4a': 1320 }
const [alfa, beta, gama] = [musica('Alfa.m4a', 440, 120, 22, 3), musica('Beta.m4a', 880, 100, 18), musica('Gama.m4a', 1320, 140, 40)]
const estragada = join(tmp, 'Estragada.mp3')
writeFileSync(estragada, 'isto não é música')

const app = await electron.launch({ args: [root], env: { ...process.env, RETRO_USER_DATA: join(tmp, 'dados') } })
const erros = []
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => erros.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/^INFO:|ERR_UNKNOWN|Failed to load resource/.test(m.text())) erros.push(m.text()) })
  await page.setViewportSize({ width: 1280, height: 1000 }).catch(() => {})
  const demo = page.getByRole('button', { name: /dados de exemplo/ })
  const clube = page.locator('.club-main').first()
  await demo.or(clube).first().waitFor({ timeout: 20000 })
  if (await clube.count()) await clube.click()
  await demo.click()
  await page.getByText('Pré-visualização').waitFor({ timeout: 20000 })
  await page.getByText('Vertical curto').click()

  const abrir = (...f) => app.evaluate(({ dialog }, filePaths) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths }) }, f)
  const nomes = () => page.locator('.music-name').allInnerTexts()
  const lista = page.locator('.music-file')
  const juntar = page.locator('.music-add')
  const espera = async (n) => { await lista.nth(n - 1).waitFor({ timeout: 20000 }); await page.locator('.music-add:not([disabled])').waitFor({ timeout: 20000 }) }

  await abrir(alfa)
  await juntar.click(); await espera(1)
  ok(await page.locator('.alert.warn', { hasText: 'Junta outra música' }).isVisible(), 'uma música curta: avisa quanto falta e pede outra')
  ok((await lista.first().innerText()).includes('dura 0:22'), 'o silêncio do fim do ficheiro não conta')
  await page.locator('.music-list').scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(shots, '1-falta-musica.png') })

  await abrir(gama, beta, estragada)
  await juntar.click(); await espera(3)
  ok((await nomes()).join() === 'Alfa.m4a,Beta.m4a,Gama.m4a', 'junta várias de uma vez')
  ok(await page.locator('.alert.error', { hasText: 'Estragada.mp3' }).isVisible(), 'um ficheiro estragado é recusado sem perder os outros')
  ok(await page.locator('.alert.warn', { hasText: 'Junta outra música' }).count() === 0, 'com as três já chega para o vídeo')

  await page.getByRole('button', { name: 'Subir Gama.m4a' }).click()
  ok((await nomes()).join() === 'Alfa.m4a,Gama.m4a,Beta.m4a', 'setas: muda a ordem')
  await lista.nth(2).dragTo(lista.nth(0))
  ok((await nomes()).join() === 'Beta.m4a,Alfa.m4a,Gama.m4a', 'arrastar: muda a ordem')
  await page.getByRole('button', { name: 'Tirar Alfa.m4a' }).click()
  ok((await nomes()).join() === 'Beta.m4a,Gama.m4a', 'tirar uma música')
  await abrir(alfa)
  await juntar.click(); await espera(3)
  await page.getByRole('button', { name: 'Subir Alfa.m4a' }).click()
  await page.screenshot({ path: join(shots, '2-lista.png') })

  // A pré-visualização toca por cima da passagem entre as duas primeiras (aos ~16 s).
  await page.locator('.player-wrap button').first().click()
  await page.waitForTimeout(19000)
  const aTocar = await page.evaluate(() => [...document.querySelectorAll('audio')].filter((a) => /\/musica\//.test(a.currentSrc || a.src) && !a.paused).length)
  ok(aTocar === 1, 'a pré-visualização passou para a segunda música')
  await page.locator('.player-wrap button').first().click()

  // Exportar: fica com os props que a app mandaria e exporta só o som (rápido).
  await app.evaluate(({ dialog, ipcMain }, f) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: f })
    ipcMain.removeHandler('render:start')
    ipcMain.handle('render:start', (_e, p) => { globalThis.props = p; return { output: f, seconds: 1 } })
  }, join(tmp, 'x.mp4'))
  await page.locator('.export-btn').click()
  await page.waitForTimeout(800)
  const inputProps = await app.evaluate(() => globalThis.props)
  ok(inputProps?.music?.tracks.length === 3 && inputProps.syncToMusic, 'a exportação leva as três músicas')
  inputProps.sfx = false // só a música, para medir
  const serveUrl = join(root, 'resources', 'remotion-bundle')
  const id = existsSync(join(root, 'src', 'remotion', 'RetrospetivaNacional.tsx')) ? 'RetrospetivaNacional' : 'Retrospetiva'
  const composition = await selectComposition({ serveUrl, id, inputProps })
  const fim = composition.durationInFrames / 30
  /** Exporta o som entre dois momentos do vídeo; devolve a força de cada tom num instante (Goertzel, meio segundo). */
  const som = async (de, ate) => {
    const wav = join(tmp, `som-${de}.wav`), mono = join(tmp, `mono-${de}.wav`)
    await renderMedia({
      serveUrl, composition, inputProps, codec: 'wav', outputLocation: wav, logLevel: 'error', concurrency: 2,
      frameRange: [Math.round(de * 30), Math.min(composition.durationInFrames, Math.round(ate * 30)) - 1],
    })
    execFileSync(ff, ['-v', 'error', '-y', '-i', wav, '-ac', '1', '-ar', '8000', '-c:a', 'pcm_s16le', mono])
    const b = readFileSync(mono), a0 = b.indexOf('data') + 8
    const x = Float32Array.from({ length: (b.length - a0) >> 1 }, (_, i) => b.readInt16LE(a0 + i * 2) / 32768)
    return (t) => Object.fromEntries(Object.entries(HZ).map(([n, hz]) => {
      let re = 0, im = 0
      for (let i = 0; i < 4000; i++) { const v = x[Math.round((t - 0.25 - de) * 8000) + i] ?? 0; re += v * Math.cos((2 * Math.PI * hz * i) / 8000); im += v * Math.sin((2 * Math.PI * hz * i) / 8000) }
      return [n.slice(0, -4), Math.hypot(re, im) / 2000]
    }))
  }
  const forca = (o) => Math.hypot(...Object.values(o))
  const maior = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0][0]
  // Beta 0–18 s, Alfa 16–38,25 s, Gama 36,25 s–fim
  const p1 = await som(15, 19), p2 = await som(35, 39.5), p3 = await som(fim - 5, fim)
  ok([maior(p1(15.5)), maior(p1(18.6)), maior(p2(35.5)), maior(p2(39)), maior(p3(fim - 4.5))].join() === 'Beta,Alfa,Alfa,Gama,Gama', `no som exportado tocam pela ordem escolhida (vídeo de ${fim.toFixed(1)} s)`)
  const meio = p1(17)
  ok(meio.Beta > 0.03 && meio.Alfa > 0.03, 'a meio da passagem ouvem-se as duas')
  const ref = forca(p1(15.5))
  const niveis = [[p1, 15.5, 18.6], [p2, 35.5, 39]].flatMap(([p, a, b]) => Array.from({ length: Math.floor((b - a) / 0.25) }, (_, i) => forca(p(a + i / 4)) / ref))
  ok(Math.min(...niveis) > 0.75, `sem buracos nas passagens (nível mínimo ${Math.round(Math.min(...niveis) * 100)} %)`)
  ok(forca(p3(fim - 0.4)) < ref * 0.35, 'no fim do vídeo o som baixa')
  ok(erros.length === 0, `sem erros na interface ${erros.slice(0, 3).join(' | ')}`)
} catch (e) {
  console.error(e.message, erros.slice(0, 5))
  await (await app.firstWindow()).screenshot({ path: join(shots, 'falhou.png') }).catch(() => {})
  process.exitCode = 1
} finally {
  await app.close().catch(() => {})
  try { rmSync(tmp, { recursive: true, force: true }) } catch { /* o Windows ainda pode ter um ficheiro aberto */ }
}
