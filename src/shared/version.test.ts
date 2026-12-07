import { describe, expect, it } from 'vitest'
import { isNewer } from './version'

describe('isNewer', () => {
  it('compara versões por número, não por texto', () => {
    expect(isNewer('v0.1.1', '0.1.0')).toBe(true)
    expect(isNewer('1.10.0', '1.9.3')).toBe(true)
    expect(isNewer('0.1.0', '0.1.0')).toBe(false)
    expect(isNewer('0.0.9', '0.1.0')).toBe(false)
  })
})
