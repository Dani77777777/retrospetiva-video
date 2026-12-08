// Níveis 2 e 3 da seleção automática: a IA dá uma nota a cada foto candidata.
// Aqui ficam o pedido (o mesmo para todos os serviços), a validação da resposta e a forma
// de juntar a nota da IA à do nível 1. Lógica pura, testada em ai.test.ts.

export type AiProvider = 'ollama' | 'anthropic' | 'gemini' | 'openai'
export type CloudProvider = Exclude<AiProvider, 'ollama'>
export const CLOUD_PROVIDERS: CloudProvider[] = ['anthropic', 'gemini', 'openai']

export const PROVIDER_INFO: Record<AiProvider, { label: string; service: string; keyUrl?: string; keyHint?: string }> = {
  ollama: { label: 'Ollama (neste computador)', service: 'o Ollama, neste computador' },
  anthropic: { label: 'Claude (Anthropic)', service: 'a Anthropic (Claude)', keyUrl: 'https://platform.claude.com/settings/keys', keyHint: 'sk-ant-…' },
  gemini: { label: 'Gemini (Google)', service: 'a Google (Gemini)', keyUrl: 'https://aistudio.google.com/apikey', keyHint: 'AIza…' },
  openai: { label: 'ChatGPT (OpenAI)', service: 'a OpenAI (ChatGPT)', keyUrl: 'https://platform.openai.com/api-keys', keyHint: 'sk-…' },
}

export type AiErrorKind =
  | 'auth' // chave inválida ou sem permissão
  | 'quota' // conta sem saldo / créditos
  | 'rate' // limite de pedidos (429)
  | 'busy' // serviço sobrecarregado ou erro do servidor (5xx, 529)
  | 'offline' // Ollama desligado
  | 'network' // sem internet / demorou demasiado
  | 'model' // modelo não existe
  | 'invalid' // resposta sem o JSON pedido
  | 'refused' // o serviço recusou a foto
  | 'cancelled'
  | 'other'

/** Resultado de um pedido à IA, já seguro para a interface (sem chaves). */
export type AiResult<T> =
  | { ok: true; value: T; model: string }
  | { ok: false; kind: AiErrorKind; message: string; /** parar a avaliação toda */ fatal: boolean }

/** Lista de modelos de um serviço na nuvem (também serve para testar a chave). */
export type AiModels = { ok: true; models: string[]; suggested: string | null } | { ok: false; kind: AiErrorKind; message: string }

/** Escolhas da IA guardadas neste computador. */
export type AiConfig = {
  level: 'basico' | 'local' | 'nuvem'
  cloud: CloudProvider
  /** Modelo escolhido em cada serviço. */
  models: Partial<Record<AiProvider, string>>
}
export const DEFAULT_AI_CONFIG: AiConfig = { level: 'basico', cloud: 'anthropic', models: {} }

/** Problemas que a IA pode apontar numa foto. */
export const AI_FLAGS = ['tremida', 'escura', 'queimada', 'olhos-fechados', 'cara-cortada', 'sem-pessoas', 'confusa'] as const
export type AiFlag = (typeof AI_FLAGS)[number]
export const AI_FLAG_LABELS: Record<AiFlag, string> = {
  tremida: 'tremida',
  escura: 'escura',
  queimada: 'queimada',
  'olhos-fechados': 'olhos fechados',
  'cara-cortada': 'cara cortada',
  'sem-pessoas': 'sem pessoas',
  confusa: 'confusa',
}

/** Avaliação da IA guardada na foto (só no computador, no ficheiro das marcações). */
export type PhotoAi = {
  v: 1
  /** mtime do ficheiro avaliado (se mudar, a avaliação deixa de contar). */
  mtimeMs: number
  provider: AiProvider
  model: string
  /** 1..10 */
  score: number
  /** Razão curta, em português. */
  reason: string
  flags: AiFlag[]
  /** ISO */
  at: string
}

