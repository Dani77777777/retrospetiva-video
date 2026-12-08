import { describe, expect, it } from 'vitest'
import { dHash, exposureStats, hamming, laplacianVariance, tiledSharpness, toGray } from './metrics'

const W = 96, H = 72

/** Imagem de teste: tabuleiro de xadrez (nítido) com um gradiente. */
function checker(cell = 6, gain = 1, offset = 0): Float32Array {
  const g = new Float32Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = ((Math.floor(x / cell) + Math.floor(y / cell)) % 2) * 0.6 + 0.2
    g[y * W + x] = Math.min(1, Math.max(0, (c + (x / W) * 0.1) * gain + offset))
  }
  return g
}
/** Desfoca com uma média 5×5 (imita uma foto tremida). */
function blur(g: Float32Array, r = 2): Float32Array {
  const o = new Float32Array(g.length)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0, n = 0
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const yy = Math.min(H - 1, Math.max(0, y + dy)), xx = Math.min(W - 1, Math.max(0, x + dx))
      s += g[yy * W + xx]; n++
    }
    o[y * W + x] = s / n
  }
  return o
}

describe('nitidez', () => {
  it('uma imagem desfocada tem muito menos variância do Laplaciano', () => {
    const sharp = laplacianVariance(checker(), W, H)
    const soft = laplacianVariance(blur(checker()), W, H)
    expect(soft).toBeLessThan(sharp * 0.25)
  })
})

describe('nitidez por blocos', () => {
  it('uma parede lisa grande não faz a foto nítida parecer tremida', () => {
    const wall = checker()
    for (let y = 0; y < H; y++) for (let x = 0; x < W * 0.7; x++) wall[y * W + x] = 0.8 // 70 % parede lisa
    const full = tiledSharpness(checker(), W, H)
    expect(tiledSharpness(wall, W, H)).toBeGreaterThan(full * 0.8)
    expect(laplacianVariance(wall, W, H)).toBeLessThan(laplacianVariance(checker(), W, H) * 0.5) // a medida global caía
  })
  it('tremida continua tremida', () => {
    expect(tiledSharpness(blur(checker()), W, H)).toBeLessThan(tiledSharpness(checker(), W, H) * 0.3)
  })
})

describe('exposição', () => {
  it('escura, normal e queimada', () => {
    expect(exposureStats(checker(6, 0.06)).mean).toBeLessThan(0.06)
    expect(exposureStats(checker(6, 0.06)).dark).toBeGreaterThan(0.9)
    expect(exposureStats(checker(6, 1, 0.6)).bright).toBeGreaterThan(0.4)
    const n = exposureStats(checker())
    expect(n.mean).toBeGreaterThan(0.3)
    expect(n.dark + n.bright).toBeLessThan(0.05)
  })
})

describe('dHash', () => {
  it('a mesma cena com outra luz ou desfocada fica perto; outra cena fica longe', () => {
    const a = dHash(checker(), W, H)
    expect(a).toHaveLength(16)
    expect(hamming(a, dHash(checker(6, 0.9, 0.05), W, H))).toBeLessThanOrEqual(6)
    expect(hamming(a, dHash(blur(checker()), W, H))).toBeLessThanOrEqual(10)
    expect(hamming(a, dHash(checker(17), W, H))).toBeGreaterThan(14)
  })
  it('hamming', () => {
    expect(hamming('00', '00')).toBe(0)
    expect(hamming('ff', '00')).toBe(8)
    expect(hamming('0f0f', '0000')).toBe(8)
  })
})

describe('toGray', () => {
  it('branco = 1, preto = 0', () => {
    const g = toGray(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1)
    expect(g[0]).toBeCloseTo(1)
    expect(g[1]).toBeCloseTo(0)
  })
})
