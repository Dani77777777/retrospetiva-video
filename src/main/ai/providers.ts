import Anthropic from '@anthropic-ai/sdk'
import { AiError, httpError, networkError } from './errors'
import { looksLikeVisionModel, PROVIDER_INFO, type AiProvider, type CloudProvider } from '../../shared/photos/ai'

// Os quatro serviços de IA. Cada um recebe o mesmo pedido (instruções, texto, fotos em JPEG
// e o esquema JSON da resposta) e devolve o texto da resposta. As novas tentativas e o
// limite de pedidos ficam em index.ts.
//
// Os endereços podem ser trocados por variáveis de ambiente (para os testes com servidores
// falsos): RETRO_OLLAMA_URL, RETRO_ANTHROPIC_URL, RETRO_GEMINI_URL, RETRO_OPENAI_URL.

export const baseUrl = (p: AiProvider) => {
  const env = { ollama: 'RETRO_OLLAMA_URL', anthropic: 'RETRO_ANTHROPIC_URL', gemini: 'RETRO_GEMINI_URL', openai: 'RETRO_OPENAI_URL' }[p]
  const def = { ollama: 'http://127.0.0.1:11434', anthropic: 'https://api.anthropic.com', gemini: 'https://generativelanguage.googleapis.com', openai: 'https://api.openai.com' }[p]
  return (process.env[env] || def).replace(/\/+$/, '')
}

const NAMES: Record<AiProvider, string> = { ollama: 'o Ollama', anthropic: 'a Anthropic', gemini: 'a Google (Gemini)', openai: 'a OpenAI' }
const TIMEOUT: Record<AiProvider, number> = { ollama: 300_000, anthropic: 120_000, gemini: 90_000, openai: 90_000 }

export type AiRequest = {
  system: string
  text: string
  /** JPEGs em base64 (sem EXIF: foram desenhados de novo num canvas). */
  images: string[]
  schema: Record<string, unknown>
  schemaName: string
  /** false = sem saída estruturada (para modelos que não a suportam): só as instruções. */
  structured: boolean
  maxTokens?: number
}

export type CallOpts = { key: string | null; model: string; signal: AbortSignal }

/** fetch com tempo máximo e erros de rede já traduzidos. */
async function call(p: AiProvider, url: string, init: RequestInit, signal: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(TIMEOUT[p])
  let res: Response
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.any([signal, timeout]) })
  } catch (e) {
    if (signal.aborted) throw new AiError('cancelled', 'Cancelado.')
    throw networkError(NAMES[p], e, timeout.aborted, p === 'ollama')
  }
  const text = await res.text().catch(() => '')
  let body: unknown = text
  try { body = JSON.parse(text) } catch { /* corpo não é JSON */ }
  if (!res.ok) {
    const err = httpError(NAMES[p], res.status, body, res.headers)
    // Ollama: "model not found" vem como 404.
    if (p === 'ollama' && res.status === 404) throw new AiError('model', 'O modelo escolhido já não está no Ollama. Escolhe outro.')
    err.status = res.status
    throw err
  }
  return body
}

const json = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

// ── Ollama ─────────────────────────────────────────────────────────────────

export async function ollamaModels(): Promise<{ running: boolean; models: string[]; others: string[] }> {
  const signal = AbortSignal.timeout(2500)
  let tags: { models?: { name?: string; model?: string }[] }
  try {
    const res = await fetch(`${baseUrl('ollama')}/api/tags`, { signal })
    if (!res.ok) return { running: false, models: [], others: [] }
    tags = await res.json()
  } catch {
    return { running: false, models: [], others: [] }
  }
  const names = (tags.models ?? []).map((m) => m.name ?? m.model ?? '').filter(Boolean)
  const models: string[] = []
  const others: string[] = []
  await Promise.all(names.map(async (name) => {
    let vision: boolean | null = null
    try {
      const res = await fetch(`${baseUrl('ollama')}/api/show`, { ...json({ model: name }), signal: AbortSignal.timeout(4000) })
      if (res.ok) {
        const info = (await res.json()) as { capabilities?: string[] }
        if (Array.isArray(info.capabilities)) vision = info.capabilities.includes('vision')
      }
    } catch { /* versões antigas: decide-se pelo nome */ }
    ;((vision ?? looksLikeVisionModel(name)) ? models : others).push(name)
  }))
  return { running: true, models: models.sort(), others: others.sort() }
}

