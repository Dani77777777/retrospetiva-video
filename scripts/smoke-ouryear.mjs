// Teste de ponta a ponta da cena "O nosso ano": importar a pasta, confirmar as sugestões,
// analisar (nível 1), voltar ao vídeo e exportar o MP4 com as fotos (e música, se for dada).
// Uso: node scripts/smoke-ouryear.mjs "<pasta>" [executável] [música]
import { _electron as electron } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const [folder, exe, music] = process.argv.slice(2).map((a) => (a === '-' ? undefined : a))
const out = join(root, 'exports', 'test', 'retrospetiva-com-fotos.mp4')
mkdirSync(dirname(out), { recursive: true })
rmSync(out, { force: true })
const userData = mkdtempSync(join(tmpdir(), 'retro-ouryear-'))
const env = { ...process.env, RETRO_USER_DATA: userData, RETRO_NO_UPDATES: '1' }
const app = await electron.launch(exe ? { executablePath: exe, args: ['--demo'], env } : { args: [root], env })
const fail = (m) => { throw new Error(m) }
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('ERRO NA PÁGINA:', e.message))
  await page.locator('.club-main').first().click()
  await page.getByText('Usar dados de exemplo').click()
  await page.getByText('Pré-visualização').waitFor({ timeout: 30000 })
  await page.locator('.chip').first().click()
  await page.waitForTimeout(800)
  const before = await page.locator('.duration').innerText()

  // Fotos: importar, confirmar, analisar.
  await page.getByRole('tab', { name: 'Fotos dos eventos' }).click()
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, folder)
  await page.getByRole('button', { name: 'Importar pasta…' }).click()
  await page.locator('.photos-main .alert.warn', { hasText: 'ficheiros novos' }).waitFor({ timeout: 120000 })
  await page.getByRole('button', { name: /Confirmar as \d+ sugestões/ }).click()
  await page.getByRole('tab', { name: '2. Escolher para o vídeo' }).click()
  await page.getByText('Todas analisadas').waitFor({ timeout: 15 * 60_000 })
  console.log('Escolhidas:', await page.locator('.review-h').first().innerText())

  // Vídeo: a cena aparece e a duração sobe.
  await page.getByRole('tab', { name: 'Vídeo', exact: true }).click()
  await page.getByText('O nosso ano').first().waitFor({ timeout: 20000 })
  await page.waitForFunction(() => !/A preparar as fotos/.test(document.body.innerText), null, { timeout: 120000 })
  const scene = (await page.locator('.scene-list li', { hasText: 'O nosso ano' }).innerText()).replace(/\s+/g, ' ')
  const after = await page.locator('.duration').innerText()
  console.log(`Cena: ${scene}`)
  console.log(`Duração: ${before} sem fotos → ${after} com "O nosso ano"`)
  if (!/^[3-4]:\d\d$|^5:00$/.test(after)) fail('A duração com fotos devia ficar entre 3 e 5 minutos')

  // Ver a pré-visualização na cena das fotos (cerca de 30 s).
  await page.locator('.player-wrap').click()
  await page.keyboard.press('Space') // pausa
  await page.screenshot({ path: join(root, 'exports', 'test', 'ecra-com-fotos.png') })

  if (music) {
    await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, music)
    await page.getByText('Escolher música…').click()
    await page.locator('.beat').waitFor({ timeout: 30000 })
    console.log('Música:', (await page.locator('.beat').innerText()).replace(/\s+/g, ' '))
    console.log('Duração com a música:', await page.locator('.duration').innerText())
  }

  // Exportar.
  await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }) }, out)
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Exportar MP4' }).click()
  if (await page.getByRole('button', { name: 'Exportar mesmo assim' }).isVisible({ timeout: 2000 }).catch(() => false)) {
    await page.getByRole('button', { name: 'Exportar mesmo assim' }).click()
  }
  await page.getByText('A exportar o vídeo').waitFor({ timeout: 20000 })
  while (true) {
    if (await page.getByText('Vídeo guardado').isVisible().catch(() => false)) break
    if (await page.getByText('Não foi possível exportar').isVisible().catch(() => false)) fail('Erro: ' + await page.locator('.modal .alert.error').innerText())
    if (Date.now() - t0 > 40 * 60_000) fail('A exportação passou dos 40 minutos')
    await page.waitForTimeout(2000)
  }
  console.log(`Exportado em ${Math.round((Date.now() - t0) / 1000)} s`)
  if (!existsSync(out)) fail('O ficheiro não existe')
} finally {
  await app.close()
  rmSync(userData, { recursive: true, force: true })
}
const ffprobe = join(root, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffprobe.exe')
const probe = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,pix_fmt:format=duration,size', '-of', 'json', out]).toString())
for (const s of probe.streams) console.log('Faixa:', JSON.stringify(s))
console.log(`Ficheiro: ${Number(probe.format.duration).toFixed(1)} s · ${(Number(probe.format.size) / 1048576).toFixed(1)} MB`)
