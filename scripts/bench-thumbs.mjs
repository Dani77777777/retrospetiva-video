// Mede a importação e as miniaturas de uma pasta (ex.: fotos de 12 MP). Uso: node scripts/bench-thumbs.mjs "<pasta>"
import { _electron as electron } from 'playwright-core'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const userData = mkdtempSync(join(tmpdir(), 'retro-bench-'))
const app = await electron.launch({ args: [root], env: { ...process.env, RETRO_USER_DATA: userData, RETRO_NO_UPDATES: '1' } })
try {
  const page = await app.firstWindow()
  await page.locator('.club-main').first().click()
  await page.getByText('Usar dados de exemplo').click()
  await page.getByText('Pré-visualização').waitFor({ timeout: 30000 })
  await page.locator('.chip').first().click()
  await page.getByRole('tab', { name: 'Fotos dos eventos' }).click()
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, process.argv[2])
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Importar pasta…' }).click()
  await page.locator('.photos-main .alert.warn', { hasText: 'fotos novas' }).waitFor({ timeout: 120000 })
  console.log(`Importar (ler EXIF/datas): ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  const t1 = Date.now()
  // Deslizar até ao fim para pedir todas as miniaturas, e esperar que acabem.
  for (let i = 0; i < 40; i++) { await page.locator('.photo-grid').evaluate((g) => { g.scrollTop += 400 }); await page.waitForTimeout(100) }
  await page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll('.tile img')]
    return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0) && !/miniaturas/.test(document.querySelector('.photos-main .row.between .muted')?.textContent ?? '')
  }, null, { timeout: 300000 })
  const n = await page.locator('.tile img').count()
  console.log(`Miniaturas de ${n} fotos: ${((Date.now() - t1) / 1000).toFixed(1)} s (${((Date.now() - t1) / n).toFixed(0)} ms por foto)`)
} finally { await app.close(); rmSync(userData, { recursive: true, force: true }) }
