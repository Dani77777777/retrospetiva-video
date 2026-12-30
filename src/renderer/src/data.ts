import type { SupabaseClient } from '@supabase/supabase-js'
import { boardOfYear, type BoardPerson, type BoardProfile, type Mandate } from '../../shared/board'
import { avatarUrls, type Retro } from '../../shared/highlights'
import { errorMessage, isNetworkError, OFFLINE_MSG } from './errors'
import { photosToDataUrls } from './photos'
import type { ClubEvent } from '../../shared/photos/types'

export type Season = { year: number; closed: boolean }

/** Erros do Supabase/PostgREST em português (função ou tabela que não existe, etc.). */
function friendly(err: { message?: string; code?: string } | null, what: string): string {
  const msg = errorMessage(err?.message ?? err)
  if (isNetworkError(msg)) return OFFLINE_MSG
  if (err?.code === 'PGRST202' || err?.code === '42883' || err?.code === 'PGRST205' || err?.code === '42P01' || /could not find|does not exist/i.test(msg)) {
    return `Este clube ainda não tem as épocas do ranking na base de dados (${what}). É preciso correr a migração supabase-migration-ranking-seasons.sql no Supabase do clube.`
  }
  return msg
}

/** Épocas: a aberta (ranking_season_settings) + as fechadas (ranking_seasons), da mais recente para a mais antiga. */
export async function loadSeasons(sb: SupabaseClient): Promise<Season[]> {
  const [settings, closed] = await Promise.all([
    sb.from('ranking_season_settings').select('current_year').eq('id', 1).maybeSingle(),
    sb.from('ranking_seasons').select('year').order('year', { ascending: false }),
  ])
  if (settings.error) throw new Error(friendly(settings.error, 'ranking_season_settings'))
  if (closed.error) throw new Error(friendly(closed.error, 'ranking_seasons'))
  const list: Season[] = []
  const current = (settings.data as { current_year?: number } | null)?.current_year
  if (typeof current === 'number') list.push({ year: current, closed: false })
  for (const r of (closed.data as { year: number }[]) ?? []) {
    if (!list.some((s) => s.year === r.year)) list.push({ year: r.year, closed: true })
  }
  return list.sort((a, b) => b.year - a.year)
}

/** Por omissão: a última época fechada; se ainda não houver nenhuma, a aberta. */
export function defaultSeason(list: Season[]): number | null {
  return list.find((s) => s.closed)?.year ?? list[0]?.year ?? null
}

export async function loadRetro(sb: SupabaseClient, year: number): Promise<Retro> {
  const { data, error } = await sb.rpc('ranking_season_retrospective', { p_year: year })
  if (error) throw new Error(friendly(error, 'ranking_season_retrospective'))
  const r = data as Retro | null
  if (!r || typeof r !== 'object') throw new Error('O servidor não devolveu dados para esta época.')
  return { ...r, highlights: r.highlights && typeof r.highlights === 'object' ? r.highlights : {} }
}

/** Fotos de perfil de todas as pessoas dos destaques, em data URL (url → dataUrl). */
export async function loadPhotos(r: Retro): Promise<Record<string, string>> {
  const urls = avatarUrls(r.highlights)
  if (urls.length === 0) return {}
  return photosToDataUrls(urls)
}

/**
 * Direção do clube no ano: os mandatos registados no site (club_mandates: Diretor,
 * Vice-Diretor…, no feminino para as mulheres) com a foto de perfil de cada um. Os clubes sem essa tabela, ou sem mandatos
 * registados, ficam com os coordenadores.
 */
export async function loadBoard(sb: SupabaseClient, year: number): Promise<BoardPerson[]> {
  const cols = 'id, full_name, avatar_url'
  const [m, c] = await Promise.all([
    sb.from('club_mandates').select('id, profile_id, person_name, title, starts_on, ends_on'),
    sb.from('profiles').select(cols).eq('role', 'coordenador'),
  ])
  if (c.error) throw new Error(friendly(c.error, 'profiles'))
  if (m.error && isNetworkError(errorMessage(m.error))) throw new Error(OFFLINE_MSG)
  const mandates = m.error ? [] : ((m.data as Mandate[]) ?? [])
  const coordinators = (c.data as BoardProfile[]) ?? []
  // Quem teve um mandato mas já não é coordenador.
  const known = new Set(coordinators.map((p) => p.id))
  const others = [...new Set(mandates.map((x) => x.profile_id).filter((id): id is string => !!id && !known.has(id)))]
  let profiles: BoardProfile[] = []
  if (others.length) {
    const r = await sb.from('profiles').select(cols).in('id', others)
    if (r.error) throw new Error(friendly(r.error, 'profiles'))
    profiles = (r.data as BoardProfile[]) ?? []
  }
  // O sexo vai à parte: um clube cujo site ainda não tenha essa coluna fica com a função tal como está.
  const people = [...coordinators, ...profiles]
  const g = await sb.from('profiles').select('id, gender').in('id', people.map((p) => p.id))
  if (g.error && isNetworkError(errorMessage(g.error))) throw new Error(OFFLINE_MSG)
  const gender = new Map(((g.data as { id: string; gender: string | null }[] | null) ?? []).map((x) => [x.id, x.gender]))
  const withGender = (p: BoardProfile): BoardProfile => ({ ...p, gender: gender.get(p.id) ?? null })
  return boardOfYear(mandates, coordinators.map(withGender), profiles.map(withGender), year)
}

/**
 * Eventos da época (tabela public.events do site), por ordem do calendário.
 * A coordenação vê todos (política "View relevant events").
 */
export async function loadEvents(sb: SupabaseClient, r: Pick<Retro, 'year' | 'started_at' | 'ended_at'>): Promise<ClubEvent[]> {
  const from = r.started_at ?? `${r.year}-01-01T00:00:00Z`
  const { data, error } = await sb
    .from('events')
    .select('id, title, location, start_at, end_at')
    .gte('start_at', from)
    .lt('start_at', r.ended_at)
    .order('start_at', { ascending: true })
  if (error) throw new Error(friendly(error, 'events'))
  return ((data as { id: string; title: string; location: string | null; start_at: string; end_at: string | null }[]) ?? []).map((e) => ({
    id: e.id, title: e.title, location: e.location, start: e.start_at, end: e.end_at,
  }))
}
