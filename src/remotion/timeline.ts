// Linha do tempo do vídeo: que cenas entram e quanto dura cada uma.
// Lógica pura (sem Remotion), testada em timeline.test.ts.
//
// Cada cena tem uma duração base que depende dos dados (quantos números, jogos,
// recordes, classes…). Depois estica-se ou encolhe-se tudo por igual para o total
// ficar entre 2 e 3 minutos. Com muito poucos dados não se estica mais de 1,6×:
// o vídeo fica mais curto do que 2 minutos em vez de ficar parado.

import type { SeasonHighlights } from '../shared/highlights'
import { barTimes, beatTimes, beatUsable } from '../shared/beat'
import type { VideoProps } from './props'
import {
  SCENES, clubStats, familiesToShow, gameChampions, mediaOf, playedGames, podium, records, scenesWithData, sectionChampions,
  type EventMedia, type SceneId,
} from '../shared/scenes'

export const FPS = 30
/** Duração das transições entre cenas (sobrepõem-se às cenas). */
export const TRANSITION_FRAMES = 20
export const MIN_SECONDS = 120
export const MAX_SECONDS = 180

/**
 * Versões do vídeo: a completa (2–3 min, todas as cenas ligadas) e a curta (45–58 s,
 * só abertura, números, pódio e fecho) para o estado do WhatsApp, que corta nos 60 s.
 */
export type Cut = 'full' | 'short'
type CutLimits = 'full' | 'fullWithPhotos' | 'short'
export const CUTS: Record<CutLimits, { min: number; max: number; stretch: [number, number] }> = {
  full: { min: MIN_SECONDS, max: MAX_SECONDS, stretch: [0.7, 1.6] },
  /** Versão completa com a cena "O nosso ano" (fotos dos eventos): 3 a 5 minutos. */
  fullWithPhotos: { min: 180, max: 300, stretch: [0.7, 1.6] },
  short: { min: 45, max: 58, stretch: [0.6, 1.3] },
}
export const SHORT_SCENES: SceneId[] = ['abertura', 'numeros', 'podio', 'fecho']

/** Limites do que cabe no ecrã. */
export const LIMITS = { stats: 6, shortStats: 4, champions: 6, otherFamilies: 3 }

export type ScenePlan = { id: SceneId; frames: number; /** fotograma do vídeo onde a cena começa */ start: number }
export type VideoPlan = {
  scenes: ScenePlan[]
  totalFrames: number
  /** true se faltam dados para chegar à duração mínima da versão (2 min na completa). */
  short: boolean
  /** true se passa da duração máxima (ex.: fotos a mais na cena "O nosso ano"). */
  long: boolean
  /** Duração máxima desta versão, em segundos. */
  maxSeconds: number
  cut: Cut
  /** Batidas e inícios de compasso em fotogramas do vídeo (vazio sem sincronização). */
  beats: number[]
  bars: number[]
}

/** Ritmo da música para sincronizar (segundos, só até ao fim da música). */
export type BeatSync = { beats: number[]; bars: number[] }

/** Cena mais curta possível depois de acertar os cortes ao compasso (fotogramas). */
const MIN_SCENE_FRAMES = TRANSITION_FRAMES * 2 + 60

/**
 * Cena "O nosso ano": título, e por evento um cartão, as fotos e os trechos de vídeo.
 * Os vídeos contam com a duração do trecho (não esticam nem encolhem como as fotos).
 */
export const OUR_YEAR = { introSeconds: 3, eventCardSeconds: 2.8, photoSeconds: 3.2 }

