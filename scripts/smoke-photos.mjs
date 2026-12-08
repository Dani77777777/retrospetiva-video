// Teste do ecrã "Fotos dos eventos" com uma pasta verdadeira (dados de exemplo da época).
// Uso: node scripts/smoke-photos.mjs "<pasta com fotos>" [executável]
import { _electron as electron } from 'playwright-core'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const folder = process.argv[2]
const exe = process.argv[3]
const shots = join(root, 'exports', 'smoke-fotos')
mkdirSync(shots, { recursive: true })
const userData = mkdtempSync(join(tmpdir(), 'retro-fotos-'))
const work = mkdtempSync(join(tmpdir(), 'retro-mover-'))
const fail = (m) => { throw new Error(m) }

async function open() {
  const app = await electron.launch(exe
    ? { executablePath: exe, args: ['--demo'], env: { ...process.env, RETRO_USER_DATA: userData, RETRO_NO_UPDATES: '1' } }
    : { args: [root], env: { ...process.env, RETRO_USER_DATA: userData, RETRO_NO_UPDATES: '1' } })
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('ERRO NA PÁGINA:', e.message))
  // Primeira vez: escolher o clube. Depois a app lembra-se e vai direta ao login.
  await page.getByText('Escolhe o clube').or(page.getByText('Usar dados de exemplo')).first().waitFor({ timeout: 30000 })
  if (await page.getByText('Escolhe o clube').isVisible()) await page.locator('.club-main').first().click()
  await page.getByText('Usar dados de exemplo').click({ timeout: 20000 })
  await page.getByText('Pré-visualização').waitFor({ timeout: 30000 })
  // Época aberta (o ano atual), onde estão os eventos de exemplo.
  await page.locator('.chip').first().click()
  await page.getByRole('tab', { name: 'Fotos dos eventos' }).click()
  await page.getByText('Eventos da época').waitFor({ timeout: 20000 })
  return { app, page }
}

const stubFolders = (app, paths) => app.evaluate(({ dialog }, paths) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths })
}, paths)

const count = async (page, label) => {
  const item = page.locator('.filter', { has: page.locator('.filter-label', { hasText: new RegExp(`^${label}`) }) }).first()
  return Number(await item.locator('.filter-n').innerText())
}

let { app, page } = await open()
try {
  // 1. Importar a pasta real.
  await stubFolders(app, [folder])
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Importar pasta…' }).click()
  await page.locator('.photos-main .alert.warn', { hasText: 'fotos novas' }).waitFor({ timeout: 120000 })
  console.log(`Importação: ${await page.locator('.photos-main .alert.warn').innerText()} (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
  const tot = await count(page, 'Todas'), pend = await count(page, 'Por confirmar'), none = await count(page, 'Sem evento')
  console.log(`Todas ${tot} · Por confirmar ${pend} · Sem evento ${none}`)
  // Miniaturas: esperar que as visíveis apareçam.
  const t1 = Date.now()
  await page.waitForFunction(() => document.querySelectorAll('.tile img').length >= 12 && [...document.querySelectorAll('.tile img')].slice(0, 12).every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 60000 })
  console.log(`Primeiras miniaturas em ${((Date.now() - t1) / 1000).toFixed(1)} s`)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: join(shots, '1-importadas.png') })

  // 2. Confirmar todas as sugestões.
  await page.getByRole('button', { name: /Confirmar as \d+ sugestões/ }).click()
  await page.waitForTimeout(400)
  console.log(`Depois de confirmar: JA ${await count(page, 'JA')} · Por confirmar ${await count(page, 'Por confirmar')}`)

  // 3. As sem data: Ctrl+A no filtro "Sem evento" e "Marcar como" Investidura.
  await page.locator('.filter', { hasText: 'Sem evento' }).click()
  await page.locator('.photo-grid').click({ position: { x: 5, y: 5 } }).catch(() => {})
  await page.keyboard.press('Control+A')
  console.log('Escolhidas com Ctrl+A:', await page.locator('.photo-actions strong').innerText())
  await page.locator('.photo-actions select').selectOption({ label: /Investidura/ }).catch(async () => {
    const opts = await page.locator('.photo-actions select option').allInnerTexts()
    await page.locator('.photo-actions select').selectOption({ index: opts.findIndex((o) => o.startsWith('Investidura')) })
  })
  await page.waitForTimeout(300)
  console.log(`Investidura ${await count(page, 'Investidura')} · Sem evento ${await count(page, 'Sem evento')}`)

  // 4. Arrastar para escolher (no evento JA).
  await page.locator('.filter', { hasText: /^JA/ }).click()
  await page.waitForTimeout(500)
  const g = await page.locator('.photo-grid').boundingBox()
  await page.mouse.move(g.x + 8, g.y + 8)
  await page.mouse.down()
  await page.mouse.move(g.x + 330, g.y + 330, { steps: 8 })
  await page.mouse.up()
  console.log('Escolhidas a arrastar:', await page.locator('.photo-actions strong').innerText())
  await page.screenshot({ path: join(shots, '2-arrastar.png') })
  await page.keyboard.press('Escape')

  // 5. Fotos que mudam de sítio: 3 cópias numa pasta, importar, mudar o nome da pasta.
  const a = join(work, 'pasta-a'), b = join(work, 'pasta-b')
  mkdirSync(a)
  const sample = readdirSync(folder).filter((f) => /^vitoria|^foto\d/i.test(f)).slice(0, 3)
  for (const f of sample) copyFileSync(join(folder, f), join(a, 'copia-' + f))
  await stubFolders(app, [a])
  await page.getByRole('button', { name: 'Importar pasta…' }).click()
  await page.locator('.photos-main .alert.warn', { hasText: 'fotos novas' }).waitFor({ timeout: 30000 })
  console.log('Cópias importadas:', await page.locator('.photos-main .alert.warn').innerText())
  await page.waitForTimeout(1200) // gravar
} finally {
  await app.close()
}

// Mudar de sítio e reabrir.
const a = join(work, 'pasta-a'), b = join(work, 'pasta-b')
renameSync(a, b)
// Esperar que a primeira cópia da app saia de vez (só pode haver uma aberta).
await new Promise((r) => setTimeout(r, 3000))
;({ app, page } = await open())
try {
  const total = await count(page, 'Todas')
  const gone = await page.locator('.filter', { hasText: 'Em falta' }).count() ? await count(page, 'Em falta') : 0
  console.log(`Depois de reabrir: Todas ${total} · Em falta ${gone} · JA ${await count(page, 'JA')} · Investidura ${await count(page, 'Investidura')}`)
  if (gone !== 3) fail('Esperava 3 fotos em falta')
  await page.locator('.filter', { hasText: 'Em falta' }).click()
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(shots, '3-em-falta.png') })
  await stubFolders(app, [b])
  await page.getByRole('button', { name: 'Importar pasta…' }).click()
  await page.locator('.photos-main .alert.warn', { hasText: 'reencontrad' }).waitFor({ timeout: 30000 })
  console.log('Importar o novo sítio:', await page.locator('.photos-main .alert.warn').innerText())
  const gone2 = await page.locator('.filter', { hasText: 'Em falta' }).count()
  console.log(`Em falta depois: ${gone2 ? await count(page, 'Em falta') : 0} · Todas ${await count(page, 'Todas')}`)
  await page.screenshot({ path: join(shots, '4-reencontradas.png') })
  console.log('OK')
} finally {
  await app.close()
  rmSync(userData, { recursive: true, force: true })
  rmSync(work, { recursive: true, force: true })
}
