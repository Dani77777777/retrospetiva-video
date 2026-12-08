// Testa a IA do processo principal (src/main/ai) contra o servidor FALSO (scripts/mock-ai.mjs):
// Ollama e os três serviços na nuvem, com respostas boas, JSON inválido, Ollama a desligar-se
// a meio, chave inválida, sem internet, 429, serviço sobrecarregado e cancelar.
// Não instala nada, não descarrega modelos e não usa chaves verdadeiras.
// Uso: node scripts/test-ai.mjs
import { build } from 'esbuild'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { startMock, VALID_KEY } from './mock-ai.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'exports', '.test-ai')
mkdirSync(outDir, { recursive: true })
const userDir = mkdtempSync(join(tmpdir(), 'retro-ai-'))
process.env.TEST_USER_DIR = userDir

// "electron" de mentira: só o que src/main/ai usa.
const stub = join(outDir, 'electron-stub.mjs')
writeFileSync(stub, `
export const ipcMain = { handlers: new Map(), handle(name, fn) { this.handlers.set(name, fn) } }
export const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from([...Buffer.from(s, 'utf8')].map((b) => b ^ 0x5a)),
  decryptString: (b) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString('utf8'),
}
export const app = { getPath: () => process.env.TEST_USER_DIR, isPackaged: false, getAppPath: () => process.cwd() }
`)
const lib = join(outDir, 'ai.mjs')
await build({
  entryPoints: [join(root, 'src', 'main', 'ai', 'index.ts')],
  bundle: true, format: 'esm', platform: 'node', outfile: lib, logLevel: 'error', packages: 'external',
  plugins: [{ name: 'electron-stub', setup(b) { b.onResolve({ filter: /^electron$/ }, () => ({ path: pathToFileURL(stub).href, external: true })) } }],
})
const { registerAiIpc } = await import(pathToFileURL(lib).href)
const { ipcMain } = await import(pathToFileURL(stub).href)
registerAiIpc()
const call = (name, ...args) => ipcMain.handlers.get(name)({}, ...args)

