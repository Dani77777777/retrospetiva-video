// Servidor FALSO que imita as APIs do Ollama, da Anthropic, da Gemini e da OpenAI, para
// testar a IA sem instalar nada, sem descarregar modelos e sem chaves verdadeiras.
// Uso sozinho: node scripts/mock-ai.mjs [porta] [modo]   (por omissão 11999, "good")
// Na app: RETRO_OLLAMA_URL / RETRO_ANTHROPIC_URL / RETRO_GEMINI_URL / RETRO_OPENAI_URL=http://127.0.0.1:<porta>
//
// Modos (mudam-se com POST /_mode {"mode": "..."}):
//   good          respostas certas
//   badjson       respostas sempre sem o JSON pedido
//   badjson-once  a primeira resposta de cada foto vem estragada, a segunda certa
//   429-once      o primeiro pedido de cada foto leva 429 (Retry-After: 1), depois certo
//   429-always    sempre 429
//   busy          sempre 529/503 (serviço sobrecarregado)
//   down-after:N  o Ollama "desliga-se" (fecha o servidor) depois de N avaliações
//   oom-once      o Ollama fica "sem memória" (respostas vazias) até a app tirar o modelo da memória
//   oom-always    o Ollama fica sempre sem memória
//   slow:MS       cada avaliação demora MS milissegundos
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const VALID_KEY = 'chave-de-teste-valida-123'

/** Largura, altura e se o JPEG traz EXIF (marcador APP1 "Exif"). */
export function jpegInfo(b64) {
  const buf = Buffer.from(b64 ?? '', 'base64')
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return { jpeg: false }
  let i = 2, w = 0, h = 0, exif = false
  while (i + 4 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue }
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2)
    if (m === 0xe1 && buf.subarray(i + 4, i + 8).toString('latin1') === 'Exif') exif = true
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { h = buf.readUInt16BE(i + 5); w = buf.readUInt16BE(i + 7); break }
    if (m === 0xda) break
    i += 2 + len
  }
  return { jpeg: true, w, h, exif, bytes: buf.length }
}

