import { describe, expect, it } from 'vitest'
import { DEMO_HIGHLIGHTS } from './demo'
import { familiesToShow, gameChampions, playedGames, records, scenesWithData, sectionChampions } from './scenes'
import { avatarUrls } from './highlights'

describe('scenesWithData', () => {
  it('com dados completos mostra as 8 cenas, por ordem', () => {
    expect(scenesWithData(DEMO_HIGHLIGHTS)).toEqual(['abertura', 'numeros', 'jogos', 'recordes', 'classes', 'familias', 'podio', 'fecho'])
  })

  it('JSON vazio (clube com versão antiga): só abertura e fecho', () => {
    expect(scenesWithData({})).toEqual(['abertura', 'fecho'])
  })

  it('campos a null ou a zero não contam', () => {
    expect(
      scenesWithData({
        club: { members: 0, xp_earned: 0 },
        games: [{ game_id: 'x', label: 'X', kind: 'solo', plays: 0, players: 0, top: { user_id: 'a', name: 'A', avatar_url: null, count: 0 } }],
        daily_streak: null,
        vanaquest_streak: { user_id: 'a', name: 'A', avatar_url: null, streak: 1 },
        best_by_section: [{ user_id: 'a', name: 'A', avatar_url: null, section: 'desconhecida', score: 1, season_xp: 1 }],
        family: null,
        families: [],
        top: [],
      }),
    ).toEqual(['abertura', 'fecho'])
  })
})

describe('jogos', () => {
  it('ordena do mais jogado para o menos jogado', () => {
    expect(playedGames(DEMO_HIGHLIGHTS).map((g) => g.game_id)).toEqual(['vantur', 'vana-trilha', 'vana-quest', 'vana-arca', 'vana-camp'])
  })
  it('só dá destaque a quem tem 5 ou mais partidas (como o site)', () => {
    expect(gameChampions(DEMO_HIGHLIGHTS).map((g) => g.game_id)).not.toContain('vana-camp')
  })
})

describe('classes', () => {
  it('os Líderes entram quando há algum e não aparecem quando não há', () => {
    expect(sectionChampions(DEMO_HIGHLIGHTS).map((s) => s.section)).toContain('lideres')
    const sem = { ...DEMO_HIGHLIGHTS, best_by_section: DEMO_HIGHLIGHTS.best_by_section!.filter((s) => s.section !== 'lideres') }
    expect(sectionChampions(sem)).toHaveLength(5)
  })
})

describe('recordes e famílias', () => {
  it('recordes pela ordem do pedido', () => {
    expect(records(DEMO_HIGHLIGHTS)).toEqual(['daily_streak', 'weekly_questions', 'vanaarca_best', 'vanaquest_streak', 'attendance'])
  })
  it('a família vencedora não aparece repetida', () => {
    expect(familiesToShow(DEMO_HIGHLIGHTS).map((f) => f.family_id)).toEqual(['f1', 'f2', 'f3'])
  })
})

describe('avatarUrls', () => {
  it('junta as fotos sem repetir e ignora as que não são http', () => {
    const h = {
      top: [
        { user_id: 'a', name: 'A', avatar_url: 'https://x/a.png', season_xp: 1, gold: 1, score: 1, rank: 1 },
        { user_id: 'b', name: 'B', avatar_url: 'javascript:alert(1)', season_xp: 1, gold: 1, score: 1, rank: 2 },
      ],
      most_plays: { user_id: 'a', name: 'A', avatar_url: 'https://x/a.png', count: 3 },
    }
    expect(avatarUrls(h)).toEqual(['https://x/a.png'])
  })
})
