import { detectBeat, type BeatInfo } from '../../shared/beat'

// Descodifica a música no Chromium (MP3/M4A), em mono a 11025 Hz, e deteta o ritmo.
// Uma música de 4 minutos demora cerca de 1 s (descodificar) + 0,2 s (analisar).

const SAMPLE_RATE = 11025

/** Ritmo e momento em que a música acaba mesmo (sem o silêncio do fim do ficheiro). */
export async function analyzeMusic(url: string): Promise<{ beat: BeatInfo | null; seconds: number }> {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Não consegui ler a música.')
  const data = await res.arrayBuffer()
  // Um OfflineAudioContext a 11025 Hz descodifica já com essa taxa (mais leve de analisar).
  const ctx = new OfflineAudioContext(1, 1, SAMPLE_RATE)
  const audio = await ctx.decodeAudioData(data)
  const n = audio.length
  const mono = new Float32Array(n)
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const ch = audio.getChannelData(c)
    for (let i = 0; i < n; i++) mono[i] += ch[i] / audio.numberOfChannels
  }
  // Deixa a interface respirar antes da análise.
  await new Promise((r) => setTimeout(r, 0))
  return { beat: detectBeat(mono, audio.sampleRate), seconds: soundEnd(mono, audio.sampleRate) }
}

/**
 * Onde acaba o som (segundos). Muitos ficheiros têm alguns segundos de silêncio no fim, que
 * deixariam um buraco antes da música seguinte.
 */
export function soundEnd(x: Float32Array, rate: number): number {
  const w = Math.round(rate / 20)
  const rms: number[] = []
  for (let i = 0; i < x.length; i += w) {
    let s = 0
    const end = Math.min(x.length, i + w)
    for (let j = i; j < end; j++) s += x[j] * x[j]
    rms.push(Math.sqrt(s / (end - i)))
  }
  const limit = rms.reduce((a, b) => Math.max(a, b), 0) * 0.01
  let last = rms.length - 1
  while (last > 0 && rms[last] <= limit) last--
  return last > 0 ? Math.min(x.length, (last + 1) * w + rate / 4) / rate : x.length / rate
}
