// Confirma a sincronização num vídeo exportado: deteta as batidas no ÁUDIO DO MP4 e mede a
// distância de cada corte de cena (meio da transição) à batida mais próxima.
// Uso: node scripts/check-sync.mjs <música> <vídeo.mp4> [--short]   (vídeo exportado com os dados de exemplo e todas as cenas)
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const [musicFile, videoFile] = process.argv.slice(2)
const tmp = join(root, 'exports', '.sync-lib.mjs')
await build({
  stdin: { contents: "export * from './src/shared/beat'; export { planForProps, TRANSITION_FRAMES, FPS } from './src/remotion/timeline'; export { DEMO_HIGHLIGHTS } from './src/shared/demo'; export { SCENES } from './src/shared/scenes'", resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: tmp, logLevel: 'error',
})
const L = await import(pathToFileURL(tmp).href)
rmSync(tmp, { force: true })

const ff = join(root, 'node_modules', '@remotion', 'compositor-win32-x64-msvc', 'ffmpeg.exe')
const SR = 11025
const decode = (file) => {
  const wav = execFileSync(ff, ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', '-f', 'wav', '-'], { maxBuffer: 1 << 30 })
  const d = wav.subarray(wav.indexOf('data') + 8)
  const x = new Float32Array(d.length >> 1)
  for (let i = 0; i < x.length; i++) x[i] = d.readInt16LE(i * 2) / 32768
  return x
}

const music = decode(musicFile)
const beat = L.detectBeat(music, SR)
const plan = L.planForProps({
  highlights: L.DEMO_HIGHLIGHTS, scenes: L.SCENES.map((s) => s.id), syncToMusic: true, cut: process.argv.includes('--short') ? 'short' : 'full',
  music: { tracks: [{ src: '', durationInSeconds: music.length / SR, beat }], volume: 1 },
})
const cuts = plan.scenes.slice(1).map((s) => (s.start + L.TRANSITION_FRAMES / 2) / L.FPS)
const end = plan.totalFrames / L.FPS

const out = L.detectBeat(decode(videoFile), SR)
console.log(`Música: ${beat.bpm} BPM · no MP4 exportado: ${out.bpm} BPM (${out.beats.length} batidas)`)
const dist = (t) => Math.min(...out.beats.map((b) => Math.abs(b - t))) * 1000
cuts.forEach((t, i) => console.log(`Corte ${i + 1} (${plan.scenes[i].id} → ${plan.scenes[i + 1].id}) aos ${t.toFixed(2)} s: a ${dist(t).toFixed(0)} ms da batida mais próxima`))
console.log(`Fim do vídeo aos ${end.toFixed(2)} s (duração do plano ${Math.floor(end / 60)}:${String(Math.floor(end % 60)).padStart(2, '0')})`)
