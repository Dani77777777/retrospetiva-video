import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { EntryAccount } from '../../../shared/app-link'
import type { Club } from '../../../shared/types'
import { checkAdmin, clientFor, loginErrorMessage } from '../supabase'
import { errorMessage } from '../errors'

type Props = {
  club: Club
  account: EntryAccount
  /** Conta que está aberta agora, se houver outra. */
  currentEmail: string | null
  onSignedIn: (sb: SupabaseClient, email: string) => void
  /** sessionLost: a conta anterior já saiu e a nova não entrou. */
  onCancel: (sessionLost: boolean) => void
}

/**
 * Mostra sempre a conta antes de entrar: o link pode ter sido feito por outra pessoa, e
 * ninguém deve acabar numa conta que não é sua sem dar por isso.
 */
export function EntryDialog({ club, account, currentEmail, onSignedIn, onCancel }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** O código só serve uma vez: depois de usado (ou recusado), não vale a pena repetir. */
  const [spent, setSpent] = useState(false)
  const [sessionLost, setSessionLost] = useState(false)
  const name = account.name.trim() || account.email

  const enter = async () => {
    setBusy(true)
    setError(null)
    try {
      const sb = clientFor(club)
      const { error: err } = await sb.auth.verifyOtp({ token_hash: account.tokenHash, type: 'magiclink' })
      if (err) {
        if (!/expired|invalid/i.test(err.message)) throw new Error(loginErrorMessage(err.message))
        setSpent(true)
        throw new Error('Este pedido já foi usado ou passou do prazo. Volta a abrir a app a partir do site.')
      }
      setSpent(true)
      setSessionLost(true)
      const check = await checkAdmin(sb)
      if (!check.ok) throw new Error(check.message || 'Não consegui confirmar a conta.')
      onSignedIn(sb, check.email)
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="entry-title">
      <div className="modal panel login">
        <img src={club.logoDataUrl} alt="" className="logo-lg" />
        <h3 id="entry-title" style={{ textAlign: 'center' }}>Entrar como {name}?</h3>
        <p className="muted">{account.email}<br />{club.nome}</p>
        {currentEmail && <p className="muted">Vais sair da conta {currentEmail} nesta app.</p>}
        {error && <p className="alert error">{error}</p>}
        <button type="button" className="btn primary block" onClick={enter} disabled={busy || spent} autoFocus>{busy ? 'A entrar…' : 'Entrar'}</button>
        <button type="button" className="btn ghost" onClick={() => onCancel(sessionLost)} disabled={busy}>{spent ? 'Fechar' : 'Não sou eu'}</button>
      </div>
    </div>
  )
}
