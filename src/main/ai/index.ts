import { ipcMain } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { userDir } from '../paths'
import { AiError, isFatal } from './errors'
import { hasKey, readKey, removeKey, writeKey } from './keys'
import { callProvider, listCloudModels, ollamaModels, ollamaUnload, type AiRequest } from './providers'
import {
  AI_SCHEMA, CAPTION_SCHEMA, CAPTION_SYSTEM, CLOUD_PROVIDERS, DEFAULT_AI_CONFIG, SCORE_SYSTEM,
  captionPrompt, defaultModel, parseAiReply, parseCaption, scorePrompt, usableModels,
  type AiConfig, type AiModels, type AiProvider, type AiReply, type AiResult, type CloudProvider,
} from '../../shared/photos/ai'

// Avaliação das fotos com IA (níveis 2 e 3). Tudo o que fala com os serviços fica aqui, no
// processo principal: as chaves nunca saem daqui. A interface manda o JPEG já reduzido
// (cerca de 1024 px, sem EXIF/GPS) de cada foto e recebe a nota.
//
// Fotos só saem do computador quando a interface o pede, depois de o admin confirmar
// o aviso ("As fotos vão ser enviadas para…"). O Ollama corre no próprio computador.

const PROVIDERS: AiProvider[] = ['ollama', ...CLOUD_PROVIDERS]
const isProvider = (p: unknown): p is AiProvider => PROVIDERS.includes(p as AiProvider)
const isCloud = (p: unknown): p is CloudProvider => CLOUD_PROVIDERS.includes(p as CloudProvider)

// ── Definições (ia.json) ────────────────────────────────────────────────────

const configFile = () => join(userDir(), 'ia.json')

export function readAiConfig(): AiConfig {
  try {
    const raw = JSON.parse(readFileSync(configFile(), 'utf8'))
    return {
      level: ['basico', 'local', 'nuvem'].includes(raw.level) ? raw.level : DEFAULT_AI_CONFIG.level,
      cloud: isCloud(raw.cloud) ? raw.cloud : DEFAULT_AI_CONFIG.cloud,
      models: raw.models && typeof raw.models === 'object'
        ? Object.fromEntries(Object.entries(raw.models).filter(([k, v]) => isProvider(k) && typeof v === 'string' && v.length < 200))
        : {},
    }
  } catch {
    return { ...DEFAULT_AI_CONFIG, models: {} }
  }
}

function writeAiConfig(patch: Partial<AiConfig>): AiConfig {
  const cur = readAiConfig()
  const next: AiConfig = { ...cur, ...patch, models: { ...cur.models, ...(patch.models ?? {}) } }
  mkdirSync(userDir(), { recursive: true })
  const tmp = `${configFile()}.tmp`
  writeFileSync(tmp, JSON.stringify(next, null, 2))
  renameSync(tmp, configFile())
  return readAiConfig()
}

// ── Limite de pedidos ───────────────────────────────────────────────────────

/** Pedidos em simultâneo e intervalo mínimo entre pedidos, por serviço. */
const RATE: Record<AiProvider, { conc: number; gapMs: number }> = {
  ollama: { conc: 1, gapMs: 0 },
  anthropic: { conc: 3, gapMs: 300 },
  gemini: { conc: 2, gapMs: 700 },
  openai: { conc: 3, gapMs: 300 },
}
const lanes = new Map<AiProvider, { active: number; nextAt: number; pausedUntil: number }>()
const lane = (p: AiProvider) => {
  let l = lanes.get(p)
  if (!l) lanes.set(p, (l = { active: 0, nextAt: 0, pausedUntil: 0 }))
  return l
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new AiError('cancelled', 'Cancelado.'))
    const t = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve() }, ms)
    const onAbort = () => { clearTimeout(t); reject(new AiError('cancelled', 'Cancelado.')) }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function acquire(p: AiProvider, signal: AbortSignal) {
  const l = lane(p)
  for (;;) {
    const wait = Math.max(l.nextAt, l.pausedUntil) - Date.now()
    if (l.active < RATE[p].conc && wait <= 0) {
      l.active++
      l.nextAt = Date.now() + RATE[p].gapMs
      return
    }
    await sleep(Math.min(250, Math.max(40, wait)), signal)
  }
}

