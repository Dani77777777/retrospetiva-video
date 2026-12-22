// Tipos dos destaques da época (JSON devolvido pelo RPC ranking_season_retrospective).
// Copiados de desbravadores-abrantes/utils/ranking-seasons.ts: se o site mudar o
// formato, atualizar aqui. Todos os campos são opcionais porque clubes com versões
// mais antigas do site podem não ter alguns.

export type HighlightPerson = {
  user_id: string
  name: string | null
  avatar_url: string | null
  role?: string | null
  section?: string | null
}

export type HighlightTopEntry = HighlightPerson & {
  season_xp: number
  /** Gold da época (todo o Gold que entrou e saiu na época). */
  gold: number
  /** Saldo de Gold no fim (só nos destaques gerados depois do Gold da época). */
  balance?: number
  score: number
  rank: number
}

export type HighlightGame = {
  game_id: string
  label: string
  kind: 'solo' | 'live'
  plays: number
  players: number
  top: HighlightPerson & { count: number }
}

export type HighlightFamily = {
  family_id: string
  name: string
  average: number
  total: number
  members_count: number
  members: (HighlightPerson & { score: number })[]
}

export type SeasonHighlights = {
  generated_at?: string
  period?: { start: string | null; end: string }
  members_count?: number
  top?: HighlightTopEntry[]
  best_by_section?: (HighlightPerson & { section: string; score: number; season_xp: number })[]
  games?: HighlightGame[]
  most_plays?: (HighlightPerson & { count: number }) | null
  total_plays?: number
  daily_streak?: (HighlightPerson & { days: number; from: string; to: string }) | null
  weekly_questions?: (HighlightPerson & { count: number; questions: number }) | null
  family?: HighlightFamily | null
  families?: HighlightFamily[]
  attendance?: (HighlightPerson & { count: number }) | null
  vanaarca_best?: (HighlightPerson & { score: number }) | null
  vanaquest_streak?: (HighlightPerson & { streak: number }) | null
  club?: {
    members?: number
    xp_earned?: number
    gold_earned?: number
    plays?: number
    purchases?: number
    items?: number
    attendances?: number
    events?: number
  }
}

/** Resposta do RPC ranking_season_retrospective. */
export type Retro = {
  year: number
  closed: boolean
  started_at: string | null
  ended_at: string
  highlights: SeasonHighlights
}

export const SECTION_LABELS: Record<string, string> = {
  rebentos: 'Rebentos',
  ticoes: 'Tições',
  exploradores: 'Exploradores',
  companheiros: 'Companheiros',
  embaixadores: 'Embaixadores',
  lideres: 'Líderes',
}

/** Mínimo de partidas de quem jogou mais para o jogo ter destaque (igual ao site). */
export const MIN_GAME_AWARD_PLAYS = 5

/** "Ana Silva Costa" → "Ana Costa" (primeiro e último nome, como no site). */
export function shortName(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'Membro'
  if (parts.length === 1) return parts[0]
  return `${parts[0]} ${parts[parts.length - 1]}`
}

/** Só o primeiro nome. */
export function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] || 'Membro'
}

/** Todas as pessoas que aparecem nos destaques (para descarregar as fotos antes). */
export function peopleInHighlights(h: SeasonHighlights): HighlightPerson[] {
  const out: HighlightPerson[] = []
  const add = (p: HighlightPerson | null | undefined) => { if (p && p.user_id) out.push(p) }
  for (const e of h.top ?? []) add(e)
  for (const e of h.best_by_section ?? []) add(e)
  for (const g of h.games ?? []) add(g.top)
  add(h.most_plays)
  add(h.daily_streak)
  add(h.weekly_questions)
  add(h.attendance)
  add(h.vanaarca_best)
  add(h.vanaquest_streak)
  for (const f of [h.family, ...(h.families ?? [])]) for (const m of f?.members ?? []) add(m)
  return out
}

/** URLs únicos das fotos (só http/https). */
export function avatarUrls(h: SeasonHighlights): string[] {
  const set = new Set<string>()
  for (const p of peopleInHighlights(h)) {
    if (p.avatar_url && /^https?:\/\//i.test(p.avatar_url)) set.add(p.avatar_url)
  }
  return [...set]
}
