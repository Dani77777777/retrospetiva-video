// Teste de ponta a ponta da exportação: dados de exemplo → música → Exportar MP4 → ffprobe.
// Também testa o aviso de música curta e o Cancelar. As janelas de ficheiros são substituídas.
// Uso: node scripts/smoke-export.mjs [caminho-do-executável]   (precisa de exports/test/musica-*.m4a)
import { _electron as electron } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const testDir = join(root, 'exports', 'test')
// MUSIC=<ficheiro> usa uma música verdadeira na exportação completa (para testar a sincronização).
const longMusic = process.env.MUSIC || join(testDir, 'musica-longa.m4a')
const shortMusic = join(testDir, 'musica-curta.m4a')
const out = join(testDir, 'retrospetiva-teste.mp4')
const outCancel = join(testDir, 'retrospetiva-cancelada.mp4')
mkdirSync(testDir, { recursive: true })
rmSync(out, { force: true })
rmSync(outCancel, { force: true })

const ffprobe = process.platform === 'win32'
  ? join(root, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffprobe.exe')
  : join(root, 'node_modules', '@remotion', `compositor-darwin-${process.arch}`, 'ffprobe')

const userData = mkdtempSync(join(tmpdir(), 'retro-export-'))
const exe = process.argv[2]
const app = await electron.launch(exe
  ? { executablePath: exe, args: ['--demo'], env: { ...process.env, RETRO_USER_DATA: userData } }
  : { args: [root], env: { ...process.env, RETRO_USER_DATA: userData } })

/** Substitui as janelas "Abrir" e "Guardar como" do processo principal. */
async function stubDialogs({ open, save }) {
  await app.evaluate(({ dialog }, { open, save }) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [open] })
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: save })
  }, { open, save })
}

const fail = (m) => { throw new Error(m) }
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.log('ERRO NA PÁGINA:', e.message))
  await page.getByText('Escolhe o clube').waitFor({ timeout: 30000 })
  await page.locator('.club-main').first().click()
  await page.getByText('Usar dados de exemplo').click()
  await page.getByText('Pré-visualização').waitFor({ timeout: 30000 })
  const duration = await page.locator('.duration').innerText()
  console.log('Duração do vídeo:', duration)

  // 1. Música curta → aviso no painel e antes de exportar; "Voltar" não exporta.
  await stubDialogs({ open: shortMusic, save: outCancel })
  await page.getByText('Escolher música…').click()
  await page.locator('.music-name').waitFor({ timeout: 10000 })
  console.log('Aviso no painel:', await page.locator('.panel .alert.warn.small').innerText())
  await page.getByRole('button', { name: 'Exportar MP4' }).click()
  await page.getByText('A música não chega ao fim do vídeo').waitFor({ timeout: 5000 })
  console.log('Aviso antes de exportar:', (await page.locator('.modal p').first().innerText()).replace(/\s+/g, ' '))
  await page.getByRole('button', { name: 'Voltar' }).click()

  // 2. Cancelar a meio: não pode ficar ficheiro nenhum.
  await page.getByRole('button', { name: 'Exportar MP4' }).click()
  await page.getByRole('button', { name: 'Exportar mesmo assim' }).click()
  await page.getByText('A exportar o vídeo').waitFor({ timeout: 10000 })
  await page.waitForFunction(() => /fotogramas/.test(document.querySelector('.progress-block')?.textContent ?? '') || /Não foi possível exportar/.test(document.body.textContent ?? ''), null, { timeout: 120000 })
  if (await page.getByText('Não foi possível exportar').isVisible()) fail('Erro ao exportar: ' + await page.locator('.modal .alert.error').innerText())
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await page.getByText('A exportar o vídeo').waitFor({ state: 'detached', timeout: 60000 })
  const leftovers = readdirSync(testDir).filter((f) => f.startsWith('retrospetiva-cancelada'))
  console.log('Depois de cancelar, ficheiros:', leftovers.length ? leftovers.join(', ') : 'nenhum')
  if (leftovers.length) fail('Ficou um ficheiro depois de cancelar')

  // 3. Música comprida (fade out no fim) + volume 60% → exportação completa.
  await stubDialogs({ open: longMusic, save: out })
  await page.getByRole('button', { name: /^Tirar / }).click()
  await page.getByText('Escolher música…').click()
  await page.getByText(/o som baixa nos últimos/).waitFor({ timeout: 20000 })
  console.log('Ritmo:', (await page.locator('.beat').innerText()).replace(/\s+/g, ' '))
  console.log('Duração com a música:', await page.locator('.duration').innerText())
  await page.locator('.volume input').fill('60')
  // VERSION="Vertical curto" (ou "Vertical") exporta essa versão.
  if (process.env.VERSION) {
    await page.locator('.version', { hasText: process.env.VERSION }).first().click()
    await page.waitForTimeout(800)
    console.log(`Versão: ${process.env.VERSION} · ${await page.locator('.export-area .muted').innerText()}`)
  }
  await page.screenshot({ path: join(testDir, 'ecra-musica.png') })
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Exportar MP4' }).click()
  await page.getByText('A exportar o vídeo').waitFor({ timeout: 10000 })
  let lastLog = 0
  while (true) {
    if (await page.getByText('Vídeo guardado').isVisible().catch(() => false)) break
    if (await page.getByText('Não foi possível exportar').isVisible().catch(() => false)) fail('Erro: ' + await page.locator('.modal .alert.error').innerText())
    if (Date.now() - lastLog > 30000) {
      lastLog = Date.now()
      const txt = (await page.locator('.progress-block').innerText().catch(() => '')).replace(/\s+/g, ' ')
      console.log(`[${Math.round((Date.now() - t0) / 1000)} s] ${txt}`)
      if (lastLog === Date.now() && txt === '') await page.screenshot({ path: join(testDir, 'ecra-progresso.png') })
    }
    await page.waitForTimeout(1000)
  }
  console.log(`Exportado em ${Math.round((Date.now() - t0) / 1000)} s`)
  await page.screenshot({ path: join(testDir, 'ecra-guardado.png') })
  if (!existsSync(out)) fail('O ficheiro não existe')
} finally {
  await app.close()
  rmSync(userData, { recursive: true, force: true })
}

const probe = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,sample_rate,channels:format=duration,size', '-of', 'json', out]).toString())
for (const s of probe.streams) console.log('Faixa:', JSON.stringify(s))
console.log(`Duração do ficheiro: ${Number(probe.format.duration).toFixed(2)} s · ${(Number(probe.format.size) / 1048576).toFixed(1)} MB`)
