// Vídeos dos eventos: nota de cada momento e o melhor trecho para o vídeo.
// Lógica pura (testada em video.test.ts). As amostras vêm do processo principal (ffmpeg):
// a cada meio segundo, nitidez, luminância e movimento em relação à amostra anterior.
import type { PhotoEntry, VideoClip, VideoFaces, VideoSample } from './types'

/** Duração dos trechos (segundos). */
export const CLIP = { default: 6, min: 2, max: 15 }
/** Opções de duração na interface. */
export const CLIP_LENGTHS = [3, 4, 5, 6, 8, 10, 12, 15]
/** Abaixo desta nota (0..10) um vídeo não entra sozinho na pré-seleção. */
export const MIN_AUTO_VIDEO_SCORE = 4
/** Não começar colado ao início nem acabar colado ao fim (o tremer de carregar no botão). */
const EDGE = 0.5

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * Nota 0..1 de cada amostra:
 * - nitidez em relação à mediana do próprio vídeo (uma câmara má não é castigada em tudo);
 * - exposição (nem escuro nem queimado);
 * - movimento: algum é bom (há vida), parado é só razoável, e muito é um vídeo a abanar
 *   ou uma panorâmica rápida.
 */
export function scoreSamples(samples: VideoSample[], faces?: VideoFaces): number[] {
  const med = median(samples.map((s) => s[1]))
  const withFaces = !!faces?.length
  return samples.map(([t, sharp, mean, motion]) => {
    const rel = med > 0 ? sharp / med : 1
    const sharpQ = clamp((Math.log2(Math.max(rel, 1e-6)) + 1.5) / 2.5)
    const exposure = clamp(1 - Math.abs(mean - 0.47) / 0.4)
    const motionQ = motion < 0.015 ? 0.55 + 30 * motion : motion <= 0.1 ? 1 : clamp(1 - (motion - 0.1) / 0.15, 0.25, 1)
    let q: number
    if (withFaces) {
      // Pessoas contam como nas fotos: um momento com caras vale mais do que a paisagem.
      const f = nearestFace(faces!, t)
      const faceQ = !f || f[1] === 0 ? 0 : clamp(0.45 + 0.15 * f[1]) * 0.85 + Math.min(0.15, f[2] * 1.5)
      q = 0.3 * sharpQ + 0.2 * exposure + 0.2 * motionQ + 0.3 * faceQ
    } else {
      q = 0.45 * sharpQ + 0.25 * exposure + 0.3 * motionQ
    }
    if (mean < 0.1) q *= 0.5
    if (mean > 0.92) q *= 0.6
    return q
  })
}

/** A imagem com caras mais perto de `t` (até 1,6 s de distância). */
function nearestFace(faces: VideoFaces, t: number) {
  let best: VideoFaces[number] | null = null
  for (const f of faces) if (Math.abs(f[0] - t) <= 1.6 && (!best || Math.abs(f[0] - t) < Math.abs(best[0] - t))) best = f
  return best
}

/**
 * O melhor trecho de `length` segundos: a janela com a melhor nota média.
 * Em caso de empate fica a mais cedo. Vídeos curtos entram inteiros.
 */
export function bestWindow(samples: VideoSample[], duration: number, length = CLIP.default, faces?: VideoFaces): Window {
  // A interface pede isto muitas vezes (ordenar, notas, trechos): fica em cache por amostras.
  let byArgs = windows.get(samples)
  if (!byArgs) { byArgs = new Map(); windows.set(samples, byArgs) }
  const k = `${duration}|${length}|${faces?.length ?? -1}`
  const hit = byArgs.get(k)
  if (hit) return hit
  const w = computeWindow(samples, duration, length, faces)
  byArgs.set(k, w)
  return w
}
type Window = { start: number; duration: number; score: number }
const windows = new WeakMap<VideoSample[], Map<string, Window>>()

