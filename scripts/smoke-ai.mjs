// Teste de ponta a ponta da IA na app (pela interface), com o servidor FALSO de IA
// (scripts/mock-ai.mjs): nada é instalado, nenhum modelo é descarregado, nenhuma chave é verdadeira.
//   1. importar umas fotos, confirmar, análise do nível 1
//   2. IA local (Ollama falso): avaliar; as razões aparecem; fotos a 1024 px e sem EXIF
//   3. IA na nuvem (Claude falso): chave errada → erro; chave certa → aviso antes de enviar;
//      "Não enviar" não envia nada; "Enviar e avaliar" avalia
//   4. frase do evento sugerida pela IA
//   5. serviço sobrecarregado a meio → a avaliação para e avisa
// Uso: node scripts/smoke-ai.mjs "<pasta com fotos>" [executável]   (sem executável: precisa de npm run build)
import { _electron as electron } from 'playwright-core'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startMock, VALID_KEY } from './mock-ai.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const [folder, exe] = process.argv.slice(2)
const N = 24
const photos = mkdtempSync(join(tmpdir(), 'retro-ai-fotos-'))
for (const f of readdirSync(folder).filter((f) => /^IMG-.*\.jpe?g$/i.test(f)).slice(0, N)) copyFileSync(join(folder, f), join(photos, f))
const userData = mkdtempSync(join(tmpdir(), 'retro-ai-'))
const mock = await startMock()
const env = {
  ...process.env, RETRO_USER_DATA: userData, RETRO_NO_UPDATES: '1',
  RETRO_OLLAMA_URL: mock.url, RETRO_ANTHROPIC_URL: mock.url, RETRO_GEMINI_URL: mock.url, RETRO_OPENAI_URL: mock.url,
}
const app = await electron.launch(exe ? { executablePath: exe, args: ['--demo'], env } : { args: [root], env })
let failures = 0
const check = (cond, msg) => { console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`); if (!cond) failures++ }
const shots = join(root, 'exports', 'test')
mkdirSync(shots, { recursive: true })
const requests = (path) => mock.state.log.filter((x) => x.path === path)

try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('ERRO NA PÁGINA:', e.message))
  await page.locator('.club-main').first().click()
  await page.getByText('Usar dados de exemplo').click()
  await page.getByText('Pré-visualização').waitFor({ timeout: 30000 })
  // Época 2026 (a das fotos).
  await page.locator('.chip', { hasText: '2026' }).first().click()
  await page.waitForFunction(() => /2026/.test(document.querySelector('.chips .chip.active')?.textContent ?? ''), null, { timeout: 10000 })

  console.log('1. Fotos e nível 1')
  await page.getByRole('tab', { name: 'Fotos dos eventos' }).click()
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, photos)
  await page.getByRole('button', { name: 'Importar pasta…' }).click()
  await page.locator('.photos-main .alert.warn', { hasText: 'fotos novas' }).waitFor({ timeout: 120000 })
  await page.getByRole('button', { name: /Confirmar as \d+ sugestões/ }).click()
  await page.getByRole('tab', { name: '2. Escolher para o vídeo' }).click()
  await page.getByText('Todas analisadas').waitFor({ timeout: 10 * 60_000 })
  check(true, 'nível 1 analisado')

  console.log('2. IA local (Ollama falso)')
  await page.getByText('IA local (Ollama)').click()
  await page.locator('.ai-box select').first().waitFor({ timeout: 10000 })
  check((await page.locator('.ai-box select option').allInnerTexts()).join() === 'llava:7b', 'só aparece o modelo de visão (llava:7b)')
  const btn = page.getByRole('button', { name: /Avaliar \d+ fotos? com IA/ })
  const label = await btn.innerText()
  await btn.click()
  check(!(await page.getByText('Enviar fotos para a nuvem?').isVisible().catch(() => false)), 'com o Ollama não há aviso (as fotos não saem do computador)')
  await page.getByText(/A IA avaliou \d+ fotos?/).waitFor({ timeout: 120000 })
  const n = Number(label.match(/\d+/)[0])
  check(requests('/api/chat').length === n, `${label} → ${requests('/api/chat').length} pedidos ao Ollama`)
  const info = requests('/api/chat').flatMap((x) => x.info ?? [])
  check(info.length === n && info.every((i) => i.jpeg && !i.exif && Math.max(i.w, i.h) <= 1024 && Math.max(i.w, i.h) >= 900),
    `fotos enviadas: JPEG sem EXIF, lado maior ${Math.min(...info.map((i) => Math.max(i.w, i.h)))}–${Math.max(...info.map((i) => Math.max(i.w, i.h)))} px, ${Math.round(info.reduce((a, i) => a + i.bytes, 0) / info.length / 1024)} KB em média`)
  const reasons = await page.locator('.ai-reason').count()
  check(reasons > 0 && /servidor falso/.test(await page.locator('.ai-reason').first().innerText()), `nota e razão da IA por baixo das fotos (${reasons})`)
  check(await page.locator('.score-badge.ai').count() > 0, 'as notas das fotos avaliadas juntam a da IA (✦)')
  await page.screenshot({ path: join(shots, 'ia-local.png') })

  console.log('3. IA na nuvem (Claude falso)')
  mock.reset()
  await page.getByText('IA na nuvem').click()
  await page.locator('.ai-box input[type=password]').fill('chave-errada-1234567890')
  await page.getByRole('button', { name: 'Guardar e testar' }).click()
  await page.locator('.ai-box .alert.error').waitFor({ timeout: 15000 })
  check(/recusou a chave/.test(await page.locator('.ai-box .alert.error').innerText()), `chave errada → "${await page.locator('.ai-box .alert.error').innerText()}"`)
  await page.locator('.ai-box input[type=password]').fill(VALID_KEY)
  await page.getByRole('button', { name: 'Guardar e testar' }).click()
  await page.getByText('Chave guardada ✓').waitFor({ timeout: 15000 })
  check(await page.locator('.ai-box select').nth(1).inputValue() === 'claude-opus-5-5', 'chave certa → guardada, modelo sugerido claude-opus-5-5')
  const btn2 = page.getByRole('button', { name: /Avaliar \d+ fotos? com IA/ })
  await btn2.waitFor({ timeout: 10000 })
  await btn2.click()
  await page.getByText('Enviar fotos para a nuvem?').waitFor({ timeout: 5000 })
  const modal = await page.locator('.modal').innerText()
  check(/a Anthropic \(Claude\)/.test(modal) && /\d+ fotos? para a IA/.test(modal) && /treinar/.test(modal), 'aviso: serviço, número de fotos e nota sobre o treino')
  await page.getByRole('button', { name: 'Não enviar' }).click()
  await page.waitForTimeout(1000)
  check(requests('/v1/messages').length === 0, '"Não enviar" → nenhuma foto enviada')
  await btn2.click()
  await page.getByRole('button', { name: 'Enviar e avaliar' }).click()
  await page.getByText(/A IA avaliou \d+ fotos?/).waitFor({ timeout: 120000 })
  check(requests('/v1/messages').length === n, `"Enviar e avaliar" → ${requests('/v1/messages').length} fotos avaliadas pelo Claude`)
  check(/claude-opus-5-5/.test(await page.locator('.ai-reason').first().getAttribute('title')), 'a razão mostra o modelo que avaliou')

  console.log('4. Frase do evento')
  await page.getByRole('button', { name: 'Sugerir com IA' }).click()
  await page.getByRole('button', { name: 'Enviar e avaliar' }).click()
  await page.waitForFunction(() => document.querySelector('.caption-row input')?.value.length > 0, null, { timeout: 30000 })
  check(await page.locator('.caption-row input').inputValue() === 'Um dia cheio de alegria e amizade.', `frase sugerida e editável: "${await page.locator('.caption-row input').inputValue()}"`)

  console.log('5. Falha a meio')
  await page.locator('.ai-box select').first().selectOption('gemini')
  await page.locator('.ai-box input[type=password]').fill(VALID_KEY)
  await page.getByRole('button', { name: 'Guardar e testar' }).click()
  await page.getByText('Chave guardada ✓').waitFor({ timeout: 15000 })
  mock.setMode('busy')
  await page.getByRole('button', { name: /Avaliar \d+ fotos? com IA/ }).click()
  await page.getByRole('button', { name: 'Enviar e avaliar' }).click()
  await page.getByText(/A IA parou/).waitFor({ timeout: 60000 })
  check(true, `aviso: "${(await page.locator('.photos-main .alert.warn').first().innerText()).slice(0, 160)}…"`)
  check(await page.locator('.ai-reason').count() > 0, 'as fotos continuam com as notas anteriores (nível 1 + a última IA)')
  await page.screenshot({ path: join(shots, 'ia-nuvem.png') })
} catch (e) {
  failures++
  console.log('ERRO:', String(e.message).slice(0, 300))
  await (await app.firstWindow()).screenshot({ path: join(shots, 'ia-erro.png') }).catch(() => {})
} finally {
  await app.close()
  await mock.close()
  rmSync(userData, { recursive: true, force: true })
  rmSync(photos, { recursive: true, force: true })
}
console.log(failures ? `\n${failures} verificação(ões) falharam.` : '\nTudo certo.')
process.exit(failures ? 1 : 0)