let failures = 0
const check = (cond, msg) => { console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`); if (!cond) failures++ }
const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200 + n, n % 251)])
const ev = { title: 'JA', date: '14 de novembro de 2026' }
let ms
const time = async (fn) => { const t = Date.now(); const r = await fn(); return [r, Date.now() - t] }

const mock = await startMock()
const setEnv = (url) => { for (const k of ['OLLAMA', 'ANTHROPIC', 'GEMINI', 'OPENAI']) process.env[`RETRO_${k}_URL`] = url }
setEnv(mock.url)

try {
  // ── Ollama ──
  console.log('Ollama (nível 2)')
  const st = await call('ai:ollama')
  check(st.running && st.models.join() === 'llava:7b' && st.others.join() === 'llama3.1:8b', `deteta o Ollama e só lista os modelos de visão (${st.models})`)
  let r = await call('ai:score', 'o1', 'ollama', 'llava:7b', jpeg(1), ev)
  check(r.ok && r.value.score >= 1 && r.value.score <= 10 && r.value.reason, `resposta boa → nota ${r.value?.score}: "${r.value?.reason}"`)
  r = await call('ai:score', 'o1', 'ollama', 'llama3.1:8b', jpeg(1), ev)
  check(!r.ok && r.kind === 'model' && r.fatal, `modelo que não existe → ${r.kind}: ${r.message}`)
  mock.setMode('badjson')
  r = await call('ai:score', 'o1', 'ollama', 'llava:7b', jpeg(2), ev)
  check(!r.ok && r.kind === 'invalid' && !r.fatal, `JSON inválido duas vezes → ignora a foto sem parar (${r.message})`)
  mock.setMode('badjson-once'); mock.reset()
  r = await call('ai:score', 'o1', 'ollama', 'llava:7b', jpeg(3), ev)
  check(r.ok && mock.state.log.filter((x) => x.path === '/api/chat').length === 2, 'JSON inválido uma vez → repete e aceita a segunda resposta')

  // Sem memória: respostas vazias até o modelo sair da memória.
  mock.setMode('oom-once')
  ;[r, ms] = await time(() => call('ai:score', 'o1', 'ollama', 'llava:7b', jpeg(4), ev))
  check(r.ok && mock.state.unloads === 1, `Ollama sem memória → tira o modelo da memória e repete (${(ms / 1000).toFixed(1)} s)`)
  mock.setMode('oom-always')
  r = await call('ai:score', 'o1', 'ollama', 'llava:7b', jpeg(5), ev)
  check(!r.ok && r.fatal && /memória/.test(r.message), `sempre sem memória → para e avisa: ${r.message}`)
  mock.setMode('good')

  // No fim da avaliação, o modelo sai da memória do Ollama (liberta vários GB).
  mock.setMode('good')
  await call('ai:score', 'fim', 'ollama', 'llava:7b', jpeg(6), ev)
  await call('ai:endRun', 'fim')
  await new Promise((r) => setTimeout(r, 300))
  check(mock.state.unloads === 1, 'no fim da avaliação tira o modelo da memória do Ollama')

  // Ollama desligado a meio: as 2 primeiras fotos passam, a 3.ª encontra o Ollama fechado.
  const mock2 = await startMock({ mode: 'down-after:2' })
  process.env.RETRO_OLLAMA_URL = mock2.url
  const res = []
  for (let i = 0; i < 4; i++) res.push(await call('ai:score', 'o2', 'ollama', 'llava:7b', jpeg(10 + i), ev))
  check(res[0].ok && res[1].ok && !res[2].ok && res[2].kind === 'offline' && res[2].fatal, `Ollama desligado a meio → 2 avaliadas e depois "${res[2].message}"`)
  const st2 = await call('ai:ollama')
  check(!st2.running, 'com o Ollama fechado, a app vê-o como não aberto (opção desativada)')
  process.env.RETRO_OLLAMA_URL = mock.url
  mock.setMode('good')

  // ── Nuvem ──
  for (const p of ['anthropic', 'gemini', 'openai']) {
    console.log(`Nuvem: ${p}`)
    let k = await call('ai:setKey', p, 'chave-errada-1234567890')
    let keys = await call('ai:keys')
    check(!k.ok && k.kind === 'auth' && !keys[p], `chave inválida → recusada e não guardada (${k.message})`)
    check(!k.message.includes('chave-errada-1234567890'), 'a mensagem de erro não mostra a chave')
    k = await call('ai:setKey', p, VALID_KEY)
    keys = await call('ai:keys')
    check(k.ok && keys[p], `chave válida → guardada · modelos ${k.models.join(', ')} · sugerido ${k.suggested}`)
    const file = readFileSync(join(userDir, 'chaves-ia', `${p}.dat`))
    check(!file.toString('utf8').includes(VALID_KEY), 'a chave fica cifrada no disco')
    const model = k.suggested
    mock.setMode('good'); mock.reset()
    r = await call('ai:score', 'c1', p, model, jpeg(20), ev)
    check(r.ok && r.value.score >= 1, `avaliação boa → nota ${r.value?.score}`)
    const sent = mock.state.log.find((x) => x.images)
    check(sent?.images?.[0]?.startsWith('/9j/'), 'a foto vai como JPEG em base64')
    if (p === 'anthropic') {
      const b = sent.body
      check(b.model === 'claude-opus-5-5' && b.output_config?.effort === 'low' && b.output_config?.format?.type === 'json_schema' && b.fallbacks === 'default' && /server-side-fallback/.test(b.beta ?? ''),
        `pedido ao Claude: ${b.model}, esforço ${b.output_config?.effort}, JSON estruturado, fallbacks ${b.fallbacks}`)
    }
    mock.setMode('badjson')
    r = await call('ai:score', 'c1', p, model, jpeg(21), ev)
    check(!r.ok && r.kind === 'invalid' && !r.fatal, 'JSON inválido duas vezes → ignora a foto sem parar')
    mock.setMode('429-once')

    ;[r, ms] = await time(() => call('ai:score', 'c1', p, model, jpeg(22), ev))
    check(r.ok && ms >= 900, `429 uma vez → espera (${(ms / 1000).toFixed(1)} s) e repete`)
    mock.setMode('429-always')
    ;[r, ms] = await time(() => call('ai:score', 'c1', p, model, jpeg(23), ev))
    check(!r.ok && r.kind === 'rate' && r.fatal, `429 sempre → desiste ao fim de ${(ms / 1000).toFixed(1)} s: ${r.message}`)
    mock.setMode('busy')
    ;[r, ms] = await time(() => call('ai:score', 'c1', p, model, jpeg(24), ev))
    check(!r.ok && r.kind === 'busy' && r.fatal, `serviço sobrecarregado → desiste ao fim de ${(ms / 1000).toFixed(1)} s: ${r.message}`)
    mock.setMode('good')
    const c = await call('ai:caption', 'c1', p, model, [jpeg(30), jpeg(31)], { ...ev, location: 'Igreja' })
    check(c.ok && c.value === 'Um dia cheio de alegria e amizade.', `frase do evento: "${c.value}"`)
  }

  // Sem internet: o endereço não existe / ninguém responde.
  console.log('Sem internet')
  process.env.RETRO_ANTHROPIC_URL = 'http://sem-internet.invalid'
  r = await call('ai:score', 'n1', 'anthropic', 'claude-opus-5-5', jpeg(40), ev)
  check(!r.ok && r.kind === 'network' && r.fatal, `endereço inexistente → ${r.kind}: ${r.message}`)
  process.env.RETRO_OPENAI_URL = 'http://127.0.0.1:9'
  r = await call('ai:score', 'n1', 'openai', 'gpt-6-mini', jpeg(41), ev)
  check(!r.ok && r.kind === 'network' && r.fatal, `ninguém responde → ${r.kind}: ${r.message}`)
  const m = await call('ai:models', 'openai')
  check(!m.ok && m.kind === 'network', 'a lista de modelos também avisa que não há ligação')
  setEnv(mock.url)

  // Cancelar a meio.
  console.log('Cancelar')
  mock.setMode('slow:4000')
  const pending = call('ai:score', 'x1', 'ollama', 'llava:7b', jpeg(50), ev)
  setTimeout(() => void call('ai:cancel', 'x1'), 300)
  ;[r, ms] = await time(() => pending)
  check(!r.ok && r.kind === 'cancelled' && ms < 1500, `cancelar → para logo (${ms} ms)`)
  mock.setMode('good')

  // Apagar a chave.
  await call('ai:removeKey', 'gemini')
  check(!(await call('ai:keys')).gemini && !readdirSync(join(userDir, 'chaves-ia')).includes('gemini.dat'), 'apagar a chave remove o ficheiro')
  r = await call('ai:score', 'z', 'gemini', 'gemini-3.8-flash', jpeg(60), ev)
  check(!r.ok && r.kind === 'auth', `sem chave → ${r.message}`)
  r = await call('ai:score', 'z', '../../etc', 'x', jpeg(60), ev)
  check(!r.ok && r.message === 'Serviço desconhecido.', 'serviço inválido → recusado')
  r = await call('ai:score', 'z', 'ollama', 'llava:7b', new Uint8Array([1, 2, 3]), ev)
  check(!r.ok && /inválida/.test(r.message), 'só aceita JPEG')
} finally {
  await mock.close()
  rmSync(userDir, { recursive: true, force: true })
  rmSync(outDir, { recursive: true, force: true })
}
console.log(failures ? `\n${failures} verificação(ões) falharam.` : '\nTudo certo.')
process.exit(failures ? 1 : 0)
