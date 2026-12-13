// Teste de ponta a ponta dos vídeos dos eventos: importar fotos e vídeos, marcá-los todos num
// evento, analisar (fotos e vídeos), abrir o editor do trecho e ligar o som de um vídeo, voltar
// ao vídeo, esperar pelos trechos e exportar o MP4 só com a abertura e "O nosso ano".
// Uso: node scripts/smoke-videos.mjs "<pasta>" [executável] [música]
// (importa só os ficheiros da pasta, sem subpastas)
import { _electron as electron } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const [folder, exe, music] = process.argv.slice(2).map((a) => (a === '-' ? undefined : a))
const files = readdirSync(folder).map((f) => join(folder, f)).filter((f) => statSync(f).isFile())
const testDir = join(root, 'exports', 'test')
const out = join(testDir, 'retrospetiva-com-videos.mp4')
mkdirSync(testDir, { recursive: true })
rmSync(out, { force: true })
const userData = mkdtempSync(join(tmpdir(), 'retro-videos-'))
const env = { ...process.env, RETRO_USER_DATA: userData, RETRO_NO_UPDATES: '1' }
const app = await electron.launch(exe ? { executablePath: exe, args: ['--demo'], env } : { args: [root], env })
const fail = (m) => { throw new Error(m) }
const t = () => `${Math.round((Date.now() - T0) / 1000)} s`
const T0 = Date.now()
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('ERRO NA PÁGINA:', e.message))
  page.on('console', (m) => { if (m.type() === 'error') console.log('consola:', m.text()) })
  await page.locator('.club-main').first().click()
  await page.getByText('Usar dados de exemplo').click()
  await page.getByText('Pré-visualização').waitFor({ timeout: 30000 })
  await page.locator('.chip').first().click()
  await page.waitForTimeout(800)

  // Importar e marcar tudo no acampamento.
  await page.getByRole('tab', { name: 'Fotos dos eventos' }).click()
  await app.evaluate(({ dialog }, list) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: list }) }, files)
  await page.getByRole('button', { name: 'Importar ficheiros…' }).click()
  await page.locator('.photos-main .alert.warn', { hasText: 'ficheiros novos' }).waitFor({ timeout: 300000 })
  console.log(`[${t()}] Importação:`, await page.locator('.photos-main .alert.warn').innerText(), '·', await page.locator('.photos-main .row.between .muted.small').first().innerText())
  await page.locator('.photo-grid').click({ position: { x: 2, y: 2 } })
  await page.keyboard.press('Control+A')
  await page.locator('.photo-actions select').selectOption('demo-ev-acampamento')
  await page.getByRole('tab', { name: '2. Escolher para o vídeo' }).click()
  await page.getByText(/Todas analisadas/).waitFor({ timeout: 20 * 60_000 })
  console.log(`[${t()}] Análise feita.`, (await page.locator('.review-h').first().innerText()).replace(/\s+/g, ' '))
  const msg = await page.locator('.photos-main .alert.warn').first().innerText().catch(() => '')
  if (msg) console.log('Aviso:', msg)
  console.log('Vídeos por escolher:', await page.locator('.pick-grid .tile-video').count(), '· notas:', (await page.locator('.pick-grid .tile:has(.tile-video) .score-badge').allInnerTexts()).join(', '))

  // Três vídeos por evento (para testar também os 4K HEVC) e refazer a pré-seleção.
  await page.getByLabel('Vídeos por evento no vídeo').fill('3')
  await page.getByRole('button', { name: 'Refazer a pré-seleção' }).click()
  await page.waitForTimeout(500)
  console.log('Escolhidos:', (await page.locator('.review-row .tile-card').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')).join(' | '))
  console.log('Trechos:', (await page.locator('.review-row .clip-info').allInnerTexts()).join(' | '))
  console.log('Nomes:', (await page.locator('.review-row .tile').evaluateAll((els) => els.map((e) => e.getAttribute('title')))).join(' | '))

  // Garantir um vídeo escolhido e abrir o editor do trecho.
  if (!(await page.locator('.review-row .tile-video').count())) await page.locator('.pick-grid .tile:has(.tile-video)').first().click()
  const vtile = page.locator('.review-row .tile:has(.tile-video)').first()
  await vtile.hover()
  await vtile.getByTitle('Escolher o trecho').click()
  await page.locator('.trim-frames img').first().waitFor({ timeout: 120000 })
  await page.waitForTimeout(1500)
  const playable = await page.locator('.trim-player video').evaluate((v) => v.readyState >= 1).catch(() => false)
  console.log(`[${t()}] Editor do trecho aberto · o vídeo original ${playable ? 'toca' : 'NÃO toca'} aqui ·`, (await page.locator('.trim-controls').innerText()).replace(/\s+/g, ' '))
  await page.screenshot({ path: join(testDir, 'ecra-trecho.png') })
  const sound = page.getByLabel(/Com o som do vídeo/)
  if (await sound.isEnabled()) await sound.check()
  await page.getByRole('button', { name: 'Usar este trecho' }).click()
  console.log('Trecho:', await page.locator('.review-row .clip-info').first().innerText())
  await page.screenshot({ path: join(testDir, 'ecra-escolher-videos.png') })

  // Vídeo: esperar pelas fotos e pelos trechos.
  await page.getByRole('tab', { name: 'Vídeo', exact: true }).click()
  await page.getByText('O nosso ano').first().waitFor({ timeout: 20000 })
  const t1 = Date.now()
  // Os trechos começam a ser preparados meio segundo depois (espera que o admin pare de mexer).
  await page.getByText('A preparar os vídeos').waitFor({ timeout: 8000 }).catch(() => {})
  await page.waitForFunction(() => !/A preparar as fotos|A preparar os vídeos/.test(document.body.innerText), null, { timeout: 20 * 60_000 })
  console.log(`[${t()}] Trechos preparados em ${Math.round((Date.now() - t1) / 1000)} s`)
  const err = await page.locator('.alert.warn', { hasText: 'não abri' }).allInnerTexts()
  if (err.length) console.log('Avisos:', err.join(' | '))
  console.log('Cena:', (await page.locator('.scene-list li', { hasText: 'O nosso ano' }).innerText()).replace(/\s+/g, ' '))

  // Só a abertura e "O nosso ano" (exportação mais curta).
  for (const li of await page.locator('.scene-list li').all()) {
    const text = await li.innerText()
    const box = li.locator('input[type=checkbox]')
    if (!/O nosso ano/.test(text) && (await box.isEnabled()) && (await box.isChecked())) await box.evaluate((el) => el.click())
  }
  console.log('Duração:', await page.locator('.duration').innerText())
  if (music) {
    await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, music)
    await page.getByText('Escolher música…').click()
    await page.locator('.beat').waitFor({ timeout: 30000 })
    console.log('Música:', (await page.locator('.beat').innerText()).replace(/\s+/g, ' '))
  }
  await page.screenshot({ path: join(testDir, 'ecra-com-videos.png') })

  await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }) }, out)
  const t2 = Date.now()
  await page.getByRole('button', { name: 'Exportar MP4' }).click()
  if (await page.getByRole('button', { name: 'Exportar mesmo assim' }).isVisible({ timeout: 2000 }).catch(() => false)) {
    await page.getByRole('button', { name: 'Exportar mesmo assim' }).click()
  }
  await page.getByText('A exportar o vídeo').waitFor({ timeout: 20000 })
  while (true) {
    if (await page.getByText('Vídeo guardado').isVisible().catch(() => false)) break
    if (await page.getByText('Não foi possível exportar').isVisible().catch(() => false)) fail('Erro: ' + await page.locator('.modal .alert.error').innerText())
    if (Date.now() - t2 > 40 * 60_000) fail('A exportação passou dos 40 minutos')
    await page.waitForTimeout(2000)
  }
  console.log(`[${t()}] Exportado em ${Math.round((Date.now() - t2) / 1000)} s`)
  if (!existsSync(out)) fail('O ficheiro não existe')
} finally {
  await app.close()
  rmSync(userData, { recursive: true, force: true })
}
const ffprobe = join(root, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffprobe.exe')
const probe = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,pix_fmt:format=duration,size', '-of', 'json', out]).toString())
for (const s of probe.streams) console.log('Faixa:', JSON.stringify(s))
console.log(`Ficheiro: ${Number(probe.format.duration).toFixed(1)} s · ${(Number(probe.format.size) / 1048576).toFixed(1)} MB`)
