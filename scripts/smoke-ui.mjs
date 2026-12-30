// Teste de fumo da interface: abre a app (out/ compilado ou o executável instalado),
// percorre clube → login → dados de exemplo e guarda capturas em exports/smoke/.
// Uso: node scripts/smoke-ui.mjs [caminho-do-executável]
import { _electron as electron } from 'playwright-core'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const shots = join(root, 'exports', 'smoke')
mkdirSync(shots, { recursive: true })
const userData = mkdtempSync(join(tmpdir(), 'retro-smoke-'))
const exe = process.argv[2]

const app = await electron.launch(
  exe
    ? { executablePath: exe, args: ['--demo'], env: { ...process.env, RETRO_USER_DATA: userData } }
    : { args: [root], env: { ...process.env, RETRO_USER_DATA: userData } },
)
const errors = []
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.setViewportSize({ width: 1280, height: 860 }).catch(() => {})

  await page.getByText('Escolhe o clube').waitFor({ timeout: 20000 })
  await page.screenshot({ path: join(shots, '1-clubes.png') })

  // O User-Agent vai para auth.sessions no Supabase: tem de ser só ASCII (ver src/main/index.ts).
  const ua = await page.evaluate(() => navigator.userAgent)
  const mainUa = await app.evaluate(({ app: a }) => a.userAgentFallback)
  console.log('User-Agent:', ua)
  if (/[^\x20-\x7e]/.test(ua) || /[^\x20-\x7e]/.test(mainUa)) throw new Error('User-Agent com caracteres não ASCII')

  // "Outro clube…": a chave service_role tem de ser recusada.
  await page.getByText('Outro clube…').click()
  await page.getByPlaceholder('Desbravadores de …').fill('Clube Teste')
  await page.getByPlaceholder('https://abcdefgh.supabase.co').fill('https://abcdefgh.supabase.co')
  const fake = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.x`
  await page.getByPlaceholder('eyJhbGciOi…').fill(fake)
  await page.getByText('Guardar e continuar').click()
  await page.locator('.alert.error', { hasText: 'service_role' }).waitFor({ timeout: 5000 })
  await page.screenshot({ path: join(shots, '2-outro-clube.png') })
  await page.getByText('Cancelar').click()

  // Abrantes → login. Palavra-passe errada → mensagem em português.
  await page.locator('.club-main').first().click()
  await page.getByText('Palavra-passe').waitFor({ timeout: 20000 })
  await page.locator('input[type=email]').fill('teste-automatico@example.invalid')
  await page.locator('input[type=password]').fill('palavra-passe-errada')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.locator('.alert.error').waitFor({ timeout: 20000 })
  console.log('Mensagem do login:', await page.locator('.alert.error').innerText())
  await page.screenshot({ path: join(shots, '3-login.png') })

  // Dados de exemplo.
  await page.getByText('Usar dados de exemplo').click()
  await page.getByText('Pré-visualização').waitFor({ timeout: 20000 })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: join(shots, '4-principal.png') })

  // Época fechada (sem marca PROVISÓRIA no aviso).
  await page.locator('.chip').nth(1).click()
  await page.waitForTimeout(800)
  await page.screenshot({ path: join(shots, '5-epoca-fechada.png') })

  // Desligar a cena "Recordes" tem de mudar a duração (e voltar a ligá-la repõe-na).
  const before = await page.locator('.duration').innerText()
  const recordes = page.locator('.scene-list li', { hasText: 'Recordes' }).locator('.switch')
  await recordes.click()
  await page.waitForTimeout(300)
  const after = await page.locator('.duration').innerText()
  console.log(`Duração: ${before} → sem Recordes: ${after}`)
  if (before === after) throw new Error('A duração não mudou ao desligar uma cena')
  await page.locator('.check', { hasText: 'Esconder fotos' }).click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(shots, '6-cenas.png') })
  await recordes.click()
  await page.locator('.check', { hasText: 'Esconder fotos' }).click()

  // Versões: vertical (mesma duração) e vertical curto (até 60 s).
  await page.locator('.version', { hasText: 'Vertical curto' }).click()
  await page.waitForTimeout(800)
  const short = await page.locator('.duration').innerText()
  await page.screenshot({ path: join(shots, '7-vertical-curto.png') })
  const [m, sec] = short.split(':').map(Number)
  console.log(`Vertical curto: ${short}`)
  if (m * 60 + sec > 59) throw new Error('A versão curta passa dos 60 s')
  await page.locator('.version', { hasText: /^Verticals*Reels/ }).click()
  await page.waitForTimeout(500)
  console.log(`Vertical: ${await page.locator('.duration').innerText()} · ${await page.locator('.export-area .muted').innerText()}`)
  await page.locator('.version', { hasText: 'Horizontal' }).click()
  console.log('OK. Capturas em', shots)
} finally {
  await app.close()
  rmSync(userData, { recursive: true, force: true })
  if (errors.length) console.log('Erros na consola:\n' + errors.join('\n'))
}
