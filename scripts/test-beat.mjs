// Deteção do ritmo em ficheiros de música verdadeiros (fora da app).
// Uso: node scripts/test-beat.mjs <música> [<música> …]
// Descodifica com o ffmpeg do Remotion para WAV mono a 11025 Hz (a app faz o mesmo no Chromium).
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const tmp = join(root, 'exports', '.beat-lib.mjs')
await build({ entryPoints: [join(root, 'src', 'shared', 'beat.ts')], bundle: true, format: 'esm', platform: 'node', outfile: tmp, logLevel: 'error' })
const { detectBeat, beatUsable } = await import(pathToFileURL(tmp).href)
rmSync(tmp, { force: true })

const ff = process.platform === 'win32'
  ? join(root, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffmpeg.exe')
  : join(root, 'node_modules', '@remotion', `compositor-darwin-${process.arch}`, 'ffmpeg')
const SR = 11025

for (const file of process.argv.slice(2)) {
  const wav = execFileSync(ff, ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', '-f', 'wav', '-'], { maxBuffer: 1 << 30 })
  const data = wav.subarray(wav.indexOf('data') + 8)
  const x = new Float32Array(data.length >> 1)
  for (let i = 0; i < x.length; i++) x[i] = data.readInt16LE(i * 2) / 32768
  const t0 = Date.now()
  const b = detectBeat(x, SR)
  const ms = Date.now() - t0
  const name = basename(file).slice(0, 48).padEnd(48)
  console.log(`${name} ${(x.length / SR).toFixed(0).padStart(4)} s · ${b ? `${b.bpm} BPM · ${b.beats.length} batidas (1.ª aos ${b.beats[0]} s, intervalo ±${Math.round(1000 * Math.sqrt(b.beats.slice(1).map((t, i) => t - b.beats[i]).reduce((a, d, _, arr) => a + (d - 60 / b.bpm) ** 2 / arr.length, 0)))} ms) · compasso na ${b.downbeat} · confiança ${b.confidence}` : 'sem resultado'} · ${beatUsable(b) ? 'USA' : 'não usa'} · ${ms} ms`)
}
