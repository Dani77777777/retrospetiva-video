// Teste do nível 1 e da revisão com uma pasta verdadeira: importar, confirmar, analisar,
// e guardar as métricas em exports/smoke-fotos/metricas.json para afinar os limites.
// Uso: node scripts/smoke-review.mjs "<pasta>" [executável]
import { _electron as electron } from 'playwright-core'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const [folder, exe] = process.argv.slice(2)
const shots = join(root, 'exports', 'smoke-fotos')
mkdirSync(shots, { recursive: true })
const userData = mkdtempSync(join(tmpdir(), 'retro-review-'))
const env = { ...process.env, RETRO_USER_DATA: userData, RETRO_NO_UPDATES: '1' }
const app = await electron.launch(exe ? { executablePath: exe, args: ['--demo'], env } : { args: [root], env })
const logs = []
try {
  const page = await app.firstWindow()
  page.on('console', (m) => { if (/caras|mediapipe|wasm|error/i.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`) })
  page.on('pageerror', (e) => logs.push('ERRO: ' + e.message))
  await page.locator('.club-main').first().click()
  await page.getByText('Usar dados de exemplo').click()
  await page.getByText('Pré-visualização').waitFor({ timeout: 30000 })
  await page.locator('.chip').first().click()
  await page.getByRole('tab', { name: 'Fotos dos eventos' }).click()
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, folder)
  await page.getByRole('button', { name: 'Importar pasta…' }).click()
  await page.locator('.photos-main .alert.warn', { hasText: 'fotos novas' }).waitFor({ timeout: 120000 })
  await page.getByRole('button', { name: /Confirmar as \d+ sugestões/ }).click()
  await page.waitForTimeout(800)

  const t0 = Date.now()
  await page.getByRole('tab', { name: '2. Escolher para o vídeo' }).click()
  await page.getByText(/A analisar|Todas analisadas/).first().waitFor({ timeout: 30000 })
  let last = ''
  while (!(await page.getByText('Todas analisadas').isVisible().catch(() => false))) {
    const t = (await page.locator('.photos-main .row.between').first().innerText().catch(() => '')).replace(/\s+/g, ' ')
    if (t !== last && Date.now() - t0 > 0) { last = t }
    if (Date.now() - t0 > 15 * 60_000) throw new Error('A análise não acabou em 15 minutos')
    await page.waitForTimeout(1000)
  }
  const n = Number((await page.locator('.filter', { hasText: 'JA' }).first().locator('.filter-sub').innerText()).match(/(\d+) foto/)?.[1] ?? 0)
  console.log(`Análise de ${n} fotos: ${((Date.now() - t0) / 1000).toFixed(1)} s (${((Date.now() - t0) / Math.max(1, n)).toFixed(0)} ms por foto)`)
  await page.waitForTimeout(1500)
  console.log('No vídeo:', await page.locator('.review-h').first().innerText())
  console.log('Postas de parte:', await page.locator('button.review-h').innerText().catch(() => '(nenhuma)'))
  await page.screenshot({ path: join(shots, '5-revisao.png'), fullPage: true })
  await page.waitForTimeout(1500) // gravar
} finally {
  await app.close()
}
// Métricas guardadas pela app.
const dir = join(userData, 'fotos')
const club = readdirSync(dir)[0]
const lib = JSON.parse(readFileSync(join(dir, club, readdirSync(join(dir, club))[0]), 'utf8'))
const rows = lib.photos.filter((p) => p.analysis).map((p) => ({ name: p.name, ...p.analysis }))
writeFileSync(join(shots, 'metricas.json'), JSON.stringify({ selection: lib.selection, rows }, null, 1))
console.log(`Métricas de ${rows.length} fotos em exports/smoke-fotos/metricas.json · caras null: ${rows.filter((r) => r.faces === null).length}`)
if (logs.length) console.log('Consola:\n' + logs.slice(0, 10).join('\n'))
rmSync(userData, { recursive: true, force: true })