/** Duração base de cada cena, em segundos. */
export function baseSeconds(id: SceneId, h: SeasonHighlights, cut: Cut = 'full', photosPerEvent: EventMedia[] = []): number {
  if (cut === 'short') {
    switch (id) {
      case 'abertura': return 7
      case 'numeros': return 3 + 2.2 * Math.min(clubStats(h).length, LIMITS.shortStats)
      case 'podio': { const n = podium(h).length; return n >= 3 ? 22 : n === 2 ? 17 : 13 }
      case 'fecho': return 8
      default: return 0
    }
  }
  switch (id) {
    case 'abertura': return 9
    case 'numeros': return 4 + 3.2 * Math.min(clubStats(h).length, LIMITS.stats)
    case 'jogos': {
      const champs = Math.min(gameChampions(h).length, LIMITS.champions)
      return (playedGames(h).length ? 8 : 0) + (champs ? 3 + 2.6 * champs : 0)
    }
    case 'recordes': return 2.5 + 5.5 * records(h).length
    case 'classes': return 3.5 + 3.6 * sectionChampions(h).length
    case 'familias': {
      const others = Math.min(familiesToShow(h).length - 1, LIMITS.otherFamilies)
      return 10 + (others > 0 ? 3 + 1.6 * others : 0)
    }
    case 'podio': {
      const n = podium(h).length
      return n >= 3 ? 26 : n === 2 ? 20 : 15
    }
    case 'fecho': return 10
    case 'nossoano': {
      const evs = photosPerEvent.map(mediaOf).filter((m) => m.photos + m.videos.length > 0)
      return evs.length
        ? OUR_YEAR.introSeconds + evs.reduce((a, m) => a + OUR_YEAR.eventCardSeconds + OUR_YEAR.photoSeconds * m.photos + m.videos.reduce((x, d) => x + d, 0), 0)
        : 0
    }
  }
}

export function planVideo(h: SeasonHighlights, enabled: SceneId[], sync: BeatSync | null = null, cut: Cut = 'full', photosPerEvent: EventMedia[] = []): VideoPlan {
  const withData = new Set(scenesWithData(h, photosPerEvent))
  // A abertura é sempre a primeira cena (marca o clube), mesmo que o interruptor esteja desligado.
  // Na versão curta as cenas são fixas (as que têm dados).
  const ids = SCENES.map((s) => s.id).filter((id) => withData.has(id) && (cut === 'short' ? SHORT_SCENES.includes(id) : id === 'abertura' || enabled.includes(id)))
  const lim = CUTS[cut === 'short' ? 'short' : ids.includes('nossoano') ? 'fullWithPhotos' : 'full']

  const base = ids.map((id) => baseSeconds(id, h, cut, photosPerEvent))
  const transitions = Math.max(0, ids.length - 1) * (TRANSITION_FRAMES / FPS)
  const total = base.reduce((a, b) => a + b, 0) - transitions
  const target = Math.min(lim.max, Math.max(lim.min, total))
  const factor = Math.min(lim.stretch[1], Math.max(lim.stretch[0], total > 0 ? (target + transitions) / (total + transitions) : 1))

  let frames = ids.map((_, i) => Math.max(TRANSITION_FRAMES * 2 + 30, Math.round(base[i] * factor * FPS)))
  // Arredondar cena a cena pode deixar o total uns fotogramas abaixo do mínimo (ex.: 2:59
  // em vez de 3:00): o que falta vai para a última cena.
  if (frames.length && total > 0 && factor < lim.stretch[1]) {
    const sum = frames.reduce((a, b) => a + b, 0) - Math.max(0, frames.length - 1) * TRANSITION_FRAMES
    const missing = Math.ceil(lim.min * FPS) - sum
    if (missing > 0 && missing <= frames.length * 2) frames[frames.length - 1] += missing
  }
  const beats = sync ? sync.beats.map((t) => Math.round(t * FPS)) : []
  const bars = sync ? sync.bars.map((t) => Math.round(t * FPS)) : []
  if (bars.length >= 2) frames = snapToBars(frames, bars, lim)

  let start = 0
  const scenes = ids.map((id, i) => {
    const sc = { id, frames: frames[i], start }
    start += frames[i] - TRANSITION_FRAMES
    return sc
  })
  const totalFrames = frames.reduce((a, b) => a + b, 0) - Math.max(0, frames.length - 1) * TRANSITION_FRAMES
  return { scenes, totalFrames, short: totalFrames < lim.min * FPS, long: totalFrames > lim.max * FPS + FPS, maxSeconds: lim.max, cut, beats, bars }
}

/**
 * Acerta os cortes ao ritmo: o meio de cada transição passa para o início de compasso
 * mais próximo da sua posição natural, e o fim do vídeo também. Cada corte é acertado
 * a partir da posição natural (os desvios não se acumulam). Os cortes depois do fim
 * da música ficam onde estavam.
 */
