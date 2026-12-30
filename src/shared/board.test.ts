import { describe, expect, it } from 'vitest'
import { boardMedia, boardOfYear, titleFor, type BoardProfile, type Mandate } from './board'

const prof = (id: string, name: string): BoardProfile => ({ id, full_name: name, avatar_url: `https://x/${id}.jpg` })
const man = (id: string, profile_id: string | null, person_name: string, title: string, starts_on: string, ends_on: string | null = null): Mandate =>
  ({ id, profile_id, person_name, title, starts_on, ends_on })
const A = prof('a', 'Ana Marques'), B = prof('b', 'Bruno Dias'), C = prof('c', 'Carla Reis')

describe('boardOfYear', () => {
  it('ordena pelas funções e junta a foto do perfil', () => {
    const r = boardOfYear([
      man('1', 'c', 'Carla Reis', 'Secretário', '2026-01-01'),
      man('2', 'b', 'Bruno Dias', 'Vice-Diretor', '2025-01-01'),
      man('3', 'a', 'Ana Marques', 'Diretor', '2026-01-01'),
    ], [A, B, C], [], 2026)
    expect(r.map((p) => [p.user_id, p.title])).toEqual([['a', 'Diretor'], ['b', 'Vice-Diretor'], ['c', 'Secretário']])
    expect(r[0].avatar_url).toBe('https://x/a.jpg')
  })
  it('só conta os mandatos do ano, mesmo de quem já não é coordenador', () => {
    const list = [
      man('1', 'a', 'Ana Marques', 'Diretor', '2024-01-01', '2025-12-31'),
      man('2', 'b', 'Bruno Dias', 'Diretor', '2026-01-01', '2026-12-31'),
      man('3', 'c', 'Carla Reis', 'Diretor', '2027-01-01'),
    ]
    expect(boardOfYear(list, [C], [A, B], 2026).map((p) => p.user_id)).toEqual(['b'])
    expect(boardOfYear(list, [C], [A, B], 2025).map((p) => p.user_id)).toEqual(['a'])
  })
  it('quem mudou de função aparece uma vez, com a mais recente', () => {
    const r = boardOfYear([
      man('1', 'a', 'Ana Marques', 'Secretário', '2026-01-01', '2026-05-31'),
      man('2', 'a', 'Ana Marques', 'Diretor', '2026-06-01'),
    ], [A], [], 2026)
    expect(r.map((p) => p.title)).toEqual(['Diretor'])
  })
  it('junta os coordenadores sem mandato registado e quem não tem conta', () => {
    const r = boardOfYear([man('1', null, 'Rui Sá', 'Tesoureiro', '2026-01-01'), man('2', 'a', 'Ana Marques', 'Diretor', '2026-01-01')], [A, B], [], 2026)
    expect(r.map((p) => [p.name, p.title, !!p.avatar_url])).toEqual([['Ana Marques', 'Diretor', true], ['Rui Sá', 'Tesoureiro', false], ['Bruno Dias', null, true]])
  })
  it('sem mandatos nesse ano ficam os coordenadores', () => {
    expect(boardOfYear([], [B, A], [], 2026).map((p) => p.user_id)).toEqual(['a', 'b'])
    expect(boardOfYear([man('1', 'a', 'Ana Marques', 'Diretor', '2027-01-01')], [A], [], 2026).map((p) => p.user_id)).toEqual(['a'])
  })
})

describe('função no feminino', () => {
  const f = (p: BoardProfile): BoardProfile => ({ ...p, gender: 'f' })
  it('passa ao feminino pelo sexo do perfil, sem mudar a ordem', () => {
    const r = boardOfYear([
      man('1', 'c', 'Carla Reis', 'Vice-Diretor', '2026-01-01'),
      man('2', 'a', 'Ana Marques', 'Tesoureiro', '2026-01-01'),
      man('3', 'b', 'Bruno Dias', 'Diretor', '2026-01-01'),
    ], [f(C), { ...B, gender: 'm' }], [f(A)], 2026)
    expect(r.map((p) => [p.user_id, p.title])).toEqual([['b', 'Diretor'], ['c', 'Vice-Diretora'], ['a', 'Tesoureira']])
  })
  it('sem sexo indicado, ou com texto livre, fica como está no site', () => {
    expect(titleFor('Vice-Diretor', null)).toBe('Vice-Diretor')
    expect(titleFor('Vice-Diretor', 'm')).toBe('Vice-Diretor')
    expect(titleFor('Secretário', 'f')).toBe('Secretária')
    expect(titleFor('Capelã', 'f')).toBe('Capelã')
  })
})

describe('boardMedia', () => {
  const people = boardOfYear([], [A, B, C], [], 2026)
  const photo = { src: 'x', aspect: 1.5 }
  it('conta as pessoas e a foto', () => {
    expect(boardMedia(null)).toEqual({ people: 0, photo: false })
    expect(boardMedia({ people, photo })).toEqual({ people: 3, photo: true })
    expect(boardMedia({ people, photo, onlyPhoto: true })).toEqual({ people: 0, photo: true })
    expect(boardMedia({ people, photo: null, onlyPhoto: true })).toEqual({ people: 3, photo: false })
  })
})
