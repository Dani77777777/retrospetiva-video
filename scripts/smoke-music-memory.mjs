// As músicas ficam lembradas: junta duas, muda a ordem, fecha e reabre a app; depois uma delas
// desaparece do computador. Capturas em exports/musicas/.
// Uso: node scripts/smoke-music-memory.mjs   (precisa de electron-vite build antes)
import { _electron as electron } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const shots = join(root, 'exports', 'musicas')
mkdirSync(shots, { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'retro-memoria-'))
const ff = join(root, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
const ok = (c, nome) => { if (!c) throw new Error(`FALHOU: ${nome}`); console.log('✓', nome) }

/** Música de teste: um bombo em cada batida, a 120 BPM. */
function musica(nome, segundos) {
  const SR = 22050, n = segundos * SR, d = Buffer.alloc(44 + n * 2), passo = SR / 2
  d.write('RIFF'); d.writeUInt32LE(36 + n * 2, 4); d.write('WAVEfmt ', 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22)
  d.writeUInt32LE(SR, 24); d.writeUInt32LE(SR * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write('data', 36); d.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) {
    const k = i % passo, forte = Math.floor(i / passo) % 4 === 0 ? 0.6 : 0.35
    d.writeInt16LE(Math.round((0.05 * Math.sin(i / 8) + forte * Math.exp(-k / 1100) * Math.sin((2 * Math.PI * 60 * k) / SR)) * 32767), 44 + i * 2)
  }
  const wav = join(tmp, 'x.wav'), out = join(tmp, nome)
  writeFileSync(wav, d)
  execFileSync(ff, ['-v', 'error', '-y', '-i', wav, '-c:a', 'aac', '-f', 'mp4', out])
  return out
}
const alfa = musica('Alfa.m4a', 20), beta = musica('Beta.m4a', 30)

const erros = []
let app
async function abrir() {
  app = await electron.launch({ args: [root], env: { ...process.env, RETRO_USER_DATA: join(tmp, 'dados') } })
  const page = await app.firstWindow()
  page.on('pageerror', (e) => erros.push(e.message))
  const demo = page.getByRole('button', { name: /dados de exemplo/ })
  const clube = page.locator('.club-main').first()
  await demo.or(clube).first().waitFor({ timeout: 20000 })
  if (await clube.count()) await clube.click()
  await demo.click()
  await page.locator('.music-add:not([disabled])').waitFor({ timeout: 20000 })
  return page
}
const nomes = async (page) => (await page.locator('.music-name').allInnerTexts()).join()
try {
  let page = await abrir()
  ok((await nomes(page)) === '', 'na primeira vez não há músicas')
  await app.evaluate(({ dialog }, filePaths) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths }) }, [alfa, beta])
  await page.locator('.music-add').click()
  await page.locator('.music-file').nth(1).waitFor({ timeout: 20000 })
  await page.locator('.music-add:not([disabled])').waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: 'Subir Beta.m4a' }).click()
  const antes = await page.locator('.music-list').innerText(), ritmo = await page.locator('.beat').innerText()
  await app.close()

  page = await abrir()
  ok((await nomes(page)) === 'Beta.m4a,Alfa.m4a', 'ao reabrir estão lá as duas, pela mesma ordem')
  ok((await page.locator('.music-list').innerText()) === antes && (await page.locator('.beat').innerText()) === ritmo, 'com a mesma duração e o mesmo ritmo')
  const url = await page.evaluate(async () => (await window.api.music.load('nenhum')).tracks.length)
  ok(url === 0, 'outro clube não as recebe')
  await page.locator('.music-list').scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(shots, '3-lembradas.png') })
  await app.close()

  renameSync(alfa, join(tmp, 'mudou.m4a'))
  page = await abrir()
  ok((await nomes(page)) === 'Beta.m4a' && await page.locator('.alert.warn', { hasText: 'Alfa.m4a' }).isVisible(), 'se um ficheiro desaparecer, avisa qual e fica com as outras')
  await app.close()
  renameSync(join(tmp, 'mudou.m4a'), alfa)
  page = await abrir()
  ok((await nomes(page)) === 'Beta.m4a,Alfa.m4a', 'se o ficheiro voltar, volta à lista')
  await app.close()

  // Ficheiro alterado: analisa-o outra vez e guarda logo a análise nova.
  const guardadas = () => { const d = join(tmp, 'dados', 'musicas'); return JSON.parse(readFileSync(join(d, readdirSync(d)[0]), 'utf8')).tracks }
  const nova = new Date(Date.now() - 3600_000)
  utimesSync(alfa, nova, nova)
  page = await abrir()
  await page.waitForTimeout(300)
  ok((await nomes(page)) === 'Beta.m4a,Alfa.m4a' && Math.abs(guardadas()[1].mtimeMs - nova.getTime()) < 2 && guardadas()[1].beat, 'um ficheiro alterado é analisado de novo só uma vez')
  await page.getByRole('button', { name: 'Tirar Beta.m4a' }).click()
  await page.waitForTimeout(300)
  await app.close()
  page = await abrir()
  ok((await nomes(page)) === 'Alfa.m4a', 'uma música tirada não volta')
  ok(erros.length === 0, `sem erros na interface ${erros.slice(0, 3).join(' | ')}`)
} catch (e) {
  console.error(e.message, erros.slice(0, 5))
  process.exitCode = 1
} finally {
  await app?.close().catch(() => {})
  try { rmSync(tmp, { recursive: true, force: true }) } catch { /* o Windows ainda pode ter um ficheiro aberto */ }
}
