// A direção do clube na época (cena "Direção do clube"): quem vem do site e a foto de grupo.
// Lógica pura, testada em board.test.ts.

import type { HighlightPerson } from './highlights'

/** Uma pessoa da direção, com a função do mandato ("Diretor", "Secretário"…) se estiver registada. */
export type BoardPerson = HighlightPerson & { title: string | null }

export type Board = {
  /** Pessoas a mostrar, pela ordem das funções. */
  people: BoardPerson[]
  /** Foto de grupo já preparada (servida pela app em 127.0.0.1), ou null. */
  photo: { src: string; /** largura / altura */ aspect: number } | null
  /** Com foto de grupo: não mostrar antes as fotos do site, uma a uma. */
  onlyPhoto?: boolean
}

/** Linha da tabela club_mandates do site (datas "AAAA-MM-DD"; ends_on vazio = ainda em funções). */
export type Mandate = {
  id: string
  profile_id: string | null
  person_name: string
  title: string
  starts_on: string
  ends_on: string | null
}
/** gender: 'm' ou 'f'; vazio quando a pessoa ainda não o indicou (ou o site do clube não o guarda). */
export type BoardProfile = { id: string; full_name: string | null; avatar_url: string | null; gender?: string | null }

/** Ordem das funções, como nas assinaturas do site (lib/cofre-mandates.ts). As outras vão a seguir. */
const TITLES = ['Diretor', 'Vice-Diretor', 'Secretário', 'Tesoureiro']
const rank = (title: string | null) => {
  if (title === null) return TITLES.length + 1
  const i = TITLES.indexOf(title)
  return i === -1 ? TITLES.length : i
}

/** O site guarda as funções da lista no masculino; aqui passam ao feminino só para mostrar. */
const FEMININE: Record<string, string> = {
  'Diretor': 'Diretora', 'Vice-Diretor': 'Vice-Diretora', 'Secretário': 'Secretária', 'Tesoureiro': 'Tesoureira',
}
/** A função no género da pessoa. Sem sexo indicado, ou numa função de texto livre, fica como está no site. */
export const titleFor = (title: string, gender: string | null | undefined) =>
  gender === 'f' ? FEMININE[title] ?? title : title

/**
 * Quem esteve na direção no ano: os mandatos que apanham algum dia do ano (de cada pessoa, a
 * função mais recente) e os coordenadores que ainda não têm nenhum mandato registado. Se isso
 * não der ninguém, todos os coordenadores atuais.
 */
export function boardOfYear(mandates: Mandate[], coordinators: BoardProfile[], profiles: BoardProfile[], year: number): BoardPerson[] {
  const byId = new Map([...profiles, ...coordinators].map((p) => [p.id, p]))
  const latest = new Map<string, Mandate>()
  for (const m of mandates) {
    if (m.starts_on > `${year}-12-31` || (m.ends_on !== null && m.ends_on < `${year}-01-01`)) continue
    const key = m.profile_id ?? m.person_name.trim().toLowerCase()
    const prev = latest.get(key)
    if (!prev || m.starts_on > prev.starts_on) latest.set(key, m)
  }
  const out: BoardPerson[] = [...latest].map(([key, m]) => {
    const p = m.profile_id ? byId.get(m.profile_id) : undefined
    return { user_id: key, name: m.person_name, avatar_url: p?.avatar_url ?? null, title: m.title.trim() }
  })
  const registered = new Set(mandates.map((m) => m.profile_id))
  const asPerson = (p: BoardProfile): BoardPerson => ({ user_id: p.id, name: p.full_name, avatar_url: p.avatar_url, title: null })
  out.push(...coordinators.filter((c) => !registered.has(c.id)).map(asPerson))
  if (!out.length) out.push(...coordinators.map(asPerson))
  // Ordena pela função como está no site e só depois a passa ao feminino.
  return out
    .sort((a, b) => rank(a.title) - rank(b.title) || (a.name ?? '').localeCompare(b.name ?? '', 'pt'))
    .map((p) => (p.title === null ? p : { ...p, title: titleFor(p.title, byId.get(p.user_id)?.gender) }))
}

/** O que a cena leva: quantas pessoas mostra uma a uma, e se tem foto de grupo. */
export type BoardMedia = { people: number; photo: boolean }
export function boardMedia(b: Board | null | undefined): BoardMedia {
  const photo = !!b?.photo
  return { people: photo && b?.onlyPhoto ? 0 : b?.people.length ?? 0, photo }
}