/**
 * Tira o modelo da memória do Ollama (não apaga nada: volta a carregar no pedido seguinte).
 * Depois de ficar sem memória a ler uma foto ("std::bad_alloc"), o motor do Ollama fica
 * estragado e todas as respostas seguintes vêm vazias até o modelo ser carregado de novo.
 */
export async function ollamaUnload(model: string) {
  try {
    await fetch(`${baseUrl('ollama')}/api/generate`, { ...json({ model, keep_alive: 0 }), signal: AbortSignal.timeout(15_000) })
  } catch { /* se não der, o pedido seguinte diz o que se passa */ }
}

async function ollamaCall(req: AiRequest, o: CallOpts): Promise<string> {
  const body = await call('ollama', `${baseUrl('ollama')}/api/chat`, json({
    model: o.model,
    stream: false,
    // Fica na memória só 2 min depois do último pedido (e sai logo no fim da avaliação):
    // o modelo ocupa vários GB e a app precisa deles para analisar e exportar.
    keep_alive: '2m',
    ...(req.structured ? { format: req.schema } : { format: 'json' }),
    options: { temperature: 0.2 },
    messages: [
      { role: 'system', content: req.system },
      { role: 'user', content: req.text, images: req.images },
    ],
  }), o.signal) as { message?: { content?: string }; done?: boolean; model?: string; error?: string }
  // Erro do motor (ex.: sem memória para a foto): o Ollama responde 200 mas vazio e sem "done".
  if (!body || body.done !== true || !body.model) {
    await ollamaUnload(o.model)
    throw new AiError('busy', 'O Ollama ficou sem memória ao ler a foto. Fecha outros programas (ex.: o browser) e tenta outra vez, ou escolhe um modelo mais pequeno.')
  }
  const content = body.message?.content
  if (typeof content !== 'string') throw new AiError('invalid', 'O Ollama respondeu sem texto.')
  return content
}

// ── Anthropic (Claude), com o SDK oficial ───────────────────────────────────

const anthropicClient = (key: string) => new Anthropic({ apiKey: key, baseURL: baseUrl('anthropic'), maxRetries: 0, timeout: TIMEOUT.anthropic })

/** Modelos atuais (Claude 5): aceitam o nível de esforço. */
const claudeEffort = (m: string) => /^claude-(opus|sonnet|haiku)-5|^claude-(fable|mythos)/.test(m)

function anthropicError(e: unknown, signal: AbortSignal): AiError {
  if (e instanceof AiError) return e
  if (signal.aborted || e instanceof Anthropic.APIUserAbortError) return new AiError('cancelled', 'Cancelado.')
  if (e instanceof Anthropic.APIConnectionTimeoutError) return networkError(NAMES.anthropic, e, true)
  if (e instanceof Anthropic.APIConnectionError) return networkError(NAMES.anthropic, e, false)
  if (e instanceof Anthropic.APIError && typeof e.status === 'number') {
    const err = httpError(NAMES.anthropic, e.status, e.error, e.headers)
    err.status = e.status
    return err
  }
  return new AiError('other', `Erro inesperado com ${NAMES.anthropic}.`)
}

async function anthropicCall(req: AiRequest, o: CallOpts): Promise<string> {
  const client = anthropicClient(o.key!)
  try {
    const res = await client.beta.messages.create({
      model: o.model,
      max_tokens: req.maxTokens ?? 4000,
      // Se o modelo recusar a foto por política, o próprio serviço tenta o modelo de recurso.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      ...(claudeEffort(o.model) || req.structured
        ? { output_config: { ...(claudeEffort(o.model) ? { effort: 'low' as const } : {}), ...(req.structured ? { format: { type: 'json_schema' as const, schema: req.schema } } : {}) } }
        : {}),
      system: req.system,
      messages: [{
        role: 'user',
        content: [
          ...req.images.map((data) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data } })),
          { type: 'text' as const, text: req.text },
        ],
      }],
    }, { signal: o.signal })
    if (res.stop_reason === 'refusal') throw new AiError('refused', 'O Claude recusou avaliar esta foto.')
    return res.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
  } catch (e) {
    throw anthropicError(e, o.signal)
  }
}

async function anthropicModels(key: string, signal: AbortSignal): Promise<string[]> {
  const client = anthropicClient(key)
  const ids: string[] = []
  try {
    for await (const m of client.models.list({ limit: 100 }, { signal })) ids.push(m.id)
  } catch (e) {
    throw anthropicError(e, signal)
  }
  return ids
}

// ── Google Gemini (REST generateContent) ───────────────────────────────────

const geminiModelPath = (m: string) => (m.startsWith('models/') ? m : `models/${m}`)