export type AiReply = { score: number; reason: string; flags: AiFlag[] }

/** Esquema JSON da resposta (saída estruturada nos serviços que a suportam). */
export const AI_SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'integer', description: 'Nota de 1 a 10' },
    reason: { type: 'string', description: 'Razão curta, em português de Portugal' },
    flags: { type: 'array', items: { type: 'string', enum: [...AI_FLAGS] } },
  },
  required: ['score', 'reason', 'flags'],
  additionalProperties: false,
} as const

export const CAPTION_SCHEMA = {
  type: 'object',
  properties: { caption: { type: 'string', description: 'Frase curta sobre o evento' } },
  required: ['caption'],
  additionalProperties: false,
} as const

export const SCORE_SYSTEM = `És o editor de um vídeo de retrospetiva do ano de um clube de Desbravadores (um clube de jovens). Recebes UMA foto de um evento do clube e dás-lhe uma nota de 1 a 10: quanto merece entrar no vídeo.

Valoriza: um momento com vida (ação, alegria, emoção, convívio), pessoas bem visíveis com as caras à vista, boa composição, foto nítida e bem exposta, algo que conte a história do evento.
Desvaloriza: foto tremida ou desfocada, muito escura ou queimada, olhos fechados, caras cortadas, foto sem pessoas e sem interesse, confusa ou de costas, capturas de ecrã e documentos.

Regras:
- Responde só com JSON: {"score": inteiro de 1 a 10, "reason": "frase curta em português de Portugal (no máximo 20 palavras)", "flags": [lista dos problemas]}.
- "flags" só pode ter: ${AI_FLAGS.join(', ')}. Lista vazia se não houver problemas.
- Não identifiques nem descrevas pessoas pelo nome, idade ou aparência física; fala só da foto.`

export function scorePrompt(event: { title: string; date?: string | null }): string {
  return `Evento: ${event.title}${event.date ? ` (${event.date})` : ''}. Avalia esta foto.`
}

export const CAPTION_SYSTEM = `Escreves frases curtas para um vídeo de retrospetiva do ano de um clube de Desbravadores (jovens). Recebes algumas fotos de um evento e o nome do evento, e escreves UMA frase para aparecer no ecrã antes das fotos.

Regras:
- Português de Portugal ("a cantar", não "cantando"; "numa", não "em uma"), tom caloroso e simples, no máximo 12 palavras.
- Sem nomes de pessoas, sem emojis, sem hashtags, sem aspas.
- Não expliques nem adivinhes o significado de siglas ou do nome do evento (ex.: não digas o que quer dizer "JA"); fala do que se vê nas fotos e do ambiente.
- Responde só com JSON: {"caption": "a frase"}.`

export function captionPrompt(event: { title: string; date?: string | null; location?: string | null }): string {
  return `Evento: ${event.title}${event.date ? `, ${event.date}` : ''}${event.location ? `, ${event.location}` : ''}. Escreve a frase.`
}

/** Tira o JSON do texto da resposta (aceita blocos ```json e texto à volta). */
export function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try { return JSON.parse(t) } catch { /* procura o primeiro objeto */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  try { return JSON.parse(t.slice(a, b + 1)) } catch { return null }
}

/** Valida a resposta da IA. null = inválida (pede-se outra vez; à segunda ignora-se a foto). */
export function parseAiReply(text: string): AiReply | null {
  const o = extractJson(text) as Record<string, unknown> | null
  if (!o || typeof o !== 'object') return null
  const score = typeof o.score === 'string' ? Number(o.score) : o.score
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 1 || score > 10) return null
  const reason = typeof o.reason === 'string' ? o.reason.replace(/\s+/g, ' ').trim() : ''
  if (!reason) return null
  const flags = Array.isArray(o.flags) ? o.flags.filter((f): f is AiFlag => (AI_FLAGS as readonly unknown[]).includes(f)) : []
  return { score: Math.round(score * 10) / 10, reason: reason.length > 200 ? reason.slice(0, 197) + '…' : reason, flags: [...new Set(flags)] }
}

