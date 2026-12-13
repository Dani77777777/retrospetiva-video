import { app } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { resourcesRoot } from '../paths'
import { isoToZoned } from '../../shared/photos/dates'
import type { VideoMeta, VideoSample } from '../../shared/photos/types'

// Vídeos dos eventos com o ffmpeg e o ffprobe que já vêm com o Remotion (a app não instala
// nada): na app instalada em resources/binaries/<plataforma>-<arq>/compositor, em
// desenvolvimento no pacote @remotion/compositor-* do node_modules.
//
// Os vídeos de telemóvel são muitas vezes 4K HEVC a 60 fps, caros de descodificar: a análise
// e as miniaturas usam só os fotogramas-chave (-skip_frame nokey, ~1 por segundo), e só os
// trechos escolhidos são descodificados por inteiro (com aceleração por hardware se houver).

const COMPOSITOR_PKG: Record<string, string> = {
  'win32-x64': 'compositor-win32-x64-msvc',
  'darwin-arm64': 'compositor-darwin-arm64',
  'darwin-x64': 'compositor-darwin-x64',
  'linux-x64': 'compositor-linux-x64-gnu',
}

function binDir(): string {
  const key = `${process.platform}-${process.arch}`
  const dir = app.isPackaged
    ? join(process.resourcesPath, 'binaries', key, 'compositor')
    : join(resourcesRoot(), 'node_modules', '@remotion', COMPOSITOR_PKG[key] ?? '')
  if (!existsSync(dir)) throw new Error(app.isPackaged ? 'Faltam os ficheiros de vídeo desta app. Reinstala a app.' : `Falta o compositor do Remotion (${dir}).`)
  return dir
}

const exe = (name: 'ffmpeg' | 'ffprobe') => join(binDir(), process.platform === 'win32' ? `${name}.exe` : name)

type RunOpts = { signal?: AbortSignal; timeoutMs?: number; onStderr?: (chunk: string) => void; onStdout?: (chunk: Buffer) => void }

/** Corre o ffmpeg/ffprobe e devolve o stdout. Rejeita com o fim do stderr se falhar. */
function run(name: 'ffmpeg' | 'ffprobe', args: string[], opts: RunOpts = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const dir = binDir()
    const child = spawn(exe(name), args, {
      cwd: dir,
      windowsHide: true,
      // No Mac as bibliotecas do ffmpeg estão ao lado dele (como faz o próprio Remotion).
      env: process.platform === 'darwin' ? { ...process.env, DYLD_LIBRARY_PATH: dir } : process.env,
    })
    const out: Buffer[] = []
    let err = ''
    let done = false
    const finish = (e: Error | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      opts.signal?.removeEventListener('abort', onAbort)
      if (e) reject(e)
      else resolve(Buffer.concat(out))
    }
    const onAbort = () => { child.kill(); finish(new Error('cancelado')) }
    const timer = setTimeout(() => { child.kill(); finish(new Error(`${name}: demorou demasiado`)) }, opts.timeoutMs ?? 120_000)
    opts.signal?.addEventListener('abort', onAbort)
    child.stdout.on('data', (b: Buffer) => { if (opts.onStdout) opts.onStdout(b); else out.push(b) })
    child.stderr.on('data', (b: Buffer) => {
      const s = b.toString()
      err = (err + s).slice(-4000)
      opts.onStderr?.(s)
    })
    child.on('error', (e) => finish(e))
    child.on('close', (code) => {
      if (code === 0) finish(null)
      else finish(new Error(`${name} falhou (${code}): ${err.trim().split('\n').slice(-3).join(' | ')}`))
    })
  })
}

// ── Ler o vídeo ─────────────────────────────────────────────────────────────

export type Probe = {
  meta: VideoMeta
  /** Data local "AAAA-MM-DDTHH:MM:SS" (do telemóvel), ou null. */
  takenAt: string | null
  /** HDR (iPhone: HLG; alguns Android: PQ): é preciso converter para cores normais. */
  hdr: boolean
  fps: number
  codec: string
}

type FfStream = {
  codec_type?: string; codec_name?: string; width?: number; height?: number; duration?: string; r_frame_rate?: string; avg_frame_rate?: string
  color_transfer?: string; tags?: Record<string, string>; side_data_list?: { rotation?: number }[]; disposition?: { attached_pic?: number }
}

const rate = (r?: string) => {
  const [a, b] = (r ?? '').split('/').map(Number)
  return a > 0 && b > 0 ? a / b : 0
}

