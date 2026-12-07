import { detectBeat, type BeatInfo } from '../../shared/beat'

// Descodifica a música no Chromium (MP3/M4A), em mono a 11025 Hz, e deteta o ritmo.
// Uma música de 4 minutos demora cerca de 1 s (descodificar) + 0,2 s (analisar).

const SAMPLE_RATE = 11025

export async function analyzeBeat(url: string): Promise<BeatInfo | null> {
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
  return detectBeat(mono, audio.sampleRate)
}
