import { useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Club } from '../../../shared/types'
import { checkAdmin, clientFor, loginErrorMessage } from '../supabase'
import { errorMessage } from '../errors'

type Props = {
  club: Club
  notice?: string
  demo: boolean
  onSignedIn: (sb: SupabaseClient, email: string) => void
  onDemo: () => void
  onChangeClub: () => void
}

export function LoginScreen({ club, notice, demo, onSignedIn, onDemo, onChangeClub }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(notice ?? null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) return setError('Escreve o email e a palavra-passe.')
    setBusy(true)
    setError(null)
    try {
      const sb = clientFor(club)
      const { error: err } = await sb.auth.signInWithPassword({ email: email.trim(), password })
      if (err) throw new Error(loginErrorMessage(err.message))
      const check = await checkAdmin(sb)
      if (!check.ok) throw new Error(check.message)
      setPassword('')
      onSignedIn(sb, check.email)
    } catch (e2) {
      setError(loginErrorMessage(errorMessage(e2)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="center-screen">
      <form className="panel login" onSubmit={submit}>
        <img src={club.logoDataUrl} alt="" className="logo-lg" />
        <h1 className="display small-display">{club.nome}</h1>
        <p className="muted">Entra com a tua conta do site do clube. Só a coordenação pode gerar a retrospetiva.</p>
        <label>Email<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></label>
        <label>Palavra-passe<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="alert error">{error}</p>}
        <button type="submit" className="btn primary block" disabled={busy}>{busy ? 'A entrar…' : 'Entrar'}</button>
        <div className="row between">
          <button type="button" className="link" onClick={onChangeClub}>Mudar de clube</button>
          {demo && <button type="button" className="link" onClick={onDemo}>Usar dados de exemplo</button>}
        </div>
      </form>
    </div>
  )
}