/** Faz o pedido dentro do limite, com novas tentativas (429, serviço ocupado, rede). */
async function withRetries<T>(p: AiProvider, signal: AbortSignal, fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    await acquire(p, signal)
    let err: AiError
    try {
      return await fn()
    } catch (e) {
      err = e instanceof AiError ? e : new AiError('other', 'Erro inesperado no pedido à IA.')
    } finally {
      lane(p).active--
    }
    if (signal.aborted) throw new AiError('cancelled', 'Cancelado.')
    if (err.kind === 'rate' && attempt < 4) {
      // Todos os pedidos a este serviço esperam (não só este).
      const ms = Math.min(60_000, err.retryAfterMs ?? 2000 * 2 ** attempt)
      lane(p).pausedUntil = Math.max(lane(p).pausedUntil, Date.now() + ms)
      continue
    }
    if (err.kind === 'busy' && attempt < 2) {
      lane(p).pausedUntil = Math.max(lane(p).pausedUntil, Date.now() + Math.min(30_000, err.retryAfterMs ?? 3000 * (attempt + 1)))
      continue
    }
    if (err.kind === 'network' && attempt < 1) {
      await sleep(1500, signal)
      continue
    }
    throw err
  }
}

// ── Avaliações ──────────────────────────────────────────────────────────────

const runs = new Map<string, AbortController>()
/** Modelos do Ollama usados em cada avaliação (para os tirar da memória no fim). */
const runOllamaModels = new Map<string, Set<string>>()
function endRun(runId: string) {
  runs.delete(runId)
  const models = runOllamaModels.get(runId)
  runOllamaModels.delete(runId)
  // Liberta logo a memória (vários GB): a app precisa dela para analisar e exportar.
  for (const m of models ?? []) void ollamaUnload(m)
}
const runSignal = (runId: string) => {
  let c = runs.get(runId)
  if (!c) runs.set(runId, (c = new AbortController()))
  return c.signal
}

/** Modelos que recusaram a saída estruturada (pede-se só com as instruções). */
const noStructured = new Set<string>()

/** Nunca devolver a chave numa mensagem de erro. */
function clean(msg: string, key: string | null): string {
  return key ? msg.split(key).join('***') : msg
}

function failure(e: unknown, key: string | null): Extract<AiResult<never>, { ok: false }> {
  const err = e instanceof AiError ? e : new AiError('other', 'Erro inesperado no pedido à IA.')
  return { ok: false, kind: err.kind, message: clean(err.message, key), fatal: isFatal(err.kind) }
}

function toBase64Jpeg(bytes: unknown): string {
  if (!(bytes instanceof Uint8Array) || bytes.length < 100 || bytes.length > 8 * 1024 * 1024 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new AiError('other', 'Foto inválida para enviar à IA.')
  }
  return Buffer.from(bytes).toString('base64')
}

type EventInfo = { title: string; date?: string | null; location?: string | null }
const eventInfo = (e: unknown): EventInfo => {
  const o = (e ?? {}) as Record<string, unknown>
  const s = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : null)
  return { title: s(o.title) ?? 'Evento', date: s(o.date), location: s(o.location) }
}

/**
 * Pede uma resposta e valida-a. Resposta inválida: pede outra vez uma vez; à segunda
 * desiste (a foto fica só com a nota do nível 1).
 */
async function ask<T>(p: AiProvider, model: string, runId: string, build: (structured: boolean) => AiRequest, parse: (text: string) => T | null, invalidMsg: string): Promise<AiResult<T>> {
  if (!isProvider(p)) return { ok: false, kind: 'other', message: 'Serviço desconhecido.', fatal: true }
  const key = p === 'ollama' ? null : readKey(p)
  try {
    if (!model) throw new AiError('model', 'Escolhe primeiro um modelo.')
    if (p !== 'ollama' && !key) throw new AiError('auth', 'Falta a chave deste serviço (ou já não se consegue ler). Guarda-a outra vez nas definições.')
    const signal = runSignal(runId)
    if (p === 'ollama') {
      if (!runOllamaModels.has(runId)) runOllamaModels.set(runId, new Set())
      runOllamaModels.get(runId)!.add(model)
    }
    const id = `${p}:${model}`
    for (let attempt = 0; attempt < 2; attempt++) {
      const structured = !noStructured.has(id)
      let text: string
      try {
        text = await withRetries(p, signal, () => callProvider(p, build(structured), { key, model, signal }))
      } catch (e) {
        // Modelo sem saída estruturada: repete só com as instruções (não conta como tentativa).
        if (e instanceof AiError && e.status === 400 && structured) { noStructured.add(id); attempt--; continue }
        throw e
      }
      const value = parse(text)
      if (value !== null) return { ok: true, value, model }
    }
    throw new AiError('invalid', invalidMsg)
  } catch (e) {
    return failure(e, key)
  }
}