function computeWindow(samples: VideoSample[], duration: number, length: number, faces?: VideoFaces): Window {
  const len = Math.min(length, duration)
  if (!samples.length) return { start: defaultStart(duration, len), duration: round1(len), score: 0 }
  const q = scoreSamples(samples, faces)
  const avg = (from: number, to: number) => {
    let sum = 0, n = 0
    samples.forEach((s, i) => { if (s[0] >= from - 1e-6 && s[0] <= to + 1e-6) { sum += q[i]; n++ } })
    if (n) return sum / n
    // Janela entre duas amostras: a mais próxima.
    let best = 0, dist = Infinity
    samples.forEach((s, i) => { const d = Math.abs(s[0] - (from + to) / 2); if (d < dist) { dist = d; best = q[i] } })
    return best
  }
  if (duration <= len + 2 * EDGE) {
    const start = Math.max(0, Math.min(EDGE, (duration - len) / 2))
    const d = Math.min(len, duration - start)
    return { start: round1(start), duration: round1(Math.floor(d * 10) / 10), score: round1(avg(start, start + d) * 10) }
  }
  let best = { start: EDGE, score: -1 }
  for (let s = EDGE; s + len <= duration - EDGE + 1e-6; s += 0.5) {
    const v = avg(s, s + len)
    if (v > best.score + 1e-9) best = { start: s, score: v }
  }
  return { start: round1(best.start), duration: round1(len), score: round1(best.score * 10) }
}

/** Sem análise: um pouco depois do início (o começo costuma ser a apontar a câmara). */
function defaultStart(duration: number, len: number) {
  return round1(Math.max(0, Math.min((duration - len) * 0.3, duration - len)))
}

/** Acerta um trecho à duração do vídeo. */
export function clampClip(c: VideoClip, videoDuration: number): VideoClip {
  const duration = round1(clamp(c.duration, Math.min(CLIP.min, videoDuration), Math.min(CLIP.max, videoDuration)))
  const start = round1(clamp(c.start, 0, Math.max(0, videoDuration - duration)))
  return { ...c, start, duration: Math.min(duration, round1(videoDuration - start)) }
}

/**
 * O trecho que entra no vídeo: o escolhido pelo admin ou, se ele não mexeu, o melhor
 * momento da análise (com a duração e o som que tiver escolhido).
 */
export function resolveClip(p: Pick<PhotoEntry, 'video' | 'videoAnalysis' | 'clip' | 'mtimeMs'>): VideoClip | null {
  if (!p.video || !(p.video.duration > 0)) return null
  const dur = p.video.duration
  const c = p.clip
  if (c?.manual) return clampClip(c, dur)
  const len = c?.duration ?? CLIP.default
  const a = p.videoAnalysis && p.videoAnalysis.mtimeMs === p.mtimeMs ? p.videoAnalysis : null
  const w = bestWindow(a?.samples ?? [], dur, len, a?.faces)
  return clampClip({ start: w.start, duration: w.duration, sound: c?.sound ?? false }, dur)
}

/** Nota 0..10 do melhor trecho, ou null se o vídeo ainda não foi analisado. */
export function videoScore(p: Pick<PhotoEntry, 'video' | 'videoAnalysis' | 'clip' | 'mtimeMs'>): number | null {
  if (!p.video || !p.videoAnalysis || p.videoAnalysis.mtimeMs !== p.mtimeMs || !p.videoAnalysis.samples.length) return null
  return bestWindow(p.videoAnalysis.samples, p.video.duration, p.clip?.duration ?? CLIP.default, p.videoAnalysis.faces).score
}

/** Vídeos que ainda não têm análise (ou que mudaram desde a última). */
export const needsVideoAnalysis = (p: PhotoEntry) => p.kind === 'video' && !!p.video && (!p.videoAnalysis || p.videoAnalysis.v !== 1 || p.videoAnalysis.mtimeMs !== p.mtimeMs)

/** "0:42" */
export function formatSeconds(s: number): string {
  const t = Math.max(0, Math.round(s))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}
