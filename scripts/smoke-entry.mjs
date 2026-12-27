// Teste da entrada com a conta do site (retrospetiva-video://entrar?…), sem tocar em contas
// verdadeiras: o Supabase é simulado e o site também, a não ser que se indique um a correr.
// Uso: npm run build && node scripts/smoke-entry.mjs [caminho-do-executável]
//   SITE_URL + SITE_CODE: usar um site verdadeiro (ex.: http://localhost:3000) e um código feito por ele
//   para a conta { userId: 'u-ana', name: 'Ana Teste', email: 'ana@example.invalid', tokenHash: 'hash-ana' }.
//   Só corre a primeira entrada (os outros casos usam códigos inventados).
import { _electron as electron } from 'playwright-core'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const shots = join(root, 'exports', 'smoke-entrada')
mkdirSync(shots, { recursive: true })
const exe = process.argv[2]
const ref = new URL(JSON.parse(readFileSync(join(root, 'clubs', 'clubs.json'), 'utf8'))[0].supabaseUrl).host.split('.')[0]

const people = { ana: { id: 'u-ana', email: 'ana@example.invalid', name: 'Ana Teste' }, rui: { id: 'u-rui', email: 'rui@example.invalid', name: 'Rui Teste' } }
const codeFor = (who) => `codigo-de-teste-${who}-`.padEnd(60, 'x')
const site = createServer((req, res) => {
  let body = ''
  req.on('data', (d) => { body += d })
  req.on('end', () => {
    const who = Object.keys(people).find((k) => codeFor(k) === JSON.parse(body).codigo)
    res.writeHead(who ? 200 : 410, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(who ? { userId: people[who].id, name: people[who].name, email: people[who].email, tokenHash: `hash-${who}` } : { error: 'x' }))
  })
})
await new Promise((r) => site.listen(0, '127.0.0.1', r))
const fakeSite = `http://127.0.0.1:${site.address().port}`
const link = (code) => `retrospetiva-video://entrar?projeto=${ref}&codigo=${code}`

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const session = (p) => {
  const exp = Math.floor(Date.now() / 1000) + 3600
  return {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: p.id, email: p.email, exp })}.${b64('x')}`,
    token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user: { id: p.id, email: p.email, aud: 'authenticated', app_metadata: {}, user_metadata: {} },
  }
}
const used = new Set()
async function fakeSupabase(route) {
  const url = route.request().url()
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  const json = (status, data) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(data) })
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers })
  if (url.includes('/auth/v1/verify')) {
    const { token_hash: hash } = route.request().postDataJSON()
    const who = hash === 'hash-rui' ? 'rui' : 'ana'
    if (used.has(hash)) return json(403, { code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' })
    used.add(hash)
    return json(200, session(people[who]))
  }
  if (url.includes('/rpc/get_my_real_role')) return json(200, 'coordenador')
  return json(200, [])
}

const dirs = []
const apps = []
const newDir = () => { const d = mkdtempSync(join(tmpdir(), 'retro-entrada-')); dirs.push(d); return d }
const envFor = (dir, siteUrl) => ({ ...process.env, RETRO_USER_DATA: dir, RETRO_SITE_URL: siteUrl, RETRO_NO_UPDATES: '1' })
const argsFor = (l) => [...(exe ? [] : [root]), '--', ...(l ? [l] : [])]
async function open(dir, l, siteUrl = fakeSite) {
  const app = await electron.launch({ ...(exe ? { executablePath: exe } : {}), args: argsFor(l), env: envFor(dir, siteUrl) })
  apps.push(app)
  await app.context().route(`https://${ref}.supabase.co/**`, fakeSupabase)
  const page = await app.firstWindow()
  return { app, page }
}
/** O que o Windows faz quando se carrega no link com a app já aberta. */
const clickLink = (dir, l) => new Promise((r) => {
  spawn(exe ?? createRequire(import.meta.url)('electron'), argsFor(l), { env: envFor(dir, fakeSite), stdio: 'ignore' }).on('exit', r)
})
const dialog = (page, name) => page.getByRole('dialog').getByText(`Entrar como ${name}?`)
const signedIn = (page) => page.getByRole('button', { name: 'Sair' })
const ok = (m) => console.log('✓', m)
const wait = { timeout: 15000 }

try {
  await Promise.all([
    (async () => {
      const dir = newDir()
      const { app, page } = await open(dir, link(process.env.SITE_CODE ?? codeFor('ana')), process.env.SITE_URL ?? fakeSite)
      await dialog(page, 'Ana Teste').waitFor(wait)
      await page.screenshot({ path: join(shots, '1-confirmar.png') })
      if (used.has('hash-ana')) throw new Error('Entrou antes de confirmar')
      await page.getByRole('button', { name: 'Entrar', exact: true }).last().click()
      await signedIn(page).waitFor(wait)
      ok(`primeira vez: mostra a conta e entra sem palavra-passe${process.env.SITE_URL ? ` (site: ${process.env.SITE_URL})` : ''}`)

      if (process.env.SITE_URL) return app.close()

      await clickLink(dir, link(codeFor('ana')))
      await page.waitForTimeout(1500)
      if (await page.getByRole('dialog').count()) throw new Error('Perguntou com a mesma conta aberta')
      ok('mesma conta já aberta: não pergunta nada')

      await clickLink(dir, link(codeFor('rui')))
      await dialog(page, 'Rui Teste').waitFor(wait)
      await page.getByText('Vais sair da conta ana@example.invalid').waitFor(wait)
      await page.screenshot({ path: join(shots, '2-outra-conta.png') })
      await page.getByRole('button', { name: 'Não sou eu' }).click()
      await signedIn(page).waitFor(wait)
      if (used.has('hash-rui')) throw new Error('Usou o código apesar de recusado')
      ok('outra conta: avisa, e "Não sou eu" deixa tudo como estava')

      await clickLink(dir, link(codeFor('rui')))
      await page.getByRole('dialog').getByRole('button', { name: 'Entrar' }).click()
      await page.getByRole('dialog').waitFor({ state: 'detached', ...wait })
      await page.getByText('rui@example.invalid').waitFor(wait)
      ok('outra conta: confirmada, troca')
      await app.close()

      const again = await open(dir, null)
      await signedIn(again.page).waitFor(wait)
      ok('sem link: continua com a sessão guardada')
      await again.app.close()
    })(),
    ...(process.env.SITE_URL ? [] : [(async () => {
      const { app, page } = await open(newDir(), link(codeFor('expirado')))
      await page.getByText('Não consegui entrar com a conta do site').waitFor(wait)
      await page.getByText('Palavra-passe').waitFor(wait)
      ok('código inválido ou expirado: login normal, com a razão')
      await app.close()
    })(),
    (async () => {
      const { app, page } = await open(newDir(), link(codeFor('ana')).replace(ref, 'outroclube'))
      await page.getByText('O clube desse site ainda não está nesta app').waitFor(wait)
      ok('clube desconhecido: lista dos clubes, com aviso')
      await app.close()
    })(),
    (async () => {
      const { app, page } = await open(newDir(), 'retrospetiva-video://abrir')
      await page.getByText('Escolhe o clube').waitFor(wait)
      ok('link simples: só abre')
      await app.close()
    })()]),
  ])
  console.log('OK. Capturas em', shots)
} catch (e) {
  console.error('✗', e)
  process.exitCode = 1
} finally {
  await Promise.all(apps.map((a) => a.close().catch(() => undefined)))
  site.close()
  for (const d of dirs) {
    try { rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch { /* fica na pasta temporária */ }
  }
}
process.exit()