/** Data de gravação: a do iPhone (hora local com fuso) ou a creation_time (UTC) no fuso do clube. */
export function videoDate(tags: Record<string, string>, timeZone: string): string | null {
  const apple = tags['com.apple.quicktime.creationdate']
  const m = apple && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(apple)
  if (m && +m[1] >= 2000) return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`
  const iso = tags.creation_time
  if (iso && /^\d{4}-/.test(iso) && +iso.slice(0, 4) >= 2000 && !Number.isNaN(Date.parse(iso))) {
    try { return isoToZoned(iso, timeZone) } catch { return null }
  }
  return null
}

export async function probeVideo(path: string, timeZone = 'Europe/Lisbon'): Promise<Probe> {
  const raw = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path], { timeoutMs: 30_000 })
  const j = JSON.parse(raw.toString('utf8')) as { format?: { duration?: string; tags?: Record<string, string> }; streams?: FfStream[] }
  const streams = j.streams ?? []
  const v = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  if (!v || !v.width || !v.height) throw new Error('sem imagem de vídeo')
  const duration = Number(j.format?.duration ?? v.duration ?? 0)
  if (!(duration > 0.3)) throw new Error('vídeo vazio')
  const rot = Math.abs(Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? v.tags?.rotate ?? 0)) % 180
  const [width, height] = rot === 90 ? [v.height, v.width] : [v.width, v.height]
  const tags = { ...(v.tags ?? {}), ...(j.format?.tags ?? {}) }
  return {
    meta: { duration: Math.round(duration * 100) / 100, width, height, hasAudio: streams.some((s) => s.codec_type === 'audio') },
    takenAt: videoDate(tags, timeZone),
    hdr: v.color_transfer === 'arib-std-b67' || v.color_transfer === 'smpte2084',
    fps: rate(v.avg_frame_rate) || rate(v.r_frame_rate) || 30,
    codec: v.codec_name ?? '',
  }
}

/** Instantes dos fotogramas-chave (lê só os pacotes, não descodifica). */
async function keyframeTimes(path: string): Promise<number[]> {
  const raw = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time,flags', '-of', 'csv=p=0', path], { timeoutMs: 60_000 })
  return raw.toString('utf8').split(/\r?\n/)
    .map((l) => l.split(','))
    .filter((c) => c[1]?.includes('K') && c[0] !== 'N/A')
    .map((c) => Number(c[0]))
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b)
}

// ── Imagens do vídeo ───────────────────────────────────────────────────────

const even = (n: number) => Math.max(2, 2 * Math.round(n / 2))
/** Tamanho final com o lado maior até `maxSide` (nunca aumenta). */
export function fitSize(meta: Pick<VideoMeta, 'width' | 'height'>, maxSide: number) {
  const s = Math.min(1, maxSide / Math.max(meta.width, meta.height))
  return { w: even(meta.width * s), h: even(meta.height * s) }
}

/** HDR → cores normais (BT.709), para não ficar lavado nem escuro. */
const TONEMAP = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv'

/**
 * Uma imagem JPEG do vídeo perto do instante `t`. Com `fast` usa o fotograma-chave seguinte
 * (muito mais rápido em 4K HEVC); se não houver nenhum depois de `t`, vai ao instante exato.
 */
export async function grabFrame(path: string, t: number, size: { w: number; h: number }, opts: { fast?: boolean; hdr?: boolean; quality?: number } = {}): Promise<Buffer> {
  const attempt = async (fast: boolean, hdr: boolean) => run('ffmpeg', [
    '-v', 'error', ...(fast ? ['-skip_frame', 'nokey'] : []), '-ss', String(Math.max(0, t)), '-i', path,
    '-frames:v', '1', '-an', '-sn',
    '-vf', `${hdr ? TONEMAP + ',' : ''}scale=${size.w}:${size.h}:flags=bicubic,format=yuvj420p`,
    '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', String(opts.quality ?? 3), '-',
  ], { timeoutMs: 60_000 })
  let out: Buffer | null = null
  try { out = await attempt(!!opts.fast, !!opts.hdr) } catch (e) { if (!opts.hdr) throw e }
  if (!out?.length && opts.hdr) out = await attempt(!!opts.fast, false).catch(() => null)
  if (!out?.length && opts.fast) out = await attempt(false, false)
  if (!out?.length) throw new Error('não consegui tirar uma imagem do vídeo')
  return out
}

// ── Análise (nível 1) ───────────────────────────────────────────────────────

const SAMPLE_W = 160
/** Descodificar tudo só nos vídeos baratos (≈ 1080p30 durante 40 s de H.264). */
const FULL_DECODE_BUDGET = 1920 * 1080 * 30 * 40

/** Nitidez (variância do Laplaciano), luminância e frações escura/clara de um fotograma cinzento. */
function frameStats(px: Uint8Array, w: number, h: number) {
  let sum = 0
  for (let i = 0; i < px.length; i++) sum += px[i]
  const mean = sum / px.length / 255
  let lsum = 0, lsq = 0, n = 0
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const l = (px[i - 1] + px[i + 1] + px[i - w] + px[i + w] - 4 * px[i]) / 255
      lsum += l; lsq += l * l; n++
    }
  }
  const lm = lsum / n
  return { sharp: lsq / n - lm * lm, mean }
}

function diff(a: Uint8Array, b: Uint8Array) {
  let d = 0
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i])
  return d / a.length / 255
}

/**
 * Amostras ao longo do vídeo (até aos primeiros 3 minutos): nitidez, luminância e movimento.
 * Vídeos leves: 2 amostras por segundo. Pesados (4K, HEVC): os fotogramas-chave.
 */
export async function sampleVideo(path: string, p: Probe, signal?: AbortSignal): Promise<VideoSample[]> {
  const w = SAMPLE_W
  const h = even((SAMPLE_W * p.meta.height) / p.meta.width)
  const frameBytes = w * h
  const limit = Math.min(p.meta.duration, 180)
  const cost = p.meta.width * p.meta.height * Math.min(p.fps, 60) * limit * (p.codec === 'hevc' ? 2 : 1)
  const vf = `scale=${w}:${h}:flags=area,format=gray`

  let frames: Uint8Array[] = []
  let times: number[] = []
  if (cost <= FULL_DECODE_BUDGET) {
    const raw = await run('ffmpeg', ['-v', 'error', '-t', String(limit), '-i', path, '-an', '-sn', '-vf', vf, '-r', '2', '-f', 'image2pipe', '-c:v', 'rawvideo', '-'], { signal, timeoutMs: 180_000 })
    for (let i = 0; i + frameBytes <= raw.length; i += frameBytes) frames.push(raw.subarray(i, i + frameBytes))
    times = frames.map((_, i) => i / 2)
  } else {
    const keys = (await keyframeTimes(path)).filter((t) => t <= limit)
    const raw = await run('ffmpeg', ['-v', 'error', '-skip_frame', 'nokey', '-t', String(limit), '-i', path, '-an', '-sn', '-vf', vf, '-fps_mode', 'passthrough', '-f', 'image2pipe', '-c:v', 'rawvideo', '-'], { signal, timeoutMs: 180_000 })
    for (let i = 0; i + frameBytes <= raw.length; i += frameBytes) frames.push(raw.subarray(i, i + frameBytes))
    // Normalmente há um fotograma por fotograma-chave; se as contas não baterem, espalha-se pela duração.
    times = keys.length === frames.length ? keys : frames.map((_, i) => (frames.length > 1 ? (i * limit) / (frames.length - 1) : 0))
    // Fotogramas-chave muito espaçados (ex.: vídeos do WhatsApp em 4K): completa com imagens a instantes certos.
    if (frames.length < Math.min(12, limit / 2.5)) {
      const n = Math.min(24, Math.max(6, Math.round(limit / 1.5)))
      const extra: { t: number; px: Uint8Array }[] = []
      for (let k = 0; k < n; k++) {
        if (signal?.aborted) throw new Error('cancelado')
        const t = ((k + 0.5) * limit) / n
        const px = await run('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', path, '-frames:v', '1', '-an', '-sn', '-vf', vf, '-f', 'image2pipe', '-c:v', 'rawvideo', '-'], { signal, timeoutMs: 60_000 }).catch(() => null)
        if (px && px.length >= frameBytes) extra.push({ t, px: px.subarray(0, frameBytes) })
      }
      if (extra.length > frames.length) { frames = extra.map((e) => e.px); times = extra.map((e) => e.t) }
    }
  }
  if (!frames.length) throw new Error('não consegui ler imagens do vídeo')
  const r3 = (n: number) => Math.round(n * 1000) / 1000
  const r5 = (n: number) => Math.round(n * 100000) / 100000
  return frames.map((px, i) => {
    const s = frameStats(px, w, h)
    const motion = frames.length > 1 ? diff(px, frames[i > 0 ? i - 1 : 1]) : 0
    return [Math.round(times[i] * 100) / 100, r5(s.sharp), r3(s.mean), r3(motion)]
  })
}

/** Separa as imagens JPEG seguidas que o ffmpeg escreve (cada uma começa por FF D8 FF). */
function splitJpegs(buf: Buffer): Buffer[] {
  const starts: number[] = []
  for (let i = 0; i + 2 < buf.length; i++) if (buf[i] === 0xff && buf[i + 1] === 0xd8 && buf[i + 2] === 0xff) starts.push(i)
  return starts.map((s, k) => buf.subarray(s, k + 1 < starts.length ? starts[k + 1] : buf.length))
}

/**
 * Imagens a cores (lado maior 640 px) espalhadas pelo vídeo, para a interface procurar caras
 * (o detetor das fotos corre no renderer). Cerca de uma por segundo, até 90.
 */
export async function faceFrames(path: string, p: Probe, signal?: AbortSignal): Promise<{ t: number; jpg: Uint8Array }[]> {
  const { w, h } = fitSize(p.meta, 640)
  const limit = Math.min(p.meta.duration, 180)
  const cost = p.meta.width * p.meta.height * Math.min(p.fps, 60) * limit * (p.codec === 'hevc' ? 2 : 1)
  const vf = `${p.hdr ? TONEMAP + ',' : ''}scale=${w}:${h}:flags=area,format=yuvj420p`
  const every = Math.max(1, limit / 90)
  let jpgs: Buffer[]
  let times: number[]
  if (cost <= FULL_DECODE_BUDGET) {
    const raw = await run('ffmpeg', ['-v', 'error', '-t', String(limit), '-i', path, '-an', '-sn', '-vf', vf, '-r', String(1 / every), '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '5', '-'], { signal, timeoutMs: 180_000 })
    jpgs = splitJpegs(raw)
    times = jpgs.map((_, i) => i * every)
  } else {
    const keys = (await keyframeTimes(path)).filter((t) => t <= limit)
    const raw = await run('ffmpeg', ['-v', 'error', '-skip_frame', 'nokey', '-t', String(limit), '-i', path, '-an', '-sn', '-vf', vf, '-fps_mode', 'passthrough', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '5', '-'], { signal, timeoutMs: 180_000 })
    jpgs = splitJpegs(raw)
    times = keys.length === jpgs.length ? keys : jpgs.map((_, i) => (jpgs.length > 1 ? (i * limit) / (jpgs.length - 1) : 0))
  }
  const out: { t: number; jpg: Uint8Array }[] = []
  let last = -Infinity
  jpgs.forEach((j, i) => {
    if (times[i] - last < every * 0.9) return
    last = times[i]
    out.push({ t: Math.round(times[i] * 100) / 100, jpg: new Uint8Array(j) })
  })
  return out
}

// ── Trecho para o vídeo ────────────────────────────────────────────────────

/**
 * Corta o trecho e converte-o para H.264 (lado maior até 1920 px, 30 fps, cores BT.709),
 * com o som em AAC. É isto que a pré-visualização e a exportação usam: nada de HEVC
 * nem de 4K durante a exportação. `onProgress` recebe 0..1.
 */
export async function makeClip(path: string, p: Probe, clip: { start: number; duration: number }, output: string, onProgress?: (f: number) => void, signal?: AbortSignal) {
  const { w, h } = fitSize(p.meta, 1920)
  const encode = (hw: boolean, hdr: boolean) => run('ffmpeg', [
    '-v', 'error', '-y', ...(hw ? ['-hwaccel', 'auto'] : []),
    '-ss', String(clip.start), '-t', String(clip.duration), '-i', path,
    '-vf', `${hdr ? TONEMAP + ',' : ''}scale=${w}:${h}:flags=lanczos,format=yuv420p`,
    '-r', '30', '-fps_mode', 'cfr',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
    ...(p.meta.hasAudio ? ['-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-ar', '48000'] : ['-an']),
    '-sn', '-dn', '-map_metadata', '-1', '-movflags', '+faststart', '-progress', 'pipe:1', '-nostats',
    output,
  ], {
    signal,
    timeoutMs: 15 * 60_000,
    onStdout: (b) => {
      const m = /out_time_us=(\d+)/.exec(b.toString())
      if (m) onProgress?.(Math.min(1, Number(m[1]) / 1e6 / clip.duration))
    },
  })
  // Aceleração por hardware e conversão do HDR podem falhar nalguns computadores: tenta sem.
  const tries: [boolean, boolean][] = p.hdr ? [[true, true], [false, true], [false, false]] : [[true, false], [false, false]]
  let last: unknown = null
  for (const [hw, hdr] of tries) {
    try { await encode(hw, hdr); return } catch (e) {
      last = e
      if (signal?.aborted) throw e
    }
  }
  throw last
}
