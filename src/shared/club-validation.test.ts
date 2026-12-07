import { describe, expect, it } from 'vitest'
import { checkPublicKey, normalizeSiteUrl, normalizeSupabaseUrl, projectRef } from './club-validation'

const jwt = (payload: object) =>
  `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.assinatura`

describe('normalizeSupabaseUrl', () => {
  it('aceita com e sem https e tira a barra', () => {
    expect(normalizeSupabaseUrl('abcd.supabase.co')).toBe('https://abcd.supabase.co')
    expect(normalizeSupabaseUrl(' https://abcd.supabase.co/ ')).toBe('https://abcd.supabase.co')
    expect(normalizeSupabaseUrl('https://abcd.supabase.co/rest/v1')).toBe('https://abcd.supabase.co')
  })
  it('recusa http (exceto localhost) e lixo', () => {
    expect(normalizeSupabaseUrl('http://abcd.supabase.co')).toBeNull()
    expect(normalizeSupabaseUrl('http://localhost:54321')).toBe('http://localhost:54321')
    expect(normalizeSupabaseUrl('')).toBeNull()
    expect(normalizeSupabaseUrl('não é url')).toBeNull()
  })
})

describe('projectRef', () => {
  it('usa a primeira parte do host', () => {
    expect(projectRef('https://ojzrwcpymqiolbvniibx.supabase.co')).toBe('ojzrwcpymqiolbvniibx')
  })
})

describe('checkPublicKey', () => {
  it('aceita a anon e a publishable', () => {
    expect(checkPublicKey(jwt({ role: 'anon' }))).toBeNull()
    expect(checkPublicKey('sb_publishable_abc123')).toBeNull()
  })
  it('recusa sempre a service_role e a secreta', () => {
    expect(checkPublicKey(jwt({ role: 'service_role' }))).toMatch(/service_role/)
    expect(checkPublicKey('sb_secret_abc')).toMatch(/secreta/)
  })
  it('recusa vazio e lixo', () => {
    expect(checkPublicKey('')).not.toBeNull()
    expect(checkPublicKey('abc')).not.toBeNull()
    expect(checkPublicKey(jwt({ role: 'authenticated' }))).not.toBeNull()
  })
})

describe('normalizeSiteUrl', () => {
  it('tira o protocolo e a barra final', () => {
    expect(normalizeSiteUrl('https://clube.vercel.app/')).toBe('clube.vercel.app')
    expect(normalizeSiteUrl('')).toBe('')
  })
})
