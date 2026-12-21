// Deteção do ritmo de uma música: andamento (BPM), onde cai a primeira batida e qual
// das 4 batidas do compasso é a forte. Lógica pura (testada em beat.test.ts); a
// interface descodifica o áudio e chama detectBeat.
//
// Como funciona:
// 1. Envolvente de "ataques" a 100 por segundo: subidas de energia nos graves (bombo)
//    e no resto do espetro (tarola, pratos, palmas).
// 2. Autocorrelação da envolvente para escolher o andamento, com preferência pelos
//    andamentos comuns (~120 BPM) para não confundir com o dobro ou a metade.
// 3. Afinação fina do BPM e da fase com um "pente" de batidas ao longo da música toda.
// 4. Seguimento das batidas por programação dinâmica (Ellis 2007, como no librosa):
//    cada batida cai num ataque, perto de uma batida depois da anterior. Acompanha
//    pequenas variações de andamento (gravações ao vivo) sem a grelha "fugir".
// 5. A batida forte do compasso é a das 4 com mais ataques nos graves.

export type BeatInfo = {
  bpm: number
  /** Momento de cada batida, em segundos (arredondado ao centésimo). */
  beats: number[]
  /** Qual das batidas (0–3, a contar da primeira) é o início do compasso. */
  downbeat: number
  /** Força do ritmo, de 0 a 1 (correlação da envolvente consigo própria uma batida depois). Abaixo de CONFIDENCE_MIN: "não detetado". */
  confidence: number
}

/** Valores da envolvente por segundo (aproximado: o valor exato é sampleRate / hop). */
export const ENV_RATE = 100
// Medido: ruído 0–0,04; hinos lentos sem bateria 0,02–0,03; músicas com bateria 0,12–0,34
// (o Hino Tema JA 2026 com vozes dá 0,13).
export const CONFIDENCE_MIN = 0.08
const MIN_BPM = 60
const MAX_BPM = 190

/** Filtro passa-baixo de um polo (in-place numa cópia). */
function lowpass(x: Float32Array, sr: number, hz: number): Float32Array {
  const a = Math.exp((-2 * Math.PI * hz) / sr)
  const y = new Float32Array(x.length)
  let v = 0
  for (let i = 0; i < x.length; i++) {
    v = (1 - a) * x[i] + a * v
    y[i] = v
  }
  return y
}

/** Envolvente de ataques (graves e resto), normalizada; ENV_RATE valores por segundo. */
export function onsetEnvelope(x: Float32Array, sr: number): { env: Float32Array; low: Float32Array; rate: number } {
  const hop = Math.max(1, Math.round(sr / ENV_RATE))
  const n = Math.floor(x.length / hop)
  const lowSig = lowpass(x, sr, 150)
  const energy = (sig: Float32Array, high: boolean) => {
    const e = new Float32Array(n)
    for (let f = 0; f < n; f++) {
      let s = 0
      const start = f * hop
      for (let i = start; i < start + hop; i++) {
        const v = high ? x[i] - lowSig[i] : sig[i]
        s += v * v
      }
      e[f] = Math.log(1e-10 + s / hop)
    }
    return e
  }
  const flux = (e: Float32Array) => {
    const d = new Float32Array(n)
    for (let f = 1; f < n; f++) d[f] = Math.max(0, e[f] - e[f - 1])
    return d
  }
  const low = flux(energy(lowSig, false))
  const high = flux(energy(x, true))
  const env = new Float32Array(n)
  for (let f = 0; f < n; f++) env[f] = low[f] + high[f]
  // O passo é arredondado (ex.: 110 amostras a 11025 Hz = 100,23 por segundo): usar o valor exato,
  // senão as batidas escorregam 0,2 % (quase 0,1 s ao fim de 40 s).
  return { env: normalize(env), low: normalize(low), rate: sr / hop }
}

/** Tira a média local (0,5 s) e corta os negativos: fica só o que se destaca. */
function normalize(e: Float32Array): Float32Array {
  const n = e.length
  const w = Math.round(ENV_RATE * 0.25)
  const out = new Float32Array(n)
  let sum = 0
  const pre = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) { sum += e[i]; pre[i + 1] = sum }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - w), b = Math.min(n, i + w + 1)
    out[i] = Math.max(0, e[i] - (pre[b] - pre[a]) / (b - a))
  }
  return out
}

