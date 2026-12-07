// Prepara os binários de exportação que vão DENTRO do instalador, em
// resources/binaries/<plataforma>-<arq>/:
//   compositor/              ffmpeg, ffprobe e o compositor do Remotion (pacote @remotion/compositor-*)
//   chrome-headless-shell/   o Chrome que desenha os fotogramas (a versão testada pelo Remotion)
//
// Uso: node scripts/fetch-binaries.mjs [win32-x64] [darwin-arm64] [darwin-x64]
//      (sem argumentos: a plataforma atual; no Mac universal passam-se as duas arquiteturas)
// Os downloads ficam em cache em resources/.cache.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
// Função interna do Remotion (não exportada): carregada pelo caminho do ficheiro.
const { getChromeDownloadUrl } = require(join(root, 'node_modules', '@remotion', 'renderer', 'dist', 'browser', 'get-chrome-download-url.js'))
const remotionVersion = JSON.parse(readFileSync(join(root, 'node_modules', '@remotion', 'renderer', 'package.json'), 'utf8')).version

const TARGETS = {
  'win32-x64': { compositor: '@remotion/compositor-win32-x64-msvc', chrome: 'win64' },
  'darwin-arm64': { compositor: '@remotion/compositor-darwin-arm64', chrome: 'mac-arm64' },
  'darwin-x64': { compositor: '@remotion/compositor-darwin-x64', chrome: 'mac-x64' },
}

const targets = process.argv.slice(2).length ? process.argv.slice(2) : [`${process.platform}-${process.arch}`]
const cache = join(root, 'resources', '.cache')
mkdirSync(cache, { recursive: true })

/** Extrai um .zip ou .tgz com o tar do sistema (bsdtar no Windows 10+ e no Mac; mantém links e permissões). */
function extract(archive, dest) {
  mkdirSync(dest, { recursive: true })
  // No Windows, o tar do sistema (bsdtar); o do Git (GNU tar) lê "C:" como um servidor remoto.
  const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
  execFileSync(tar, ['-xf', archive, '-C', dest], { stdio: 'inherit' })
}

async function download(url, file) {
  if (existsSync(file)) return file
  console.log(`  a descarregar ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Download falhou (${res.status}): ${url}`)
  writeFileSync(file + '.part', Buffer.from(await res.arrayBuffer()))
  cpSync(file + '.part', file)
  rmSync(file + '.part')
  return file
}

/** Pasta do pacote do compositor: o do node_modules se for desta plataforma, senão descarregado com npm pack. */
function compositorPackage(name) {
  const local = join(root, 'node_modules', ...name.split('/'))
  if (existsSync(join(local, 'package.json'))) {
    const v = JSON.parse(readFileSync(join(local, 'package.json'), 'utf8')).version
    if (v === remotionVersion) return local
  }
  const dir = join(cache, `${name.replace('/', '__')}-${remotionVersion}`)
  if (!existsSync(join(dir, 'package', 'package.json'))) {
    console.log(`  npm pack ${name}@${remotionVersion}`)
    const tgz = execFileSync('npm', ['pack', `${name}@${remotionVersion}`, '--silent', '--pack-destination', cache], { cwd: cache, shell: process.platform === 'win32' })
      .toString().trim().split(/\r?\n/).pop()
    extract(join(cache, tgz), dir)
  }
  return join(dir, 'package')
}

/** Tamanho de uma pasta em bytes (sem seguir links). */
function dirSize(dir) {
  let total = 0
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) total += dirSize(p)
    else if (e.isFile()) total += statSync(p).size
  }
  return total
}

for (const target of targets) {
  const t = TARGETS[target]
  if (!t) throw new Error(`Plataforma desconhecida: ${target} (usa ${Object.keys(TARGETS).join(', ')})`)
  console.log(`${target}:`)
  const out = join(root, 'resources', 'binaries', target)
  rmSync(out, { recursive: true, force: true })

  // Compositor (só os ficheiros binários; o package.json e o index.js não fazem falta).
  const pkg = compositorPackage(t.compositor)
  mkdirSync(join(out, 'compositor'), { recursive: true })
  for (const f of readdirSync(pkg)) {
    if (/^(package\.json|index\.(js|mjs|d\.ts)|README\.md)$/.test(f)) continue
    cpSync(join(pkg, f), join(out, 'compositor', f), { recursive: true, verbatimSymlinks: true })
  }

  // Chrome Headless Shell.
  const url = getChromeDownloadUrl({ platform: t.chrome, version: null, chromeMode: 'headless-shell' })
  const zip = await download(url, join(cache, `chrome-headless-shell-${t.chrome}-${remotionVersion}.zip`))
  extract(zip, join(out, 'chrome-headless-shell'))

  const size = (dirSize(out) / 1048576).toFixed(0) + ' MB'
  console.log(`  pronto em resources/binaries/${target} (${size})`)
}
