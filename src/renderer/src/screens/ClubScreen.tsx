import { useState } from 'react'
import type { Club } from '../../../shared/types'
import { checkPublicKey, normalizeSupabaseUrl } from '../../../shared/club-validation'
import { errorMessage, isNetworkError, OFFLINE_MSG } from '../errors'

type Props = {
  clubs: Club[]
  notice?: string
  onPick: (club: Club) => void
  onChanged: () => Promise<unknown>
  version?: string
}

export function ClubScreen({ clubs, notice, onPick, onChanged, version }: Props) {
  const [adding, setAdding] = useState(clubs.length === 0)

  return (
    <div className="page">
      <header className="hero">
        <p className="kicker">Retrospetiva em Vídeo</p>
        <h1 className="display">Escolhe o clube</h1>
        <p className="muted">O vídeo usa os dados, o nome e o logo do clube que escolheres.</p>
      </header>

      {notice && <p className="alert error">{notice}</p>}

      <div className="club-grid">
        {clubs.map((c) => (
          <div key={c.id} className="club-card">
            <button type="button" className="club-main" onClick={() => onPick(c)}>
              <img src={c.logoDataUrl} alt="" className="club-logo" />
              <span className="club-name">{c.nome}</span>
              {c.siteUrl && <span className="club-site">{c.siteUrl}</span>}
            </button>
            {c.custom && (
              <button
                type="button"
                className="link danger small"
                onClick={async () => {
                  if (!window.confirm(`Remover "${c.nome}" deste computador? A sessão deste clube também é apagada.`)) return
                  await window.api.clubs.removeCustom(c.id)
                  await onChanged()
                }}
              >
                Remover
              </button>
            )}
          </div>
        ))}
        {!adding && (
          <button type="button" className="club-card club-add" onClick={() => setAdding(true)}>
            <span className="plus">+</span>
            <span className="club-name">Outro clube…</span>
          </button>
        )}
      </div>

      {adding && (
        <CustomClubForm
          onCancel={clubs.length ? () => setAdding(false) : undefined}
          onSaved={async (club) => {
            await onChanged()
            setAdding(false)
            onPick(club)
          }}
        />
      )}

      {version && <footer className="footer muted">Versão {version}</footer>}
    </div>
  )
}

function CustomClubForm({ onCancel, onSaved }: { onCancel?: () => void; onSaved: (club: Club) => void }) {
  const [nome, setNome] = useState('')
  const [url, setUrl] = useState('')
  const [key, setKey] = useState('')
  const [site, setSite] = useState('')
  const [logo, setLogo] = useState<{ path: string; dataUrl: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setError(null)
    const normUrl = normalizeSupabaseUrl(url)
    if (!nome.trim()) return setError('Escreve o nome do clube (aparece no vídeo).')
    if (!normUrl) return setError('O URL do Supabase não parece certo (ex.: https://abcdefgh.supabase.co).')
    const keyErr = checkPublicKey(key)
    if (keyErr) return setError(keyErr)

    setBusy(true)
    try {
      // Confirma que o URL e a chave funcionam antes de guardar.
      const res = await fetch(`${normUrl}/auth/v1/settings`, { headers: { apikey: key.trim() } })
      if (res.status === 401 || res.status === 403) throw new Error('O Supabase recusou a chave. Confirma que é a chave "anon public" deste projeto.')
      if (!res.ok) throw new Error(`O Supabase respondeu com erro (${res.status}). Confirma o URL.`)
      const club = await window.api.clubs.saveCustom({ nome, supabaseUrl: normUrl, anonKey: key, siteUrl: site, logoPath: logo?.path ?? null })
      onSaved(club)
    } catch (e) {
      const msg = errorMessage(e)
      setError(isNetworkError(msg) ? `${OFFLINE_MSG} (Ou o URL está errado.)` : msg)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel form-panel">
      <h2>Outro clube</h2>
      <p className="muted small">
        Pede ao responsável do site do clube o <strong>URL do projeto</strong> e a <strong>chave anon (pública)</strong>, que estão no
        Supabase em Project Settings → API. Nunca uses a chave <em>service_role</em> nem a secreta. Fica guardado só neste computador.
      </p>
      <div className="form-grid">
        <label>Nome do clube<input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Desbravadores de …" /></label>
        <label>Site do clube (opcional)<input value={site} onChange={(e) => setSite(e.target.value)} placeholder="clube.vercel.app" /></label>
        <label className="wide">URL do Supabase<input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcdefgh.supabase.co" spellCheck={false} /></label>
        <label className="wide">Chave anon (pública)<textarea value={key} onChange={(e) => setKey(e.target.value)} rows={3} spellCheck={false} placeholder="eyJhbGciOi…" /></label>
        <div className="wide logo-row">
          {logo ? <img src={logo.dataUrl} alt="" className="club-logo" /> : <div className="logo-placeholder">Sem logo<br /><span className="small">(usa o dos Desbravadores)</span></div>}
          <div className="row">
            <button
              type="button"
              className="btn secondary"
              onClick={async () => {
                try {
                  const r = await window.api.clubs.pickLogo()
                  if (r) setLogo(r)
                } catch (e) {
                  setError(errorMessage(e))
                }
              }}
            >
              Escolher logo…
            </button>
            {logo && <button type="button" className="link" onClick={() => setLogo(null)}>Tirar logo</button>}
          </div>
        </div>
      </div>
      {error && <p className="alert error">{error}</p>}
      <div className="row end">
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Cancelar</button>}
        <button type="button" className="btn primary" onClick={save} disabled={busy}>{busy ? 'A confirmar…' : 'Guardar e continuar'}</button>
      </div>
    </section>
  )
}
