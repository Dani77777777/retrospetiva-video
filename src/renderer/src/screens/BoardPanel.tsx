import { shortName } from '../../../shared/highlights'
import type { BoardState } from '../photos/useBoard'

/** Direção do clube: quem aparece (do site) e a foto de grupo (deste computador). */
export function BoardPanel({ board: b, disabled }: { board: BoardState; disabled: boolean }) {
  return (
    <section className="panel board-panel">
      <h2>Direção do clube</h2>
      {b.loading ? (
        <p className="muted small">A carregar a direção…</p>
      ) : b.people.length > 0 ? (
        <>
          <p className="muted small">Do site do clube. Tira quem não deve aparecer.</p>
          <ul className="board-list">
            {b.people.map((p) => {
              const src = p.avatar_url ? b.avatars[p.avatar_url] : undefined
              return (
                <li key={p.user_id}>
                  <label className="check">
                    <input type="checkbox" checked={!b.hidden.includes(p.user_id)} disabled={disabled} onChange={() => b.toggle(p.user_id)} />
                    {src ? <img src={src} alt="" /> : <span className="board-initial" aria-hidden>{(p.name ?? '?').trim().charAt(0).toUpperCase()}</span>}
                    <span>
                      <strong>{shortName(p.name)}</strong>
                      <span className="muted small block">{p.title ?? 'Coordenação'}{!src && ' · sem foto no site'}</span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        !b.error && <p className="muted small">O site não tem ninguém na direção neste ano. Podes usar só a foto de grupo.</p>
      )}
      {b.error && <p className="alert error small">Não consegui ler a direção no site: {b.error}</p>}

      {b.photoUrl && <img className="board-photo" src={b.photoUrl} alt="Foto de grupo da direção" />}
      {b.photoMissing && <p className="alert warn small">A foto de grupo ({b.photo?.name}) já não está no sítio onde estava. Escolhe-a outra vez.</p>}
      {b.photoError && <p className="alert error small">A foto de grupo não abriu: {b.photoError}</p>}
      <div className="row">
        <button type="button" className="btn secondary small" disabled={disabled || b.loading || b.preparing} onClick={() => void b.choosePhoto()}>
          {b.preparing ? 'A preparar a foto…' : b.photo ? 'Trocar foto de grupo…' : 'Escolher foto de grupo…'}
        </button>
        {b.photo && <button type="button" className="btn ghost small" disabled={disabled || b.preparing} onClick={b.removePhoto}>Tirar</button>}
      </div>
      {b.photoUrl && b.people.length > 0 && (
        <label className="check board-only">
          <input type="checkbox" checked={b.onlyPhoto} disabled={disabled} onChange={(e) => b.setOnlyPhoto(e.target.checked)} />
          Mostrar só a foto de grupo
        </label>
      )}
    </section>
  )
}