async function geminiCall(req: AiRequest, o: CallOpts): Promise<string> {
  const body = await call('gemini', `${baseUrl('gemini')}/v1beta/${geminiModelPath(o.model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': o.key! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: 'user', parts: [...req.images.map((data) => ({ inlineData: { mimeType: 'image/jpeg', data } })), { text: req.text }] }],
      generationConfig: { responseMimeType: 'application/json', ...(req.structured ? { responseJsonSchema: req.schema } : {}), temperature: 0.2 },
    }),
  }, o.signal) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } }
  const cand = body?.candidates?.[0]
  if (!cand) {
    if (body?.promptFeedback?.blockReason) throw new AiError('refused', 'O Gemini recusou avaliar esta foto.')
    throw new AiError('invalid', 'O Gemini respondeu sem texto.')
  }
  if (cand.finishReason && /SAFETY|PROHIBITED|BLOCKLIST|RECITATION|SPII/.test(cand.finishReason)) throw new AiError('refused', 'O Gemini recusou avaliar esta foto.')
  return (cand.content?.parts ?? []).map((x) => x.text ?? '').join('')
}

async function geminiModels(key: string, signal: AbortSignal): Promise<string[]> {
  const ids: string[] = []
  let token = ''
  for (let page = 0; page < 10; page++) {
    const body = await call('gemini', `${baseUrl('gemini')}/v1beta/models?pageSize=1000${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`, {
      headers: { 'x-goog-api-key': key },
    }, signal) as { models?: { name?: string; baseModelId?: string; supportedGenerationMethods?: string[] }[]; nextPageToken?: string }
    for (const m of body?.models ?? []) {
      if (m.supportedGenerationMethods && !m.supportedGenerationMethods.includes('generateContent')) continue
      const id = (m.name ?? '').replace(/^models\//, '')
      if (id) ids.push(id)
    }
    token = body?.nextPageToken ?? ''
    if (!token) break
  }
  return ids
}

// ── OpenAI (Responses API) ─────────────────────────────────────────────────

async function openaiCall(req: AiRequest, o: CallOpts): Promise<string> {
  const body = await call('openai', `${baseUrl('openai')}/v1/responses`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${o.key}` },
    body: JSON.stringify({
      model: o.model,
      instructions: req.system,
      input: [{
        role: 'user',
        content: [
          ...req.images.map((data) => ({ type: 'input_image', image_url: `data:image/jpeg;base64,${data}` })),
          { type: 'input_text', text: req.text },
        ],
      }],
      ...(req.structured ? { text: { format: { type: 'json_schema', name: req.schemaName, strict: true, schema: req.schema } } } : {}),
      max_output_tokens: req.maxTokens ?? 4000,
      store: false,
    }),
  }, o.signal) as { output?: { type?: string; content?: { type?: string; text?: string; refusal?: string }[] }[]; output_text?: string }
  if (typeof body?.output_text === 'string') return body.output_text
  let text = ''
  for (const item of body?.output ?? []) {
    if (item.type !== 'message') continue
    for (const c of item.content ?? []) {
      if (c.type === 'refusal') throw new AiError('refused', 'O ChatGPT recusou avaliar esta foto.')
      if (c.type === 'output_text' && c.text) text += c.text
    }
  }
  if (!text) throw new AiError('invalid', 'A OpenAI respondeu sem texto.')
  return text
}

async function openaiModels(key: string, signal: AbortSignal): Promise<string[]> {
  const body = await call('openai', `${baseUrl('openai')}/v1/models`, { headers: { authorization: `Bearer ${key}` } }, signal) as { data?: { id?: string }[] }
  return (body?.data ?? []).map((m) => m.id ?? '').filter(Boolean)
}

// ── Entrada única ───────────────────────────────────────────────────────────

export function callProvider(p: AiProvider, req: AiRequest, o: CallOpts): Promise<string> {
  if (p !== 'ollama' && !o.key) throw new AiError('auth', `Falta a chave de ${PROVIDER_INFO[p].label}.`)
  switch (p) {
    case 'ollama': return ollamaCall(req, o)
    case 'anthropic': return anthropicCall(req, o)
    case 'gemini': return geminiCall(req, o)
    case 'openai': return openaiCall(req, o)
  }
}

export function listCloudModels(p: CloudProvider, key: string, signal: AbortSignal): Promise<string[]> {
  switch (p) {
    case 'anthropic': return anthropicModels(key, signal)
    case 'gemini': return geminiModels(key, signal)
    case 'openai': return openaiModels(key, signal)
  }
}
