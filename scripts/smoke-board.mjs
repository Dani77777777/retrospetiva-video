// Teste de fumo da direção do clube (dados de exemplo): pessoas, foto de grupo, interruptores e
// a foto lembrada ao reabrir. Capturas em exports/smoke-direcao/.
// Uso: node scripts/smoke-board.mjs [foto]   (precisa de electron-vite build antes)
import { _electron as electron } from 'playwright-core'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const shots = join(root, 'exports', 'smoke-direcao')
mkdirSync(shots, { recursive: true })
const userData = mkdtempSync(join(tmpdir(), 'retro-direcao-'))
const photo = resolve(process.argv[2] ?? join(root, 'build', 'icon.png'))
const errors = []
const check = (ok, what) => { if (!ok) throw new Error(what); console.log('✓', what) }

async function open() {
  const app = await electron.launch({ args: [root], env: { ...process.env, RETRO_USER_DATA: userData } })
  const page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.setViewportSize({ width: 1280, height: 1000 }).catch(() => {})
  // No primeiro arranque escolhe-se o clube; depois a app abre logo no login do último.
  const demo = page.getByText('Usar dados de exemplo')
  await page.locator('.club-main').first().or(demo).first().waitFor({ timeout: 20000 })
  if (!(await demo.isVisible())) await page.locator('.club-main').first().click()
  await demo.click({ timeout: 20000 })
  await page.locator('.board-panel .btn').first().waitFor({ timeout: 20000 })
  return { app, page }
}

let app
try {
  let page
  ;({ app, page } = await open())
  const panel = page.locator('.board-panel')
  const scene = page.locator('.scene-list li', { hasText: 'Direção do clube' })
  const duration = () => page.locator('.duration').innerText()
  await panel.locator('.board-list li').first().waitFor()
  check((await panel.locator('.board-list li').count()) === 3, 'as 3 pessoas do site aparecem')
  check(await scene.locator('input').isChecked(), 'a cena fica ligada')

  await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }) }, photo)
  await panel.getByText('Escolher foto de grupo…').click()
  await panel.locator('.board-photo').waitFor({ timeout: 20000 })
  check(await panel.locator('.board-photo').evaluate((i) => i.decode().then(() => i.naturalWidth > 0)), 'a foto de grupo abre')

  await panel.getByText('Mostrar só a foto de grupo').click()
  check(await panel.locator('.board-only input').isChecked(), 'dá para mostrar só a foto de grupo')
  await panel.getByText('Mostrar só a foto de grupo').click()
  await panel.locator('.board-list input').nth(2).click()
  await panel.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(shots, '1-painel.png') })

  const on = await duration()
  await scene.locator('.switch').click()
  await page.waitForTimeout(300)
  console.log(`Duração: ${on} → sem a direção: ${await duration()}`)
  check(!(await scene.locator('input').isChecked()), 'a cena desliga-se')
  await scene.locator('.switch').click()
  await page.waitForTimeout(800) // a gravação é adiada meio segundo
  await app.close()

  ;({ app, page } = await open())
  await page.locator('.board-photo').waitFor({ timeout: 20000 })
  check(!(await page.locator('.board-list input').nth(2).isChecked()), 'ao reabrir, a foto e as escolhas continuam lá')
  await page.locator('.board-panel').getByText('Tirar', { exact: true }).click()
  await page.locator('.board-photo').waitFor({ state: 'detached' })
  check(true, 'a foto de grupo tira-se')
} finally {
  await app?.close().catch(() => {})
  rmSync(userData, { recursive: true, force: true })
  if (errors.length) { console.log('Erros na consola:\n' + errors.join('\n')); process.exitCode = 1 }
}
