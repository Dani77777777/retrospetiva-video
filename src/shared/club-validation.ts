// Validação dos dados de um clube (URL do Supabase, chave pública e endereço do site).
// Lógica pura, testada em club-validation.test.ts.

/** "abcd.supabase.co", "https://abcd.supabase.co/" → "https://abcd.supabase.co". null se inválido. */
export function normalizeSupabaseUrl(input: string): string | null {
  let s = (input ?? '').trim()
  if (!s) return null
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`
  let u: URL
  try {
    u = new URL(s)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) return null
  if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null
  return `${u.protocol}//${u.host}`
}

/** Parte do host antes do primeiro ponto ("abcd" em abcd.supabase.co): identifica o projeto. */
export function projectRef(url: string): string {
  try {
    return new URL(url).host.split('.')[0].replace(/[^a-zA-Z0-9-]/g, '_')
  } catch {
    return 'clube'
  }
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
    const json = typeof atob === 'function' ? atob(padded) : Buffer.from(padded, 'base64').toString('utf8')
    return JSON.parse(json)
  } catch {
    return null
  }
}

/**
 * Confirma que a chave é a pública (anon ou "publishable"). Devolve a mensagem de erro,
 * ou null se estiver bem. A chave service_role / secret NUNCA é aceite.
 */
export function checkPublicKey(key: string): string | null {
  const k = (key ?? '').trim()
  if (!k) return 'Cola a chave anon (pública) do Supabase.'
  if (k.startsWith('sb_secret_')) return 'Essa é a chave secreta. Usa a chave pública (anon / publishable), nunca a secreta.'
  if (k.startsWith('sb_publishable_')) return null
  const payload = decodeJwtPayload(k)
  if (!payload) return 'A chave não parece certa. Copia a chave "anon public" em Project Settings → API.'
  if (payload.role === 'service_role') return 'Essa é a chave service_role. Usa a chave pública (anon), nunca a service_role.'
  if (payload.role !== 'anon') return 'A chave não é a pública (anon).'
  return null
}

/** "https://site.pt/" → "site.pt" (como aparece no vídeo). */
export function normalizeSiteUrl(input: string): string {
  return (input ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
}
