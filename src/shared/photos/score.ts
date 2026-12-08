// Nível 1: nota de cada foto, fotos postas de parte e pré-seleção, por evento.
// Lógica pura (testada em score.test.ts). Os limites foram afinados com fotos reais
// de um evento (fotos do WhatsApp e de telemóvel).
import { hamming } from './metrics'
import { aiValid, combineScore } from './ai'
import type { PhotoEntry } from './types'

export type Flag = 'tremida' | 'escura' | 'queimada' | 'repetida'

export const FLAG_LABELS: Record<Flag, string> = {
  tremida: 'Tremida',
  escura: 'Muito escura',
  queimada: 'Queimada',
  repetida: 'Repetida ou quase igual',
}

export const LIMITS = {
  /**
   * Nitidez mínima absoluta (por blocos, lado maior a 640 px). Calibrado com 178 fotos de um
   * evento (WhatsApp): mediana 0,030; a única foto tremida a sério tinha 0,002 (8 % da mediana);
   * fotos só um pouco moles (frames de vídeo) ficavam a 17–18 % e são aproveitáveis.
   */
  blurAbs: 0.003,
  /** Tremida se a nitidez ficar abaixo desta fração da mediana do evento. */
  blurRel: 0.15,
  darkMean: 0.13,
  darkFrac: 0.6,
  brightMean: 0.88,
  brightFrac: 0.3,
  /** Repetidas (a mesma foto enviada duas vezes, rajadas): dHash a esta distância ou menos. */
  dupBits: 5,
  /**
   * Parecidas (mesmo enquadramento, outro momento: ex. a TV com outra pergunta): não saem
   * das candidatas, mas a pré-seleção evita escolher duas destas para o mesmo evento.
   */
  similarBits: 12,
}

export type Scored = {
  id: string
  /** Nota final 0..10 (uma casa decimal): a do nível 1, junta com a da IA se houver. */
  score: number
  /** Nota do nível 1 (0..10) */
  level1: number
  /** Nota da IA (1..10), se a foto foi avaliada. */
  ai: number | null
  flags: Flag[]
  duplicateOf?: string
  /** Entra nas candidatas (as que a IA e o admin veem primeiro). */
  candidate: boolean
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Nota 0..1 da qualidade técnica e das pessoas, sem penalizações. */
function quality(p: Required<Pick<PhotoEntry, 'analysis'>>['analysis'], medianSharp: number) {
  const rel = medianSharp > 0 ? p.sharp / medianSharp : 1
  const sharp = clamp((Math.log2(Math.max(rel, 1e-6)) + 1.5) / 2.5)
  const exposure = clamp(1 - Math.abs(p.mean - 0.47) / 0.4 - p.dark * 0.5 - p.bright)
  const faces = p.faces === null ? 0.3 : p.faces === 0 ? 0 : clamp(0.45 + 0.15 * p.faces) * 0.85 + Math.min(0.15, p.faceArea * 1.5)
  return 0.45 * sharp + 0.2 * exposure + 0.35 * faces
}

/**
 * Pontua as fotos de UM evento. Fotos sem análise ficam com nota 0 e sem flags
 * (ainda não se sabe nada delas), fora das candidatas.
 */
export function scoreEvent(photos: PhotoEntry[], maxCandidates: number): Map<string, Scored> {
  const out = new Map<string, Scored>()
  const analysed = photos.filter((p) => p.analysis)
  const med = median(analysed.map((p) => p.analysis!.sharp))
  const prelim = analysed.map((p) => {
    const a = p.analysis!
    const flags: Flag[] = []
    if (a.sharp < LIMITS.blurAbs || (med > 0 && a.sharp < med * LIMITS.blurRel)) flags.push('tremida')
    if (a.mean < LIMITS.darkMean || a.dark > LIMITS.darkFrac) flags.push('escura')
    if (a.mean > LIMITS.brightMean || a.bright > LIMITS.brightFrac) flags.push('queimada')
    let q = quality(a, med)
    if (flags.includes('tremida')) q *= 0.4
    if (flags.includes('escura') || flags.includes('queimada')) q *= 0.6
    return { p, flags, q }
  })
  // Repetidas: da melhor para a pior; uma foto parecida com uma já vista fica de parte.
  prelim.sort((a, b) => b.q - a.q)
  const kept: { id: string; hash: string }[] = []
  for (const r of prelim) {
    const dup = kept.find((k) => hamming(k.hash, r.p.analysis!.hash) <= LIMITS.dupBits)
    const level1 = Math.round(r.q * 100) / 10
    const ai = aiValid(r.p) ? r.p.ai!.score : null
    const s: Scored = { id: r.p.id, score: combineScore(level1, ai), level1, ai, flags: [...r.flags], candidate: false }
    if (dup) { s.flags.push('repetida'); s.duplicateOf = dup.id } else kept.push({ id: r.p.id, hash: r.p.analysis!.hash })
    out.set(r.p.id, s)
  }
  // Candidatas: as melhores sem nada contra, até ao máximo.
  let n = 0
  for (const r of prelim) {
    const s = out.get(r.p.id)!
    if (!s.flags.length && n < maxCandidates) { s.candidate = true; n++ }
  }
  for (const p of photos) if (!out.has(p.id)) out.set(p.id, { id: p.id, score: 0, level1: 0, ai: null, flags: [], candidate: false })
  return out
}

/** Ordem do evento: data/hora e, sem hora (WhatsApp), o nome do ficheiro (que segue a ordem de envio). */
const byEventOrder = (a: PhotoEntry, b: PhotoEntry) => (a.takenAt ?? '').localeCompare(b.takenAt ?? '') || a.name.localeCompare(b.name, 'pt', { numeric: true })

/**
 * Pré-seleção: divide o evento em `max` partes seguidas (início, meio, fim…) e tira a melhor
 * candidata de cada parte, sem duas parecidas; os lugares que sobrarem vão para as melhores
 * do evento (as parecidas só se faltarem). Fica pela ordem do evento; a capa é a de melhor nota.
 */
export function preselect(photos: PhotoEntry[], scored: Map<string, Scored>, max: number): { chosen: string[]; cover: string | null } {
  const score = (p: PhotoEntry) => scored.get(p.id)?.score ?? 0
  const isCand = (p: PhotoEntry) => !!scored.get(p.id)?.candidate
  const ordered = [...photos].sort(byEventOrder)
  const chosen: PhotoEntry[] = []
  const similar = (p: PhotoEntry) => chosen.some((c) => hamming(c.analysis!.hash, p.analysis!.hash) <= LIMITS.similarBits)
  const n = ordered.length
  for (let k = 0; k < max && n; k++) {
    const seg = ordered.slice(Math.floor((k * n) / max), Math.floor(((k + 1) * n) / max)).filter((p) => isCand(p) && !similar(p))
    const best = seg.sort((a, b) => score(b) - score(a))[0]
    if (best) chosen.push(best)
  }
  const ranked = photos.filter(isCand).sort((a, b) => score(b) - score(a))
  for (const p of ranked) if (chosen.length < max && !chosen.includes(p) && !similar(p)) chosen.push(p)
  for (const p of ranked) if (chosen.length < max && !chosen.includes(p)) chosen.push(p)
  const cover = [...chosen].sort((a, b) => score(b) - score(a))[0]?.id ?? null
  return { chosen: chosen.sort(byEventOrder).map((p) => p.id), cover }
}