/** Valor da envolvente num ponto fracionário (interpolação linear). */
const at = (e: Float32Array, t: number) => {
  const i = Math.floor(t)
  if (i < 0 || i + 1 >= e.length) return 0
  const f = t - i
  return e[i] * (1 - f) + e[i + 1] * f
}

/** Correlação de Pearson entre e[t] e e[t + lag] (lag fracionário). */
function pearsonAtLag(e: Float32Array, lag: number): number {
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0
  for (let t = 0; t + lag + 1 < e.length; t++) {
    const x = e[t], y = at(e, t + lag)
    n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y
  }
  if (n < 2) return 0
  const cov = sxy - (sx * sy) / n
  const vx = sxx - (sx * sx) / n, vy = syy - (sy * sy) / n
  return vx > 0 && vy > 0 ? cov / Math.sqrt(vx * vy) : 0
}

/** Soma da envolvente numa grelha de batidas (período e fase em valores da envolvente). */
function comb(e: Float32Array, period: number, phase: number): { sum: number; count: number } {
  let sum = 0
  let count = 0
  for (let t = phase; t < e.length - 1; t += period) {
    // a batida pode cair um valor ao lado: fica o maior dos três
    sum += Math.max(at(e, t - 1), at(e, t), at(e, t + 1))
    count++
  }
  return { sum, count }
}

export function detectBeat(samples: Float32Array, sampleRate: number): BeatInfo | null {
  if (samples.length < sampleRate * 8) return null // menos de 8 s: não vale a pena
  const { env, low, rate } = onsetEnvelope(samples, sampleRate)
  const n = env.length
  let mean = 0
  for (let i = 0; i < n; i++) mean += env[i]
  mean /= n
  if (mean <= 1e-6) return null

  // 1. Autocorrelação com preferência pelos andamentos comuns.
  const minLag = Math.floor((60 * rate) / MAX_BPM)
  const maxLag = Math.ceil((60 * rate) / MIN_BPM)
  const ac = (lag: number) => {
    let s = 0
    for (let i = 0; i + lag < n; i++) s += env[i] * env[i + lag]
    return s / (n - lag)
  }
  const acs = new Map<number, number>()
  const acOf = (lag: number) => { if (!acs.has(lag)) acs.set(lag, ac(lag)); return acs.get(lag)! }
  let bestLag = minLag
  let bestScore = -Infinity
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * rate) / lag
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.7) ** 2)
    const score = (acOf(lag) + 0.5 * acOf(Math.min(2 * lag, n - 1))) * prior
    if (score > bestScore) { bestScore = score; bestLag = lag }
  }

  // 2. Afinação do BPM e da fase com o pente.
  const coarse = (60 * rate) / bestLag
  let best = { bpm: coarse, phase: 0, score: -Infinity, count: 1 }
  for (let bpm = coarse * 0.97; bpm <= coarse * 1.03; bpm += 0.05) {
    const period = (60 * rate) / bpm
    for (let phase = 0; phase < period; phase += 1) {
      const c = comb(env, period, phase)
      if (c.sum > best.score) best = { bpm, phase, score: c.sum, count: c.count }
    }
  }
  const period = (60 * rate) / best.bpm

  // 3. Força do ritmo: correlação (Pearson) da envolvente com ela própria uma batida
  //    depois. Sem ritmo fica perto de 0, por muito que se procure a melhor fase.
  const confidence = Math.max(0, pearsonAtLag(env, period))

  // 4. Seguimento das batidas.
  const frames = trackBeats(env, period)

  // 5. Batida forte do compasso: a das 4 com mais ataques nos graves.
  const sums = [0, 0, 0, 0]
  frames.forEach((f, i) => { sums[i % 4] += Math.max(at(low, f - 1), at(low, f), at(low, f + 1)) })
  const downbeat = sums.indexOf(Math.max(...sums))

  return {
    bpm: Math.round(best.bpm * 10) / 10,
    beats: frames.map((f) => Math.round((f / rate) * 100) / 100),
    downbeat,
    confidence: Math.round(confidence * 100) / 100,
  }
}

