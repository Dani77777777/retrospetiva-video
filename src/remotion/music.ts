import { barTimes, beatTimes, beatUsable, type BeatInfo } from '../shared/beat'
import { FPS } from './props'

// As músicas do vídeo: tocam umas a seguir às outras, pela ordem escolhida, com uma passagem
// suave entre elas. Lógica pura, usada pela interface, pelo plano das cenas e pelo som do vídeo.
// (Ficheiro igual na Retrospetiva em Vídeo e na Retrospetiva Nacional.)

export type MusicTrack = { src: string; durationInSeconds: number; beat?: BeatInfo | null }
export type MusicProps = { tracks: MusicTrack[]; volume: number }

export const MUSIC_FADE_IN_SECONDS = 2
export const MUSIC_FADE_OUT_SECONDS = 3
/** Tempo em que o fim de uma música se mistura com o início da seguinte. */
export const MUSIC_CROSSFADE_SECONDS = 2

/** Uma música no vídeo (em fotogramas). `index` é a posição dela na lista. */
export type PlacedTrack = {
  index: number
  from: number
  frames: number
  fadeIn: number
  fadeOut: number
  /** Entra ou sai misturada com outra música (e não do silêncio). */
  joinIn: boolean
  joinOut: boolean
}

/**
 * Onde toca cada música. As que só começariam nos últimos 3 segundos do vídeo (ou depois do
 * fim) ficam de fora. Se a última for mais comprida do que o vídeo, sai com fade out no fim.
 */
export function placeTracks(tracks: Pick<MusicTrack, 'durationInSeconds'>[], totalFrames = Infinity): PlacedTrack[] {
  const len = tracks.map((t) => Math.max(1, Math.round(t.durationInSeconds * FPS)))
  const out: PlacedTrack[] = []
  let from = 0
  for (let i = 0; i < len.length; i++) {
    if (i > 0 && from >= totalFrames - MUSIC_FADE_OUT_SECONDS * FPS) break
    const prev = out[i - 1]
    const join = i > 0 ? prev.from + prev.frames - from : 0
    if (prev) { prev.fadeOut = join; prev.joinOut = true }
    out.push({ index: i, from, frames: len[i], fadeIn: i > 0 ? join : Math.min(MUSIC_FADE_IN_SECONDS * FPS, len[i]), fadeOut: 0, joinIn: i > 0, joinOut: false })
    const next = len[i + 1] ?? 0
    from += len[i] - Math.floor(Math.min(MUSIC_CROSSFADE_SECONDS * FPS, len[i] / 3, next / 3))
  }
  const last = out[out.length - 1]
  if (last && last.from + last.frames > totalFrames) {
    last.frames = totalFrames - last.from
    last.fadeOut = Math.min(MUSIC_FADE_OUT_SECONDS * FPS, last.frames)
  }
  return out
}

/** Volume (0–1, antes do volume geral) no fotograma `f` a contar do início da música. */
export function trackVolume(t: PlacedTrack, f: number): number {
  const ramp = (x: number, frames: number, join: boolean) => {
    const v = frames > 0 ? Math.min(1, Math.max(0, x / frames)) : 1
    // Entre duas músicas: curvas de potência constante, para o som não ir abaixo a meio.
    return join ? Math.sin((v * Math.PI) / 2) : v
  }
  return ramp(f, t.fadeIn, t.joinIn) * (t.fadeOut > 0 ? ramp(t.frames - f, t.fadeOut, t.joinOut) : 1)
}

/** Duração de todas as músicas seguidas, em segundos (já com as passagens). */
export function musicSeconds(tracks: Pick<MusicTrack, 'durationInSeconds'>[]): number {
  const last = placeTracks(tracks).at(-1)
  return last ? (last.from + last.frames) / FPS : 0
}

/** Segundos do fim do vídeo que ficam sem música (0 se chegar, com 1 s de tolerância). */
export function musicMissing(tracks: Pick<MusicTrack, 'durationInSeconds'>[], totalFrames: number): number {
  const missing = totalFrames / FPS - musicSeconds(tracks)
  return missing > 1 ? missing : 0
}

/**
 * Batidas e inícios de compasso (segundos do vídeo) das músicas todas. Em cada passagem manda
 * a música que se ouve mais alto; as que não têm ritmo marcado não dão batidas.
 */
export function musicBeats(tracks: MusicTrack[]): { beats: number[]; bars: number[] } | null {
  const beats: number[] = []
  const bars: number[] = []
  for (const p of placeTracks(tracks)) {
    const { beat, durationInSeconds } = tracks[p.index]
    if (!beatUsable(beat)) continue
    const start = p.from / FPS
    const min = p.joinIn ? start + p.fadeIn / FPS / 2 : 0
    const max = start + (p.frames - p.fadeOut / 2) / FPS
    const inside = (list: number[]) => list.map((t) => start + t).filter((t) => t >= min && t < max)
    beats.push(...inside(beatTimes(beat, durationInSeconds)))
    bars.push(...inside(barTimes(beat, durationInSeconds)))
  }
  return beats.length ? { beats, bars } : null
}
