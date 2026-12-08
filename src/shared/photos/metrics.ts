// Métricas do nível 1 (sem IA), calculadas sobre a foto reduzida. Lógica pura
// (testada em metrics.test.ts); quem lê os píxeis é o worker da análise.

/** RGBA → luminância 0..1 (Rec. 709). */
export function toGray(rgba: Uint8ClampedArray, w: number, h: number): Float32Array {
  const g = new Float32Array(w * h)
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255
  return g
}

/**
 * Nitidez: variância do Laplaciano (4 vizinhos). Foto tremida ou desfocada = poucas
 * arestas = variância baixa. Depende do tamanho da imagem: comparar sempre ao mesmo tamanho.
 */
export function laplacianVariance(g: Float32Array, w: number, h: number): number {
  let sum = 0, sum2 = 0, n = 0
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const v = g[i - w] + g[i + w] + g[i - 1] + g[i + 1] - 4 * g[i]
      sum += v; sum2 += v * v; n++
    }
  }
  if (!n) return 0
  const m = sum / n
  return sum2 / n - m * m
}

/** Exposição: média e fração de píxeis quase pretos / quase brancos. */
export function exposureStats(g: Float32Array): { mean: number; dark: number; bright: number } {
  let s = 0, d = 0, b = 0
  for (let i = 0; i < g.length; i++) {
    const v = g[i]
    s += v
    if (v < 0.06) d++
    else if (v > 0.96) b++
  }
  const n = g.length || 1
  return { mean: s / n, dark: d / n, bright: b / n }
}

/**
 * dHash de 64 bits (hash percetual): reduz a 9×8 e compara cada píxel com o da direita.
 * Fotos quase iguais (rajadas) têm hashes a poucos bits de distância.
 */
export function dHash(g: Float32Array, w: number, h: number): string {
  const W = 9, H = 8
  const small = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor((x * w) / W), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / W))
      const y0 = Math.floor((y * h) / H), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / H))
      let s = 0, n = 0
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { s += g[yy * w + xx]; n++ }
      small[y * W + x] = s / n
    }
  }
  let hex = ''
  for (let y = 0; y < H; y++) {
    let byte = 0
    for (let x = 0; x < 8; x++) byte = (byte << 1) | (small[y * W + x] > small[y * W + x + 1] ? 1 : 0)
    hex += byte.toString(16).padStart(2, '0')
  }
  return hex
}

/** Bits diferentes entre dois dHash (0 = iguais, 64 = opostos). */
export function hamming(a: string, b: string): number {
  if (a.length !== b.length) return 64
  let d = 0
  for (let i = 0; i < a.length; i += 2) {
    let x = parseInt(a.slice(i, i + 2), 16) ^ parseInt(b.slice(i, i + 2), 16)
    while (x) { d += x & 1; x >>= 1 }
  }
  return d
}

/**
 * Nitidez nas zonas com detalhe: divide a imagem em 6×6 blocos, calcula a variância do
 * Laplaciano de cada um e devolve o percentil 90. Uma parede lisa grande não faz uma foto
 * nítida parecer tremida; uma foto tremida tem todos os blocos moles.
 */
export function tiledSharpness(g: Float32Array, w: number, h: number, grid = 6): number {
  const vals: number[] = []
  const tw = Math.floor(w / grid), th = Math.floor(h / grid)
  if (tw < 8 || th < 8) return laplacianVariance(g, w, h)
  for (let ty = 0; ty < grid; ty++) {
    for (let tx = 0; tx < grid; tx++) {
      let sum = 0, sum2 = 0, n = 0
      const x0 = Math.max(1, tx * tw), x1 = Math.min(w - 1, (tx + 1) * tw)
      const y0 = Math.max(1, ty * th), y1 = Math.min(h - 1, (ty + 1) * th)
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * w + x
          const v = g[i - w] + g[i + w] + g[i - 1] + g[i + 1] - 4 * g[i]
          sum += v; sum2 += v * v; n++
        }
      }
      if (n) vals.push(sum2 / n - (sum / n) ** 2)
    }
  }
  vals.sort((a, b) => a - b)
  return vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.9))]
}
