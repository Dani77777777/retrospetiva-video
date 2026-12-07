import { useEffect, useState } from 'react'
import type { UpdateStatus } from '../../shared/types'

/** Aviso de versão nova, no fundo da janela. Nunca interrompe: a pessoa escolhe quando. */
export function UpdateBanner() {
  const [s, setS] = useState<UpdateStatus>({ kind: 'idle' })
  const [hidden, setHidden] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    void window.api.updates.status().then(setS)
    return window.api.updates.onStatus((n) => { setS(n); setHidden(false) })
  }, [])

  if (hidden || (s.kind !== 'ready' && s.kind !== 'mac-available' && s.kind !== 'downloading')) return null
  if (s.kind === 'downloading') {
    return <div className="update-banner quiet">A descarregar a versão {s.version}… {s.percent}%</div>
  }
  return (
    <div className="update-banner">
      <span>
        <strong>Há uma versão nova ({s.version}).</strong>{' '}
        {s.kind === 'ready' ? 'Já está descarregada.' : 'Descarrega-a e instala-a por cima desta.'}
        {msg && <span className="muted"> {msg}</span>}
      </span>
      <div className="row">
        <button type="button" className="btn ghost small" onClick={() => setHidden(true)}>Mais tarde</button>
        {s.kind === 'ready' ? (
          <button
            type="button"
            className="btn primary small"
            onClick={async () => { if (!(await window.api.updates.install())) setMsg('Espera que a exportação acabe.') }}
          >
            Reiniciar e atualizar
          </button>
        ) : (
          <button type="button" className="btn primary small" onClick={() => void window.api.updates.openDownload()}>Descarregar</button>
        )}
      </div>
    </div>
  )
}