export function startMock({ port = 0, mode = 'good' } = {}) {
  const state = { mode, log: [], seen: new Map(), scored: 0 }
  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers })
    res.end(typeof body === 'string' ? body : JSON.stringify(body))
  }
  /** Nota "determinística" a partir da foto. */
  const verdict = (b64) => {
    const h = createHash('sha1').update(b64 ?? '').digest()
    const score = 1 + (h[0] % 10)
    return { score, reason: `Foto de teste com nota ${score} (servidor falso).`, flags: score <= 3 ? ['escura'] : [] }
  }
  const caption = { caption: '“Um dia cheio de alegria e amizade.”' }

  /** Decide o que fazer com uma avaliação: null = responder bem; senão o erro a dar. */
  function behaviour(provider, img) {
    const key = `${provider}:${createHash('sha1').update(img ?? '').digest('hex')}`
    const n = (state.seen.get(key) ?? 0) + 1
    state.seen.set(key, n)
    const m = state.mode
    if (m === '429-always' || (m === '429-once' && n === 1)) return 'rate'
    if (m === 'busy') return 'busy'
    if (m === 'badjson' || (m === 'badjson-once' && n === 1)) return 'bad'
    return null
  }

  const rate = (res, provider) => {
    if (provider === 'gemini') return send(res, 429, { error: { code: 429, message: 'Resource exhausted', status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '1s' }] } })
    if (provider === 'anthropic') return send(res, 429, { type: 'error', error: { type: 'rate_limit_error', message: 'Too many requests' } }, { 'retry-after': '1' })
    return send(res, 429, { error: { message: 'Rate limit reached', type: 'requests', code: 'rate_limit_exceeded' } }, { 'retry-after': '1' })
  }
  const busy = (res, provider) => provider === 'anthropic'
    ? send(res, 529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })
    : send(res, 503, { error: { message: 'The model is overloaded' } })
  const unauthorized = (res, provider) => {
    if (provider === 'anthropic') return send(res, 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
    if (provider === 'gemini') return send(res, 400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } })
    return send(res, 401, { error: { message: 'Incorrect API key provided', type: 'invalid_request_error', code: 'invalid_api_key' } })
  }

  const slowMs = () => (state.mode.startsWith('slow:') ? Number(state.mode.slice(5)) : 0)
  const isCaption = (system) => /frases curtas/i.test(system ?? '')

  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const raw = Buffer.concat(chunks).toString('utf8')
    let body = null
    try { body = raw ? JSON.parse(raw) : null } catch { /* não é JSON */ }
    const url = new URL(req.url, 'http://x')
    const p = url.pathname
    const entry = { method: req.method, path: p, headers: { ...req.headers } }
    if (!p.startsWith('/_')) state.log.push(entry)

    // ── controlo do teste ──
    if (p === '/_mode') { state.mode = body?.mode ?? 'good'; state.seen.clear(); state.unloaded = false; return send(res, 200, { ok: true }) }
    if (p === '/_log') return send(res, 200, { log: state.log, scored: state.scored })
    if (p === '/_reset') { state.log = []; state.seen.clear(); state.scored = 0; return send(res, 200, { ok: true }) }

    // ── Ollama ──
    if (p === '/api/generate' && body?.keep_alive === 0) { state.unloaded = true; state.unloads = (state.unloads ?? 0) + 1; return send(res, 200, { model: body.model, done: true, done_reason: 'unload' }) }
    if (p === '/api/tags') return send(res, 200, { models: [{ name: 'llava:7b', model: 'llava:7b' }, { name: 'llama3.1:8b', model: 'llama3.1:8b' }] })
    if (p === '/api/show') return send(res, 200, { capabilities: /llava/.test(body?.model) ? ['completion', 'vision'] : ['completion'] })
    if (p === '/api/chat') {
      const img = body?.messages?.find((m) => m.images)?.images?.[0]
      entry.images = body?.messages?.flatMap((m) => m.images ?? []).map((b) => b.slice(0, 40))
      entry.info = body?.messages?.flatMap((m) => m.images ?? []).map(jpegInfo)
      if (!body?.model || !/llava/.test(body.model)) return send(res, 404, { error: `model '${body?.model}' not found` })
      const down = state.mode.match(/^down-after:(\d+)$/)
      if (down && state.scored >= Number(down[1])) {
        // "Desliga" o Ollama: fecha o servidor (os pedidos seguintes dão ECONNREFUSED).
        res.destroy()
        server.close()
        server.closeAllConnections?.()
        return
      }
      await new Promise((r) => setTimeout(r, slowMs()))
      const b = behaviour('ollama', img)
      if (b === 'bad') return send(res, 200, { model: body.model, message: { role: 'assistant', content: 'Não consigo responder em JSON, desculpa.' }, done: true })
      // Sem memória (std::bad_alloc): o Ollama responde 200, vazio e sem "done", até o modelo ser tirado da memória.
      if (state.mode === 'oom-once' && !state.unloaded) return send(res, 200, { model: '', created_at: '0001-01-01T00:00:00Z', message: { role: '', content: '' }, done: false })
      if (state.mode === 'oom-always') return send(res, 200, { model: '', created_at: '0001-01-01T00:00:00Z', message: { role: '', content: '' }, done: false })
      if (b) return send(res, 500, { error: 'erro do Ollama' })
      state.scored++
      const sys = body.messages.find((m) => m.role === 'system')?.content
      return send(res, 200, { model: body.model, message: { role: 'assistant', content: JSON.stringify(isCaption(sys) ? caption : verdict(img)) }, done: true })
    }

    // ── Anthropic (o SDK manda a chave em x-api-key ou em Authorization: Bearer) ──
    const isAnthropic = req.headers['anthropic-version'] !== undefined
    const anthropicKey = req.headers['x-api-key'] ?? req.headers.authorization?.replace(/^Bearer /, '')
    if (p === '/v1/models' && isAnthropic) {
      if (anthropicKey !== VALID_KEY) return unauthorized(res, 'anthropic')
      const data = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'].map((id) => ({ id, type: 'model', display_name: id, created_at: '2026-01-01T00:00:00Z' }))
      return send(res, 200, { data, has_more: false, first_id: data[0].id, last_id: data.at(-1).id })
    }
    if (p === '/v1/messages') {
      if (anthropicKey !== VALID_KEY) return unauthorized(res, 'anthropic')
      const img = body?.messages?.[0]?.content?.find((c) => c.type === 'image')?.source?.data
      entry.images = body?.messages?.[0]?.content?.filter((c) => c.type === 'image').map((c) => c.source.data.slice(0, 40))
      entry.info = body?.messages?.[0]?.content?.filter((c) => c.type === 'image').map((c) => jpegInfo(c.source.data))
      entry.body = { model: body?.model, output_config: body?.output_config, fallbacks: body?.fallbacks, beta: req.headers['anthropic-beta'] }
      await new Promise((r) => setTimeout(r, slowMs()))
      const b = behaviour('anthropic', img)
      if (b === 'rate') return rate(res, 'anthropic')
      if (b === 'busy') return busy(res, 'anthropic')
      state.scored++
      const text = b === 'bad' ? 'A foto é bonita.' : JSON.stringify(isCaption(body?.system) ? caption : verdict(img))
      return send(res, 200, { id: 'msg_teste', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } })
    }

    // ── Gemini ──
    if (p === '/v1beta/models' && req.method === 'GET') {
      if (req.headers['x-goog-api-key'] !== VALID_KEY) return unauthorized(res, 'gemini')
      return send(res, 200, { models: ['gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-embedding-001'].map((id) => ({ name: `models/${id}`, supportedGenerationMethods: id.includes('embedding') ? ['embedContent'] : ['generateContent'] })) })
    }
    if (p.startsWith('/v1beta/models/') && p.endsWith(':generateContent')) {
      if (req.headers['x-goog-api-key'] !== VALID_KEY) return unauthorized(res, 'gemini')
      const img = body?.contents?.[0]?.parts?.find((x) => x.inlineData)?.inlineData?.data
      entry.images = body?.contents?.[0]?.parts?.filter((x) => x.inlineData).map((x) => x.inlineData.data.slice(0, 40))
      const b = behaviour('gemini', img)
      if (b === 'rate') return rate(res, 'gemini')
      if (b === 'busy') return busy(res, 'gemini')
      state.scored++
      const text = b === 'bad' ? 'Boa foto!' : JSON.stringify(isCaption(body?.systemInstruction?.parts?.[0]?.text) ? caption : verdict(img))
      return send(res, 200, { candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }] })
    }

    // ── OpenAI ──
    if (p === '/v1/models') {
      if (req.headers.authorization !== `Bearer ${VALID_KEY}`) return unauthorized(res, 'openai')
      return send(res, 200, { object: 'list', data: ['gpt-6-mini', 'gpt-6', 'text-embedding-3-small', 'gpt-realtime'].map((id) => ({ id, object: 'model' })) })
    }
    if (p === '/v1/responses') {
      if (req.headers.authorization !== `Bearer ${VALID_KEY}`) return unauthorized(res, 'openai')
      const img = body?.input?.[0]?.content?.find((c) => c.type === 'input_image')?.image_url?.split(',')[1]
      entry.images = body?.input?.[0]?.content?.filter((c) => c.type === 'input_image').map((c) => c.image_url.slice(23, 63))
      const b = behaviour('openai', img)
      if (b === 'rate') return rate(res, 'openai')
      if (b === 'busy') return busy(res, 'openai')
      state.scored++
      const text = b === 'bad' ? 'Excelente foto.' : JSON.stringify(isCaption(body?.instructions) ? caption : verdict(img))
      return send(res, 200, { id: 'resp_teste', object: 'response', status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }] })
    }

    send(res, 404, { error: { message: `rota desconhecida ${p}` } })
  })

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${server.address().port}`
      resolve({
        url, server, state,
        setMode: (m) => { state.mode = m; state.seen.clear(); state.unloaded = false; state.unloads = 0 },
        reset: () => { state.log = []; state.seen.clear(); state.scored = 0 },
        close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()) }),
      })
    })
  })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const m = await startMock({ port: Number(process.argv[2] ?? 11999), mode: process.argv[3] ?? 'good' })
  console.log(`Servidor falso de IA em ${m.url} (modo ${m.state.mode}). Chave válida: ${VALID_KEY}`)
}
