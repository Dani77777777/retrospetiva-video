import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Club } from '../../shared/types'
import { errorMessage, isNetworkError, OFFLINE_MSG } from './errors'

// Um cliente Supabase por clube, com a sessão guardada pelo processo principal
// (um ficheiro por clube, para cada clube ter o seu login).

const clients = new Map<string, SupabaseClient>()

export function clientFor(club: Club): SupabaseClient {
  const key = `${club.id}|${club.supabaseUrl}|${club.anonKey}`
  let c = clients.get(key)
  if (!c) {
    c = createClient(club.supabaseUrl, club.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 'sessao',
        storage: {
          getItem: (k) => window.api.session.get(club.id, k),
          setItem: (k, v) => window.api.session.set(club.id, k, v),
          removeItem: (k) => window.api.session.remove(club.id, k),
        },
      },
    })
    clients.set(key, c)
  }
  return c
}

export type AdminCheck = { ok: true; email: string } | { ok: false; message: string; signedOut: boolean }

/**
 * Confirma que a conta com sessão é da coordenação real do clube, como o site faz
 * no separador Retrospetiva (profiles.role = 'coordenador', sem contar os ajudantes).
 */
export async function checkAdmin(sb: SupabaseClient): Promise<AdminCheck> {
  const { data: { session } } = await sb.auth.getSession()
  if (!session) return { ok: false, message: '', signedOut: true }

  const { data, error } = await sb.rpc('get_my_real_role')
  if (error) {
    const msg = errorMessage(error)
    if (isNetworkError(msg)) return { ok: false, message: OFFLINE_MSG, signedOut: false }
    if (/jwt|token|refresh/i.test(msg)) {
      await sb.auth.signOut({ scope: 'local' })
      return { ok: false, message: 'A sessão expirou. Entra outra vez.', signedOut: true }
    }
    return { ok: false, message: `Não consegui confirmar o cargo da conta (${msg}).`, signedOut: false }
  }
  if (data !== 'coordenador') {
    await sb.auth.signOut({ scope: 'local' })
    return {
      ok: false,
      signedOut: true,
      message: 'Esta conta não é da coordenação do clube. Só a coordenação pode gerar a retrospetiva (como no site, em Gestão → Retrospetiva).',
    }
  }
  return { ok: true, email: session.user.email ?? '' }
}

/** Mensagem do login em português. */
export function loginErrorMessage(raw: string): string {
  if (isNetworkError(raw)) return OFFLINE_MSG
  if (/invalid login credentials/i.test(raw)) return 'Email ou palavra-passe errados.'
  if (/email not confirmed/i.test(raw)) return 'Este email ainda não foi confirmado. Abre o link que o site enviou por email.'
  if (/invalid api key|no api key/i.test(raw)) return 'A chave anon deste clube não é aceite pelo Supabase. Confirma a chave do clube.'
  if (/rate limit|too many/i.test(raw)) return 'Demasiadas tentativas. Espera um pouco e tenta de novo.'
  if (/database error granting user|database error/i.test(raw)) {
    return 'A palavra-passe está certa, mas o servidor do clube não conseguiu abrir a sessão (erro na base de dados do Supabase). Experimenta entrar no site do clube: se também falhar, o problema está no Supabase e não nesta app.'
  }
  return raw
}
