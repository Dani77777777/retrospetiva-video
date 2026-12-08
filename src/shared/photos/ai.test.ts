import { describe, expect, it } from 'vitest'
import { combineScore, defaultModel, extractJson, looksLikeVisionModel, parseAiReply, parseCaption, usableModels } from './ai'
import { preselect, scoreEvent } from './score'
import type { PhotoEntry } from './types'

describe('parseAiReply', () => {
  it('aceita a resposta certa', () => {
    expect(parseAiReply('{"score": 8, "reason": "Grupo a rir, boa luz.", "flags": []}')).toEqual({ score: 8, reason: 'Grupo a rir, boa luz.', flags: [] })
  })
  it('aceita blocos ```json e texto à volta', () => {
    expect(parseAiReply('```json\n{"score":6,"reason":"ok","flags":["escura"]}\n```')?.score).toBe(6)
    expect(parseAiReply('Aqui está: {"score":"7","reason":"Bom momento","flags":[]} Obrigado')?.score).toBe(7)
  })
  it('tira flags desconhecidas e repetidas', () => {
    expect(parseAiReply('{"score":5,"reason":"x","flags":["tremida","inventada","tremida"]}')?.flags).toEqual(['tremida'])
  })
  it('recusa respostas inválidas', () => {
    expect(parseAiReply('não sei')).toBeNull()
    expect(parseAiReply('{"score": 11, "reason": "x", "flags": []}')).toBeNull()
    expect(parseAiReply('{"score": 0, "reason": "x", "flags": []}')).toBeNull()
    expect(parseAiReply('{"score": 7, "reason": "", "flags": []}')).toBeNull()
    expect(parseAiReply('{"score": "muito boa", "reason": "x", "flags": []}')).toBeNull()
    expect(parseAiReply('[1,2]')).toBeNull()
  })
  it('corta razões compridas', () => {
    expect(parseAiReply(JSON.stringify({ score: 5, reason: 'a'.repeat(400), flags: [] }))!.reason.length).toBeLessThanOrEqual(200)
  })
})

describe('parseCaption', () => {
  it('limpa aspas e espaços', () => {
    expect(parseCaption('{"caption": "  “Um dia cheio de alegria.”  "}')).toBe('Um dia cheio de alegria.')
  })
  it('corrige "em uma"/"em um" para português de Portugal', () => {
    expect(parseCaption('{"caption": "Jovens em uma reunião em um dia especial."}')).toBe('Jovens numa reunião num dia especial.')
    expect(parseCaption('{"caption": "Em uma noite fria."}')).toBe('Numa noite fria.')
  })
  it('recusa vazias ou compridas', () => {
    expect(parseCaption('{"caption": ""}')).toBeNull()
    expect(parseCaption(JSON.stringify({ caption: 'x'.repeat(200) }))).toBeNull()
    expect(parseCaption('olá')).toBeNull()
  })
})

describe('extractJson', () => {
  it('devolve null sem JSON', () => expect(extractJson('nada')).toBeNull())
})

describe('combineScore', () => {
  it('sem IA fica a nota do nível 1', () => expect(combineScore(6.4)).toBe(6.4))
  it('junta as duas (60 % IA)', () => expect(combineScore(5, 10)).toBe(8))
})

describe('modelos', () => {
  it('Ollama: reconhece modelos de visão pelo nome', () => {
    expect(looksLikeVisionModel('llava:7b')).toBe(true)
    expect(looksLikeVisionModel('gemma3:4b')).toBe(true)
    expect(looksLikeVisionModel('llama3.2-vision')).toBe(true)
    expect(looksLikeVisionModel('llama3.1:8b')).toBe(false)
  })
  it('filtra os modelos que não servem', () => {
    expect(usableModels('openai', ['gpt-6-mini', 'text-embedding-3-small', 'gpt-realtime', 'whisper-1', 'o5'])).toEqual(['gpt-6-mini', 'o5'])
    expect(usableModels('gemini', ['gemini-3-flash', 'gemini-embedding-001', 'gemini-3-flash-tts', 'imagen-4'])).toEqual(['gemini-3-flash'])
  })
  it('Claude: sugere o Opus atual', () => {
    expect(defaultModel('anthropic', ['claude-haiku-5-5', 'claude-opus-5-5', 'claude-sonnet-5-5'])).toBe('claude-opus-5-5')
  })
  it('Gemini/OpenAI: a flash/mini mais recente e estável', () => {
    expect(defaultModel('gemini', ['gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-4-pro', 'gemini-3.9-flash-preview-05'])).toBe('gemini-3.8-flash')
    expect(defaultModel('openai', ['gpt-5-mini', 'gpt-6-mini', 'gpt-6', 'gpt-6-nano'])).toBe('gpt-6-mini')
  })
})

describe('nota final com IA na pré-seleção', () => {
  const photo = (id: string, sharp: number, ai?: number, hash = id.padStart(16, '0')): PhotoEntry => ({
    id, path: id, name: `${id}.jpg`, size: 1, mtimeMs: 1, takenAt: '2026-11-14T10:00:00', dateSource: 'exif', eventId: 'e', suggestedEventId: null,
    analysis: { v: 2, mtimeMs: 1, sharp, mean: 0.47, dark: 0, bright: 0, hash, faces: 2, faceArea: 0.1, aspect: 1.5 },
    ...(ai ? { ai: { v: 1 as const, mtimeMs: 1, provider: 'ollama' as const, model: 'm', score: ai, reason: 'r', flags: [], at: '' } } : {}),
  })
  it('a IA pode mudar a melhor foto', () => {
    const list = [photo('a', 0.05), photo('b', 0.04, 10, 'ffffffffffffffff')]
    const before = scoreEvent([photo('a', 0.05), photo('b', 0.04, undefined, 'ffffffffffffffff')], 30)
    expect(before.get('a')!.score).toBeGreaterThan(before.get('b')!.score)
    const after = scoreEvent(list, 30)
    expect(after.get('b')!.ai).toBe(10)
    expect(after.get('b')!.score).toBeGreaterThan(after.get('a')!.score)
    expect(preselect(list, after, 1).chosen).toEqual(['b'])
  })
  it('ignora a avaliação de uma versão antiga do ficheiro', () => {
    const p = photo('a', 0.05, 2)
    p.mtimeMs = 2
    p.analysis!.mtimeMs = 2
    expect(scoreEvent([p], 30).get('a')!.ai).toBeNull()
  })
})