export function snapToBars(frames: number[], bars: number[], lim: { min: number; max: number } = CUTS.full): number[] {
  const n = frames.length
  const T = TRANSITION_FRAMES
  const starts: number[] = [0]
  for (let i = 0; i < n - 1; i++) starts.push(starts[i] + frames[i] - T)
  const naturalEnd = starts[n - 1] + frames[n - 1]
  const barLen = bars.length >= 2 ? bars[1] - bars[0] : 60
  const lastBar = bars[bars.length - 1]

  const nearest = (target: number, min: number, max = Infinity) => {
    let best: number | null = null
    for (const b of bars) {
      if (b < min || b > max) continue
      if (Math.abs(b - target) > barLen) continue
      if (best === null || Math.abs(b - target) < Math.abs(best - target)) best = b
    }
    return best
  }

  const newStarts = [0]
  for (let i = 1; i < n; i++) {
    const mid = starts[i] + T / 2
    const min = newStarts[i - 1] + MIN_SCENE_FRAMES + T / 2
    const snapped = mid <= lastBar + barLen / 2 ? nearest(mid, min) : null
    newStarts.push(snapped !== null ? Math.round(snapped - T / 2) : Math.max(starts[i], min - T / 2))
  }
  // Fim do vídeo: também num início de compasso, dentro da duração da versão (nunca acima do máximo:
  // a versão curta não pode passar dos 60 s do WhatsApp).
  const minEnd = newStarts[n - 1] + MIN_SCENE_FRAMES
  const maxEnd = lim.max * FPS
  let end = naturalEnd + (newStarts[n - 1] - starts[n - 1])
  if (naturalEnd <= lastBar + barLen / 2) {
    const inRange = nearest(naturalEnd, Math.max(minEnd, lim.min * FPS), maxEnd)
    end = inRange ?? nearest(naturalEnd, minEnd, Math.max(maxEnd, naturalEnd)) ?? Math.max(end, minEnd)
  } else {
    end = Math.max(end, minEnd)
  }
  const out: number[] = []
  for (let i = 0; i < n; i++) out.push((i < n - 1 ? newStarts[i + 1] + T : end) - newStarts[i])
  return out
}

/** O plano do vídeo a partir dos props (com o ritmo da música, se estiver ligado e for detetado). */
export function planForProps(p: Pick<VideoProps, 'highlights' | 'scenes' | 'music' | 'syncToMusic' | 'cut' | 'ourYear'>): VideoPlan {
  const m = p.music
  const sync = p.syncToMusic && m && beatUsable(m.beat)
    ? { beats: beatTimes(m.beat, m.durationInSeconds), bars: barTimes(m.beat, m.durationInSeconds) }
    : null
  return planVideo(p.highlights ?? {}, p.scenes ?? [], sync, p.cut ?? 'full', ourYearMedia(p.ourYear))
}

/** O que cada evento da cena "O nosso ano" leva (fotos e duração dos trechos de vídeo). */
export function ourYearMedia(o: VideoProps['ourYear']): EventMedia[] {
  return (o?.events ?? []).map((e) => ({
    photos: e.photos.filter((m) => m.kind !== 'video').length,
    videos: e.photos.filter((m) => m.kind === 'video').map((m) => m.duration ?? 0),
  }))
}

/** "2:37" */
export function formatDuration(frames: number, fps = FPS): string {
  const s = Math.floor(frames / fps + 1e-6)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// ── Música ─────────────────────────────────────────────────────────────────

export const MUSIC_FADE_IN_SECONDS = 2
export const MUSIC_FADE_OUT_SECONDS = 3

/**
 * Volume da música em cada fotograma: entra com fade in e, se a música for mais
 * comprida do que o vídeo, sai com fade out no fim do vídeo. Se for mais curta,
 * acaba sozinha (a app avisa antes de exportar).
 */
export function musicVolume(frame: number, opts: { totalFrames: number; musicSeconds: number; volume: number; fps?: number }): number {
  const fps = opts.fps ?? FPS
  const fadeIn = Math.min(1, Math.max(0, frame / (MUSIC_FADE_IN_SECONDS * fps)))
  const longer = opts.musicSeconds * fps > opts.totalFrames
  const fadeOut = longer ? Math.min(1, Math.max(0, (opts.totalFrames - frame) / (MUSIC_FADE_OUT_SECONDS * fps))) : 1
  return Math.max(0, Math.min(1, opts.volume)) * fadeIn * fadeOut
}

/** A música é mais curta do que o vídeo? (com 1 s de tolerância) */
export function musicTooShort(musicSeconds: number, totalFrames: number, fps = FPS): boolean {
  return musicSeconds + 1 < totalFrames / fps
}
