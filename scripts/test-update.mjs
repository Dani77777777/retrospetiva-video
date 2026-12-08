// Teste da atualização automática no Windows, com a app INSTALADA:
// abre a app, espera pelo aviso "Reiniciar e atualizar", carrega no botão e confirma
// que a versão instalada mudou. Uso: node scripts/test-update.mjs <versão-esperada>
import { _electron as electron } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const expected = process.argv[2]
const exe = join(process.env.LOCALAPPDATA, 'Programs', 'RetrospetivaVideo', 'RetrospetivaVideo.exe')
const installedVersion = () => execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Item '${exe}').VersionInfo.ProductVersion`]).toString().trim()

console.log('Versão instalada antes:', installedVersion())
const userData = mkdtempSync(join(tmpdir(), 'retro-update-'))
const env = { ...process.env, RETRO_USER_DATA: userData }
delete env.RETRO_NO_UPDATES
const app = await electron.launch({ executablePath: exe, env })
const page = await app.firstWindow()

const t0 = Date.now()
let last = ''
while (Date.now() - t0 < 10 * 60_000) {
  const txt = ((await page.locator('.update-banner').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ')
  if (txt && txt !== last && !/A descarregar/.test(txt.slice(0, 15) + last.slice(0, 15))) console.log(`[${Math.round((Date.now() - t0) / 1000)} s] ${txt}`)
  if (/A descarregar/.test(txt) && !/A descarregar/.test(last)) console.log(`[${Math.round((Date.now() - t0) / 1000)} s] ${txt}`)
  last = txt
  if (/Reiniciar e atualizar/.test(txt)) break
  await page.waitForTimeout(2000)
}
if (!/Reiniciar e atualizar/.test(last)) { console.log('A atualização não ficou pronta em 10 minutos.'); await app.close(); process.exit(1) }
await page.screenshot({ path: join('exports', 'test', 'atualizacao-pronta.png') })
console.log('A carregar em "Reiniciar e atualizar"…')
await page.getByRole('button', { name: 'Reiniciar e atualizar' }).click()
await new Promise((r) => app.process().once('exit', r))

// O instalador corre e volta a abrir a app; espera-se que a versão do .exe mude.
const t1 = Date.now()
let v = ''
while (Date.now() - t1 < 4 * 60_000) {
  await new Promise((r) => setTimeout(r, 5000))
  try { v = installedVersion() } catch { continue }
  if (v === expected) break
}
console.log(`Versão instalada depois: ${v} (${Math.round((Date.now() - t1) / 1000)} s)`)
process.exit(v === expected ? 0 : 1)
