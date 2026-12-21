import { expect, it } from 'vitest'
import { soundEnd } from './beat-analysis'

const SR = 11025
const tone = (seconds: number, silence: number) => Float32Array.from({ length: (seconds + silence) * SR }, (_, i) => (i < seconds * SR ? 0.5 * Math.sin(i / 5) : 0))

it('soundEnd tira o silêncio do fim (deixa um quarto de segundo)', () => {
  expect(soundEnd(tone(10, 4), SR)).toBeCloseTo(10.25, 1)
  expect(soundEnd(tone(10, 0), SR)).toBeCloseTo(10, 1)
  expect(soundEnd(new Float32Array(SR * 3), SR)).toBe(3)
})
