// Dados de exemplo (inventados) para testar o vídeo sem entrar numa conta.
// Só aparecem em desenvolvimento ou com a app aberta com --demo.

import type { BoardPerson } from './board'
import type { HighlightPerson, Retro, SeasonHighlights } from './highlights'
import type { ClubEvent } from './photos/types'

const p = (id: number, name: string, section: string, role = 'desbravador'): HighlightPerson => ({
  user_id: `demo-${id}`, name, avatar_url: null, role, section,
})

const ana = p(1, 'Ana Sofia Marques', 'exploradores')
const tiago = p(2, 'Tiago Ferreira Lopes', 'companheiros')
const beatriz = p(3, 'Beatriz Almeida Costa', 'ticoes')
const rui = p(4, 'Rui Pedro Santos', 'embaixadores', 'dirigente')
const marta = p(5, 'Marta Ribeiro', 'rebentos')
const joao = p(6, 'João Carvalho Nunes', 'exploradores')
const ines = p(7, 'Inês Gomes Pereira', 'companheiros')
const duarte = p(8, 'Duarte Silva', 'ticoes')
const leonor = p(9, 'Leonor Martins Rocha', 'rebentos')
const vasco = p(10, 'Vasco Oliveira', 'embaixadores')
const filipa = p(12, 'Filipa Duarte Reis', 'lideres')

const top = [ana, rui, beatriz, tiago, joao, ines, marta, duarte, leonor, vasco].map((x, i) => ({
  ...x, season_xp: 9200 - i * 640, gold: 2100 - i * 150, score: 11300 - i * 790, rank: i + 1,
}))

export const DEMO_HIGHLIGHTS: SeasonHighlights = {
  members_count: 38,
  top,
  best_by_section: [
    { ...marta, section: 'rebentos', score: 6120, season_xp: 5000 },
    { ...beatriz, section: 'ticoes', score: 9720, season_xp: 7920 },
    { ...ana, section: 'exploradores', score: 11300, season_xp: 9200 },
    { ...tiago, section: 'companheiros', score: 10510, season_xp: 8560 },
    { ...vasco, section: 'embaixadores', score: 4190, season_xp: 3440 },
    { ...filipa, section: 'lideres', score: 3980, season_xp: 3300 },
  ],
  games: [
    { game_id: 'vantur', label: 'VANTUR', kind: 'solo', plays: 1840, players: 31, top: { ...tiago, count: 212 } },
    { game_id: 'vana-quest', label: 'VanaQuest', kind: 'live', plays: 640, players: 35, top: { ...ana, count: 48 } },
    { game_id: 'vana-trilha', label: 'VanaTrilha', kind: 'solo', plays: 930, players: 22, top: { ...ines, count: 160 } },
    { game_id: 'vana-arca', label: 'VanaArca', kind: 'solo', plays: 410, players: 18, top: { ...duarte, count: 77 } },
    { game_id: 'vana-camp', label: 'VanaCamp', kind: 'live', plays: 3, players: 3, top: { ...joao, count: 1 } },
  ],
  most_plays: { ...tiago, count: 402 },
  total_plays: 3823,
  daily_streak: { ...ines, days: 63, from: '2026-03-02', to: '2026-05-03' },
  weekly_questions: { ...beatriz, count: 44, questions: 48 },
  vanaarca_best: { ...duarte, score: 2840 },
  vanaquest_streak: { ...ana, streak: 17 },
  attendance: { ...rui, count: 41 },
  family: {
    family_id: 'f1', name: 'Família Marques', average: 8420.5, total: 25261, members_count: 3,
    members: [{ ...ana, score: 11300 }, { ...leonor, score: 4770 }, { ...p(11, 'Carlos Marques', 'embaixadores', 'dirigente'), score: 9191 }],
  },
  families: [
    { family_id: 'f1', name: 'Família Marques', average: 8420.5, total: 25261, members_count: 3, members: [] },
    { family_id: 'f2', name: 'Família Ferreira', average: 7310, total: 14620, members_count: 2, members: [{ ...tiago, score: 10510 }, { ...duarte, score: 4110 }] },
    { family_id: 'f3', name: 'Família Gomes', average: 5980, total: 11960, members_count: 2, members: [{ ...ines, score: 7350 }, { ...marta, score: 4610 }] },
  ],
  club: { members: 38, xp_earned: 184520, gold_earned: 42315, plays: 3823, purchases: 57, items: 96, attendances: 812, events: 46 },
}

export function demoRetro(year: number, closed: boolean): Retro {
  return {
    year,
    closed,
    started_at: `${year}-01-01T00:00:00Z`,
    ended_at: closed ? `${year + 1}-01-01T00:00:00Z` : new Date().toISOString(),
    highlights: DEMO_HIGHLIGHTS,
  }
}

/** Direção inventada da época de exemplo. */
export const DEMO_BOARD: BoardPerson[] = [
  { ...p(21, 'Sofia Mendes Vieira', '', 'coordenador'), title: 'Diretora' },
  { ...p(22, 'Miguel Araújo', '', 'coordenador'), title: 'Vice-Diretor' },
  { ...p(23, 'Helena Pinto Cruz', '', 'coordenador'), title: 'Secretária' },
]

/** Eventos inventados da época de exemplo (incluem o "JA" de 14 de novembro). */
export function demoEvents(year: number): ClubEvent[] {
  const e = (id: string, title: string, location: string, start: string, end: string | null = null): ClubEvent =>
    ({ id: `demo-ev-${id}`, title, location, start: `${year}-${start}`, end: end ? `${year}-${end}` : null })
  return [
    e('abertura', 'Abertura do ano', 'Igreja de Abrantes', '01-17T15:00:00Z', '01-17T18:00:00Z'),
    e('investidura', 'Investidura', 'Igreja de Abrantes', '03-21T15:00:00Z', '03-21T18:00:00Z'),
    e('caminhada', 'Caminhada no Tejo', 'Parque Tejo', '05-09T08:30:00Z', '05-09T13:00:00Z'),
    e('acampamento', 'Acampamento de verão', 'Serra da Lousã', '07-30T08:00:00Z', '08-02T15:00:00Z'),
    e('ja', 'JA', 'Igreja', '11-14T16:00:00Z', '11-14T17:30:00Z'),
  ]
}