/** Valida a frase sugerida. null = inválida. */
export function parseCaption(text: string): string | null {
  const o = extractJson(text) as Record<string, unknown> | null
  const c = o && typeof o.caption === 'string' ? o.caption : null
  if (!c) return null
  const clean = c.replace(/\s+/g, ' ').trim().replace(/^["'“”«»]+|["'“”«»]+$/g, '').trim()
  if (!clean || clean.length > 140) return null
  // Os modelos pequenos escrevem muitas vezes à brasileira: corrige o que é seguro corrigir.
  return clean.replace(/\b([Ee])m uma\b/g, (_m, e: string) => (e === 'E' ? 'Numa' : 'numa')).replace(/\b([Ee])m um\b/g, (_m, e: string) => (e === 'E' ? 'Num' : 'num'))
}

/** Peso da IA na nota final (o resto é a nota do nível 1). */
export const AI_WEIGHT = 0.6

/** A avaliação da IA ainda vale para esta versão do ficheiro? */
export const aiValid = (p: { mtimeMs: number; ai?: PhotoAi }) => !!p.ai && p.ai.mtimeMs === p.mtimeMs

/** Nota final 0..10: junta a do nível 1 com a da IA (se houver). */
export function combineScore(level1: number, ai?: number | null): number {
  if (ai == null) return level1
  return Math.round(((1 - AI_WEIGHT) * level1 + AI_WEIGHT * ai) * 10) / 10
}

// ── Modelos ────────────────────────────────────────────────────────────────

/** Modelos de visão do Ollama pelo nome (para versões antigas sem "capabilities"). */
const OLLAMA_VISION = /llava|bakllava|moondream|vision|-vl\b|vl:|qwen2\.5vl|qwen3-vl|minicpm-v|gemma3|gemma4|llama4|mistral-small3|granite3\.2-vision/i
export const looksLikeVisionModel = (name: string) => OLLAMA_VISION.test(name)

/** Filtra a lista de modelos de cada serviço: só os que veem imagens e geram texto. */
export function usableModels(provider: CloudProvider, ids: string[]): string[] {
  const out = ids.filter((id) => {
    if (provider === 'anthropic') return /^claude-/.test(id)
    if (provider === 'gemini') return /^gemini-/.test(id) && !/embedding|tts|image-generation|-image|live|audio|aqa/.test(id)
    return /^(gpt-|o\d)/.test(id) && !/audio|realtime|tts|transcribe|image|embedding|search|instruct|codex|3\.5/.test(id)
  })
  return [...new Set(out)]
}

/**
 * Modelo sugerido. Claude: o Opus atual (claude-opus-5-5), se a conta o tiver.
 * Gemini e OpenAI: os nomes mudam depressa; escolhe-se da lista da própria conta uma
 * versão "flash"/"mini" mais recente. O admin pode sempre escolher outro.
 */
export function defaultModel(provider: CloudProvider, ids: string[]): string | null {
  if (!ids.length) return null
  if (provider === 'anthropic') return ids.find((m) => m === 'claude-opus-5-5') ?? ids.find((m) => /opus/.test(m)) ?? ids[0]
  const ver = (id: string) => Number((id.match(/(\d+(?:\.\d+)?)/) ?? ['0', '0'])[1])
  const stable = ids.filter((m) => !/preview|exp|latest|-\d{4}-\d{2}-\d{2}|\d{3,}$/.test(m))
  const pool = stable.length ? stable : ids
  const pref = provider === 'gemini'
    ? pool.filter((m) => /flash/.test(m) && !/lite/.test(m))
    : pool.filter((m) => /mini/.test(m) && !/nano/.test(m))
  return [...(pref.length ? pref : pool)].sort((a, b) => ver(b) - ver(a) || a.length - b.length)[0]
}
