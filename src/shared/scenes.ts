// As cenas do vídeo, por ordem, e quando cada uma tem dados para aparecer.
// Lógica pura (testada em scenes.test.ts). Uma cena sem dados nunca aparece,
// mesmo que o interruptor esteja ligado.

import type { BoardMedia } from './board'
import { MIN_GAME_AWARD_PLAYS, SECTION_LABELS, type SeasonHighlights } from './highlights'

export type SceneId = 'abertura' | 'numeros' | 'nossoano' | 'jogos' | 'recordes' | 'classes' | 'familias' | 'podio' | 'direcao' | 'fecho'

export const SCENES: { id: SceneId; label: string; hint: string }[] = [
  { id: 'abertura', label: 'Abertura', hint: 'Logo do clube e "Retrospetiva {ano}"' },
  { id: 'numeros', label: 'O clube em números', hint: 'Membros, XP, Gold, jogos, presenças e eventos' },
  { id: 'nossoano', label: 'O nosso ano', hint: 'As fotos dos eventos (escolhidas em "Fotos dos eventos")' },
  { id: 'jogos', label: 'Jogos', hint: 'O jogo mais jogado e quem mais jogou cada um' },
  { id: 'recordes', label: 'Recordes', hint: 'Sequências, Pergunta da Semana, VanaArca, VanaQuest e presenças' },
  { id: 'classes', label: 'Melhor de cada classe', hint: 'O melhor de cada classe, com a cor da classe' },
  { id: 'familias', label: 'Famílias', hint: 'A família vencedora e as seguintes' },
  { id: 'podio', label: 'Pódio', hint: '3.º, 2.º, suspense… e o 1.º lugar' },
  { id: 'direcao', label: 'Direção do clube', hint: 'A direção do ano: as fotos do site e a foto de grupo' },
  { id: 'fecho', label: 'Fecho', hint: 'Agradecimento, "Até à época {ano+1}" e o site do clube' },
]

const pos = (n: number | null | undefined) => typeof n === 'number' && n > 0

export function clubStats(h: SeasonHighlights): { key: string; label: string; value: number }[] {
  const c = h.club ?? {}
  return [
    { key: 'members', label: 'Membros no ranking', value: c.members ?? h.members_count ?? 0 },
    { key: 'xp', label: 'XP ganho', value: c.xp_earned ?? 0 },
    { key: 'gold', label: 'Gold ganho', value: c.gold_earned ?? 0 },
    { key: 'plays', label: 'Partidas jogadas', value: c.plays ?? h.total_plays ?? 0 },
    { key: 'attendances', label: 'Presenças', value: c.attendances ?? 0 },
    { key: 'events', label: 'Eventos', value: c.events ?? 0 },
  ].filter((s) => pos(s.value))
}

/** Jogos com partidas, do mais jogado para o menos jogado. */
export function playedGames(h: SeasonHighlights) {
  return (h.games ?? []).filter((g) => pos(g.plays)).sort((a, b) => b.plays - a.plays)
}

/** Jogos com destaque de "quem mais jogou" (mínimo de partidas, como no site). */
export function gameChampions(h: SeasonHighlights) {
  return playedGames(h).filter((g) => g.top && g.top.user_id && g.top.count >= MIN_GAME_AWARD_PLAYS)
}

export type RecordKey = 'daily_streak' | 'weekly_questions' | 'vanaarca_best' | 'vanaquest_streak' | 'attendance'

/** Recordes com dados, pela ordem do pedido. */
export function records(h: SeasonHighlights): RecordKey[] {
  const out: RecordKey[] = []
  if (h.daily_streak && h.daily_streak.days > 1) out.push('daily_streak')
  if (h.weekly_questions && pos(h.weekly_questions.count)) out.push('weekly_questions')
  if (h.vanaarca_best && pos(h.vanaarca_best.score)) out.push('vanaarca_best')
  if (h.vanaquest_streak && h.vanaquest_streak.streak > 1) out.push('vanaquest_streak')
  if (h.attendance && pos(h.attendance.count)) out.push('attendance')
  return out
}

export function sectionChampions(h: SeasonHighlights) {
  return (h.best_by_section ?? []).filter((s) => s && SECTION_LABELS[s.section])
}

/** Famílias a mostrar: a vencedora primeiro e depois as outras (sem repetir), só com membros. */
export function familiesToShow(h: SeasonHighlights) {
  const list = [...(h.family ? [h.family] : []), ...(h.families ?? [])]
  const seen = new Set<string>()
  return list.filter((f) => {
    if (!f || !f.family_id || seen.has(f.family_id) || !(f.members_count > 0)) return false
    seen.add(f.family_id)
    return true
  })
}

export function podium(h: SeasonHighlights) {
  return (h.top ?? []).slice(0, 3)
}

/**
 * O que cada evento leva na cena "O nosso ano": só o número de fotos, ou as fotos e a
 * duração (segundos) de cada trecho de vídeo.
 */
export type EventMedia = number | { photos: number; videos: number[] }
export const mediaOf = (m: EventMedia) => (typeof m === 'number' ? { photos: m, videos: [] as number[] } : m)
export const mediaCount = (m: EventMedia) => { const x = mediaOf(m); return x.photos + x.videos.length }

/** Cenas que têm dados para esta época (antes de aplicar os interruptores). */
/** `photosPerEvent`: o que foi escolhido em cada evento da cena "O nosso ano"; `board`: a direção do clube. */
export function scenesWithData(h: SeasonHighlights, photosPerEvent: EventMedia[] = [], board: BoardMedia | null = null): SceneId[] {
  const has: Record<SceneId, boolean> = {
    abertura: true,
    numeros: clubStats(h).length > 0,
    nossoano: photosPerEvent.some((n) => mediaCount(n) > 0),
    jogos: playedGames(h).length > 0,
    recordes: records(h).length > 0,
    classes: sectionChampions(h).length > 0,
    familias: familiesToShow(h).length > 0,
    podio: podium(h).length > 0,
    direcao: !!board && (board.people > 0 || board.photo),
    fecho: true,
  }
  return SCENES.map((s) => s.id).filter((id) => has[id])
}