export function scorePhoto(runId: string, p: AiProvider, model: string, jpeg: Uint8Array, event: EventInfo): Promise<AiResult<AiReply>> {
  let image: string
  try { image = toBase64Jpeg(jpeg) } catch (e) { return Promise.resolve(failure(e, null)) }
  return ask(p, model, runId, (structured) => ({
    system: SCORE_SYSTEM, text: scorePrompt(event), images: [image], schema: AI_SCHEMA as unknown as Record<string, unknown>, schemaName: 'avaliacao_foto', structured, maxTokens: 4000,
  }), parseAiReply, 'A IA respondeu duas vezes sem o formato pedido; esta foto fica só com a nota básica.')
}

export function suggestCaption(runId: string, p: AiProvider, model: string, jpegs: Uint8Array[], event: EventInfo): Promise<AiResult<string>> {
  let images: string[]
  try { images = jpegs.slice(0, 4).map(toBase64Jpeg) } catch (e) { return Promise.resolve(failure(e, null)) }
  return ask(p, model, runId, (structured) => ({
    system: CAPTION_SYSTEM, text: captionPrompt(event), images, schema: CAPTION_SCHEMA as unknown as Record<string, unknown>, schemaName: 'frase_evento', structured, maxTokens: 4000,
  }), parseCaption, 'A IA respondeu duas vezes sem uma frase válida. Tenta outra vez ou escreve-a tu.')
}

async function modelsWithKey(p: CloudProvider, key: string): Promise<AiModels> {
  try {
    const signal = AbortSignal.timeout(25_000)
    const ids = usableModels(p, await withRetries(p, signal, () => listCloudModels(p, key, signal))).sort()
    if (!ids.length) return { ok: false, kind: 'model', message: 'A conta não tem nenhum modelo que veja fotos.' }
    return { ok: true, models: ids, suggested: defaultModel(p, ids) }
  } catch (e) {
    const f = failure(e, key)
    return { ok: false, kind: f.kind, message: f.message }
  }
}

// ── IPC ─────────────────────────────────────────────────────────────────────

const str = (v: unknown) => (typeof v === 'string' ? v : '')

export function registerAiIpc() {
  ipcMain.handle('ai:getConfig', () => readAiConfig())
  ipcMain.handle('ai:setConfig', (_e, patch: unknown) => {
    const o = (patch ?? {}) as Partial<AiConfig>
    const clean: Partial<AiConfig> = {}
    if (o.level && ['basico', 'local', 'nuvem'].includes(o.level)) clean.level = o.level
    if (isCloud(o.cloud)) clean.cloud = o.cloud
    if (o.models && typeof o.models === 'object') {
      clean.models = Object.fromEntries(Object.entries(o.models).filter(([k, v]) => isProvider(k) && typeof v === 'string' && v.length < 200))
    }
    return writeAiConfig(clean)
  })
  ipcMain.handle('ai:keys', () => Object.fromEntries(CLOUD_PROVIDERS.map((p) => [p, hasKey(p)])))
  ipcMain.handle('ai:setKey', async (_e, p: unknown, key: unknown): Promise<AiModels> => {
    const k = str(key).trim()
    if (!isCloud(p)) return { ok: false, kind: 'other', message: 'Serviço desconhecido.' }
    if (k.length < 10 || k.length > 400 || /\s/.test(k)) return { ok: false, kind: 'auth', message: 'Isto não parece uma chave de API. Copia-a outra vez da página do serviço.' }
    // Testa a chave (lista os modelos, sem enviar fotos) e só a guarda se funcionar.
    const r = await modelsWithKey(p, k)
    if (r.ok) writeKey(p, k)
    return r
  })
  ipcMain.handle('ai:removeKey', (_e, p: unknown) => { if (isCloud(p)) removeKey(p) })
  ipcMain.handle('ai:models', async (_e, p: unknown): Promise<AiModels> => {
    if (!isCloud(p)) return { ok: false, kind: 'other', message: 'Serviço desconhecido.' }
    const key = readKey(p)
    if (!key) return { ok: false, kind: 'auth', message: 'Ainda não há chave guardada.' }
    return modelsWithKey(p, key)
  })
  ipcMain.handle('ai:ollama', () => ollamaModels())
  ipcMain.handle('ai:score', (_e, runId: unknown, p: unknown, model: unknown, jpeg: unknown, event: unknown) =>
    scorePhoto(str(runId), p as AiProvider, str(model), jpeg as Uint8Array, eventInfo(event)))
  ipcMain.handle('ai:caption', (_e, runId: unknown, p: unknown, model: unknown, jpegs: unknown, event: unknown) =>
    suggestCaption(str(runId), p as AiProvider, str(model), Array.isArray(jpegs) ? jpegs : [], eventInfo(event)))
  ipcMain.handle('ai:cancel', (_e, runId: unknown) => {
    runs.get(str(runId))?.abort()
    runs.delete(str(runId))
  })
  ipcMain.handle('ai:endRun', (_e, runId: unknown) => { endRun(str(runId)) })
}