/**
 * Programação dinâmica de Ellis (2007): pontuação acumulada = ataque local + melhor
 * batida anterior a cerca de um período, penalizando desvios ao período (log²).
 */
function trackBeats(env: Float32Array, period: number, tightness = 100): number[] {
  const n = env.length
  // Ataques suavizados e normalizados pelo desvio-padrão.
  let mean = 0
  for (let i = 0; i < n; i++) mean += env[i]
  mean /= n
  let sd = 0
  for (let i = 0; i < n; i++) sd += (env[i] - mean) ** 2
  sd = Math.sqrt(sd / n) || 1
  const w = Math.max(1, Math.round(period / 32))
  const local = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    let s = 0
    for (let k = -2 * w; k <= 2 * w; k++) {
      const j = i + k
      if (j < 0 || j >= n) continue
      const g = Math.exp(-0.5 * (k / w) ** 2)
      s += g * env[j]
    }
    // Sem dividir pela soma da janela (como no librosa): os ataques têm de pesar mais do que a penalização.
    local[i] = s / sd
  }
  const cum = new Float64Array(n)
  const back = new Int32Array(n).fill(-1)
  const lo = Math.round(period / 2), hi = Math.round(2 * period)
  for (let i = 0; i < n; i++) {
    let best = -Infinity, arg = -1
    for (let d = lo; d <= hi; d++) {
      const p = i - d
      if (p < 0) break
      const score = cum[p] - tightness * Math.log(d / period) ** 2
      if (score > best) { best = score; arg = p }
    }
    cum[i] = local[i] + (arg >= 0 ? Math.max(0, best) : 0)
    back[i] = arg >= 0 && best > 0 ? arg : -1
  }
  // Última batida: o maior máximo local de cum na última batida e meia.
  let last = n - 1
  let bestEnd = -Infinity
  for (let i = Math.max(0, n - Math.round(1.5 * period)); i < n; i++) {
    if (cum[i] > bestEnd) { bestEnd = cum[i]; last = i }
  }
  const out: number[] = []
  for (let i = last; i >= 0; i = back[i]) out.push(i)
  out.reverse()
  // Tira batidas fracas no início e no fim (silêncio antes e depois da música).
  const strong = out.map((f) => local[f])
  const thr = 0.25 * (strong.reduce((a, b) => a + b, 0) / Math.max(1, strong.length))
  let a = 0, b = out.length
  while (a < b && strong[a] < thr) a++
  while (b > a && strong[b - 1] < thr) b--
  return out.slice(a, b)
}

/** Ritmo utilizável (detetado com confiança suficiente)? */
export const beatUsable = (b: BeatInfo | null | undefined): b is BeatInfo => !!b && b.confidence >= CONFIDENCE_MIN

/**
 * Intervalo entre batidas (ou compassos) perto de `v`. Com várias músicas o andamento muda a
 * meio do vídeo; a mediana dos três intervalos à volta ignora o buraco ou a emenda entre elas.
 */
export function localGap(list: number[], v: number, fallback: number): number {
  let lo = 0, hi = list.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (list[mid] <= v) lo = mid; else hi = mid - 1
  }
  const gaps = [lo - 1, lo, lo + 1].filter((i) => i >= 0 && i + 1 < list.length).map((i) => list[i + 1] - list[i]).sort((a, b) => a - b)
  return gaps.length ? gaps[gaps.length === 3 ? 1 : 0] : fallback
}

/** Momentos (em segundos) das batidas até `until`. */
export function beatTimes(b: BeatInfo, until: number): number[] {
  return b.beats.filter((t) => t < until)
}

/** Momentos (em segundos) dos inícios de compasso até `until`. */
export function barTimes(b: BeatInfo, until: number): number[] {
  return beatTimes(b, until).filter((_, i) => (i - b.downbeat) % 4 === 0 && i >= b.downbeat)
}
