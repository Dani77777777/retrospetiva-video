import { useEffect, useMemo, useRef, useState } from 'react'
import type { ClubEvent, PhotoEntry, PhotoLibrary } from '../../../shared/photos/types'
import { formatEventDate } from '../../../shared/photos/dates'
import { autoSelect, eventPhotos, setSelection } from '../../../shared/photos/library'
import { FLAG_LABELS, scoreEvent, type Scored } from '../../../shared/photos/score'
import { AI_FLAG_LABELS, aiValid, PROVIDER_INFO } from '../../../shared/photos/ai'
import { analysePhotos, needsAnalysis } from './analysis'
import { runAiScoring, suggestEventCaption, type AiTarget } from './ai'
import { AiPanel, useAiSettings, type AiChoice } from './AiPanel'
import { Thumb } from './Thumb'

type Props = {
  library: PhotoLibrary
  events: ClubEvent[]
  missing: Set<string>
  timeZone: string
  update: (fn: (lib: PhotoLibrary) => PhotoLibrary) => void
}

const fmtScore = (n: number) => n.toLocaleString('pt-PT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Escolher as fotos de cada evento para o vídeo (nível 1 + revisão do admin). */
export function ReviewView({ library, events, missing, timeZone, update }: Props) {
  const withPhotos = useMemo(() => events.filter((e) => library.photos.some((p) => p.eventId === e.id)), [events, library.photos])
  const [eventId, setEventId] = useState<string | null>(withPhotos[0]?.id ?? null)
  const [run, setRun] = useState<{ done: number; total: number; errors: number } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [showRejected, setShowRejected] = useState(false)
  const ai = useAiSettings()
  const [aiRun, setAiRun] = useState<{ done: number; total: number } | null>(null)
  const aiAbort = useRef<AbortController | null>(null)
  /** Aviso antes de enviar fotos para a nuvem. */
  const [confirm, setConfirm] = useState<{ count: number; what: string; choice: AiChoice; go: () => void } | null>(null)
  const [captionBusy, setCaptionBusy] = useState(false)

  useEffect(() => { if (!eventId || !withPhotos.some((e) => e.id === eventId)) setEventId(withPhotos[0]?.id ?? null) }, [withPhotos, eventId])

  const pending = useMemo(() => library.photos.filter((p) => p.eventId && !missing.has(p.id) && needsAnalysis(p)), [library.photos, missing])

  const analyse = async () => {
    if (!pending.length || run) return
    const ctrl = new AbortController()
    abort.current = ctrl
    setRun({ done: 0, total: pending.length, errors: 0 })
    let errors = 0
    await analysePhotos(pending, {
      signal: ctrl.signal,
      onResult: (id, a) => {
        if (!a) { errors++; return }
        update((lib) => ({ ...lib, photos: lib.photos.map((p) => (p.id === id ? { ...p, analysis: a } : p)) }))
      },
      onProgress: (done, total) => setRun({ done, total, errors }),
    })
    setRun(null)
    abort.current = null
    // Pré-seleção nos eventos em que o admin ainda não mexeu.
    update((lib) => autoSelect(lib, events.map((e) => e.id)))
    if (ctrl.signal.aborted) setMsg('Análise cancelada. As fotos já analisadas ficam guardadas.')
    else if (errors) setMsg(`${errors} ${errors === 1 ? 'foto não abriu' : 'fotos não abriram'} (formato não suportado ou ficheiro estragado).`)
  }

  // Analisar sozinho ao abrir, se houver fotos por analisar.
  useEffect(() => { if (pending.length && !run) void analyse() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { abort.current?.abort(); aiAbort.current?.abort() }, [])

  // Fotos para a IA: as candidatas e as escolhidas de cada evento, ainda sem nota deste modelo.
  const aiTargets = useMemo<AiTarget[]>(() => {
    const c = ai.choice
    if (!c) return []
    const out: AiTarget[] = []
    for (const e of withPhotos) {
      const list = eventPhotos(library, e.id)
      const sc = scoreEvent(list, library.settings.maxCandidates)
      const chosenIds = library.selection[e.id]?.chosen ?? []
      for (const p of list) {
        if (!p.analysis || missing.has(p.id)) continue
        if (!sc.get(p.id)?.candidate && !chosenIds.includes(p.id)) continue
        if (aiValid(p) && p.ai!.provider === c.provider && p.ai!.model === c.model) continue
        out.push({ photo: p, event: { title: e.title, date: formatEventDate(e, timeZone) } })
      }
    }
    return out
  }, [ai.choice, withPhotos, library, missing, timeZone])

  const scoreWithAi = async (choice: AiChoice, targets: AiTarget[]) => {
    if (aiRun || !targets.length) return
    const ctrl = new AbortController()
    aiAbort.current = ctrl
    setMsg(null)
    setAiRun({ done: 0, total: targets.length })
    const r = await runAiScoring(targets, {
      provider: choice.provider,
      model: choice.model,
      signal: ctrl.signal,
      onResult: (id, a) => update((lib) => ({ ...lib, photos: lib.photos.map((p) => (p.id === id ? { ...p, ai: a } : p)) })),
      onProgress: (done, total) => setAiRun({ done, total }),
    })
    setAiRun(null)
    aiAbort.current = null
    // A nota final mudou: volta a pré-selecionar nos eventos em que o admin ainda não mexeu.
    update((lib) => autoSelect(lib, events.map((e) => e.id)))
    const parts: string[] = []
    if (r.cancelled) parts.push('Avaliação cancelada.')
    if (r.stopped) parts.push(`A IA parou: ${r.stopped} As fotos que faltavam ficam só com a nota básica.`)
    if (r.scored) parts.push(`A IA avaliou ${r.scored} ${r.scored === 1 ? 'foto' : 'fotos'}.`)
    if (r.skipped && !r.stopped) parts.push(`${r.skipped} ${r.skipped === 1 ? 'ficou' : 'ficaram'} só com a nota básica (a IA não deu uma resposta válida).`)
    if (r.scored) parts.push('Nos eventos em que já tinhas mexido, a escolha ficou como estava (usa "Refazer a pré-seleção" para a refazer).')
    setMsg(parts.join(' '))
  }

  /** Pede confirmação se as fotos vão sair do computador. */
  const withConsent = (choice: AiChoice, count: number, what: string, go: () => void) => {
    if (choice.cloud) setConfirm({ count, what, choice, go })
    else go()
  }

  const event = withPhotos.find((e) => e.id === eventId) ?? null
  const photos = useMemo(() => (event ? eventPhotos(library, event.id) : []), [library, event])
  const scored = useMemo(() => scoreEvent(photos, library.settings.maxCandidates), [photos, library.settings.maxCandidates])
  const sel = (event && library.selection[event.id]) || { chosen: [], cover: null }
  const max = library.settings.maxPerEvent
  const byId = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos])
  const chosen = sel.chosen.map((id) => byId.get(id)).filter((p): p is PhotoEntry => !!p)
  const sorted = (list: PhotoEntry[]) => list.sort((a, b) => scored.get(b.id)!.score - scored.get(a.id)!.score)
  const candidates = sorted(photos.filter((p) => scored.get(p.id)?.candidate && !sel.chosen.includes(p.id)))
  const rejected = sorted(photos.filter((p) => scored.get(p.id)?.flags.length && !sel.chosen.includes(p.id)))
  const notAnalysed = photos.filter((p) => !p.analysis && !sel.chosen.includes(p.id))
  const others = sorted(photos.filter((p) => p.analysis && !scored.get(p.id)?.candidate && !scored.get(p.id)?.flags.length && !sel.chosen.includes(p.id)))

  const setSel = (chosenIds: string[], cover = sel.cover) => event && update((lib) => setSelection(lib, event.id, { chosen: chosenIds, cover }))
  const setCaption = (caption: string) => event && update((lib) => ({ ...lib, selection: { ...lib.selection, [event.id]: { ...(lib.selection[event.id] ?? { chosen: [] }), caption: caption || null } } }))
  const suggestCaption = (choice: AiChoice) => {
    if (!event || !chosen.length) return
    withConsent(choice, Math.min(3, chosen.length), 'para sugerir a frase deste evento', async () => {
      setCaptionBusy(true)
      setMsg(null)
      const ordered = [...chosen].sort((a, b) => (a.id === sel.cover ? -1 : b.id === sel.cover ? 1 : 0))
      const r = await suggestEventCaption(ordered, { title: event.title, date: formatEventDate(event, timeZone), location: event.location }, choice.provider, choice.model)
      setCaptionBusy(false)
      if (r.ok) setCaption(r.value)
      else setMsg(`Não foi possível sugerir a frase: ${r.message}`)
    })
  }
  const add = (id: string) => {
    if (sel.chosen.length >= max) { setMsg(`No máximo ${max} fotos por evento. Tira uma primeiro (ou muda o máximo).`); return }
    setMsg(null)
    setSel([...sel.chosen, id])
  }
  const remove = (id: string) => setSel(sel.chosen.filter((x) => x !== id))
  const move = (id: string, to: number) => {
    const list = sel.chosen.filter((x) => x !== id)
    list.splice(Math.max(0, Math.min(list.length, to)), 0, id)
    setSel(list)
  }
  const dragId = useRef<string | null>(null)

  return (
    <div className="photos">
      <aside className="panel photos-side">
        <h2>Eventos</h2>
        {withPhotos.length === 0 && <p className="muted small">Ainda não há fotos marcadas em nenhum evento. Volta a "1. Marcar eventos".</p>}
        {withPhotos.map((e) => {
          const n = library.photos.filter((p) => p.eventId === e.id).length
          const k = library.selection[e.id]?.chosen.length ?? 0
          return (
            <button key={e.id} type="button" className={`filter ${e.id === eventId ? 'active' : ''}`} onClick={() => setEventId(e.id)}>
              <span className="filter-label">{e.title}<span className="filter-sub">{formatEventDate(e, timeZone)} · {n} {n === 1 ? 'foto' : 'fotos'}</span></span>
              <span className={`filter-n ${k ? 'ok' : ''}`}>{k}/{max}</span>
            </button>
          )
        })}
        <h2 className="side-h">Seleção automática</h2>
        <AiPanel ai={ai} disabled={!!aiRun} />
        <h2 className="side-h">Definições</h2>
        <label className="setting">Fotos por evento no vídeo
          <input type="number" min={1} max={12} value={max} onChange={(e) => update((l) => ({ ...l, settings: { ...l.settings, maxPerEvent: Math.max(1, Math.min(12, Number(e.target.value) || 4)) } }))} />
        </label>
        <label className="setting">Candidatas por evento
          <input type="number" min={5} max={80} value={library.settings.maxCandidates} onChange={(e) => update((l) => ({ ...l, settings: { ...l.settings, maxCandidates: Math.max(5, Math.min(80, Number(e.target.value) || 30)) } }))} />
        </label>
        <button
          type="button"
          className="btn ghost small"
          onClick={() => update((lib) => autoSelect({ ...lib, selection: Object.fromEntries(Object.entries(lib.selection).map(([k, v]) => [k, { ...v, auto: true }])) }, events.map((e) => e.id)))}
          title="Volta a escolher automaticamente em todos os eventos (perde as escolhas feitas à mão)"
        >
          Refazer a pré-seleção
        </button>
      </aside>

      <section className="panel photos-main">
        <div className="row between">
          <div>
            {event ? (
              <>
                <h2 style={{ marginBottom: 4 }}>{event.title}</h2>
                <span className="muted small">{formatEventDate(event, timeZone)}{event.location ? ` · ${event.location}` : ''}</span>
              </>
            ) : <h2>Escolher para o vídeo</h2>}
          </div>
          <div className="row">
            {run ? (
              <>
                <span className="muted small">A analisar {run.done} de {run.total}…</span>
                <div className="progress mini"><div className="progress-bar" style={{ width: `${(run.done / run.total) * 100}%` }} /></div>
                <button type="button" className="btn ghost small" onClick={() => abort.current?.abort()}>Cancelar</button>
              </>
            ) : pending.length ? (
              <button type="button" className="btn primary" onClick={() => void analyse()}>Analisar {pending.length} {pending.length === 1 ? 'foto' : 'fotos'}</button>
            ) : aiRun ? (
              <>
                <span className="muted small">A IA está a avaliar {aiRun.done} de {aiRun.total}…</span>
                <div className="progress mini"><div className="progress-bar" style={{ width: `${(aiRun.done / aiRun.total) * 100}%` }} /></div>
                <button type="button" className="btn ghost small" onClick={() => aiAbort.current?.abort()}>Cancelar</button>
              </>
            ) : ai.choice ? (
              aiTargets.length ? (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => { const c = ai.choice!; const t = aiTargets; withConsent(c, t.length, 'para a IA as avaliar', () => void scoreWithAi(c, t)) }}
                >
                  Avaliar {aiTargets.length} {aiTargets.length === 1 ? 'foto' : 'fotos'} com IA
                </button>
              ) : <span className="muted small">Todas analisadas · avaliadas pela IA</span>
            ) : (
              <span className="muted small">Todas analisadas</span>
            )}
          </div>
        </div>
        {msg && <p className="alert warn small">{msg}</p>}

        {event && (
          <>
            <div className="caption-row">
              <label><span>Frase do evento no vídeo <span className="muted">(opcional)</span></span>
                <input type="text" maxLength={140} value={sel.caption ?? ''} placeholder="Ex.: Um dia cheio de alegria e amizade." onChange={(e) => setCaption(e.target.value)} />
              </label>
              {ai.choice && (
                <button type="button" className="btn ghost small" disabled={captionBusy || !!aiRun || !chosen.length} onClick={() => suggestCaption(ai.choice!)} title={chosen.length ? 'A IA vê as fotos escolhidas e sugere uma frase (podes editá-la)' : 'Escolhe primeiro as fotos do evento'}>
                  {captionBusy ? 'A pensar…' : 'Sugerir com IA'}
                </button>
              )}
            </div>
            <h3 className="review-h">No vídeo <span className="muted">({chosen.length}/{max})</span> <span className="muted small">· arrasta para mudar a ordem · ★ = capa</span></h3>
            <div className="review-row">
              {chosen.length === 0 && <p className="muted small">Nenhuma foto escolhida. Clica nas candidatas para as pôr no vídeo.</p>}
              {chosen.map((p, i) => (
                <div key={p.id} className="tile-card review">
                <div
                  className={`tile review ${sel.cover === p.id ? 'cover' : ''}`}
                  draggable
                  onDragStart={() => { dragId.current = p.id }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => { if (dragId.current && dragId.current !== p.id) move(dragId.current, i); dragId.current = null }}
                  title={p.name}
                >
                  <Thumb photo={p} missing={missing.has(p.id)} />
                  <span className="tile-order">{i + 1}</span>
                  <ScoreBadge s={scored.get(p.id)} photo={p} />
                  <div className="tile-tools">
                    <button type="button" title="Capa do evento" className={sel.cover === p.id ? 'on' : ''} onClick={() => setSel(sel.chosen, p.id)}>★</button>
                    <button type="button" title="Mais cedo" disabled={i === 0} onClick={() => move(p.id, i - 1)}>←</button>
                    <button type="button" title="Mais tarde" disabled={i === chosen.length - 1} onClick={() => move(p.id, i + 1)}>→</button>
                    <button type="button" title="Tirar do vídeo" onClick={() => remove(p.id)}>✕</button>
                  </div>
                </div>
                <AiReason photo={p} />
                </div>
              ))}
            </div>

            <h3 className="review-h">Candidatas <span className="muted small">· as melhores{photos.some((p) => aiValid(p)) ? ' (nota básica + IA)' : ' do nível 1'} · clica para pôr no vídeo</span></h3>
            <PickGrid list={candidates} scored={scored} missing={missing} onPick={add} empty={notAnalysed.length ? 'A análise ainda não acabou.' : 'Não há mais candidatas.'} />
            {others.length > 0 && (
              <>
                <h3 className="review-h">Outras <span className="muted small">· sem nada contra, mas abaixo das candidatas</span></h3>
                <PickGrid list={others} scored={scored} missing={missing} onPick={add} />
              </>
            )}
            {notAnalysed.length > 0 && (
              <>
                <h3 className="review-h">Por analisar <span className="muted small">({notAnalysed.length})</span></h3>
                <PickGrid list={notAnalysed} scored={scored} missing={missing} onPick={add} />
              </>
            )}
            {rejected.length > 0 && (
              <>
                <button type="button" className="link review-h" onClick={() => setShowRejected((v) => !v)}>
                  {showRejected ? '▾' : '▸'} Postas de parte ({rejected.length}): tremidas, escuras, queimadas ou repetidas
                </button>
                {showRejected && <PickGrid list={rejected} scored={scored} missing={missing} onPick={add} />}
              </>
            )}
          </>
        )}
      </section>

      {confirm && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal panel">
            <h3>Enviar fotos para a nuvem?</h3>
            <p>
              As fotos vão ser enviadas para <strong>{confirm.choice.service}</strong> ({confirm.count} {confirm.count === 1 ? 'foto' : 'fotos'} {confirm.what}). Continuar?
            </p>
            <p className="muted small">
              Vão reduzidas (1024 px), sem a localização nem outros dados da câmara. Usa a chave de um plano pago: nas versões grátis, o serviço pode usar as fotos para treinar a IA.
              Modelo: {confirm.choice.model} ({PROVIDER_INFO[confirm.choice.provider].label}).
            </p>
            <div className="row end">
              <button type="button" className="btn ghost" onClick={() => setConfirm(null)}>Não enviar</button>
              <button type="button" className="btn primary" onClick={() => { const go = confirm.go; setConfirm(null); go() }}>Enviar e avaliar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** Nota e razão da IA por baixo da foto. */
function AiReason({ photo }: { photo: PhotoEntry }) {
  if (!aiValid(photo)) return null
  const a = photo.ai!
  const flags = a.flags.map((f) => AI_FLAG_LABELS[f]).join(', ')
  return (
    <p className="ai-reason" title={`IA (${a.model}): ${a.score}/10 · ${a.reason}${flags ? ` · ${flags}` : ''}`}>
      <strong>IA {fmtScore(a.score)}</strong> {a.reason}
    </p>
  )
}

function ScoreBadge({ s, photo }: { s?: Scored; photo: PhotoEntry }) {
  if (!photo.analysis || !s) return null
  const faces = photo.analysis.faces
  return (
    <span
      className={`score-badge ${s.flags.length ? 'bad' : ''} ${s.ai !== null ? 'ai' : ''}`}
      title={s.flags.length ? s.flags.map((f) => FLAG_LABELS[f]).join(', ') : s.ai !== null ? `Nota final ${fmtScore(s.score)} (básica ${fmtScore(s.level1)} + IA ${fmtScore(s.ai)})` : `Nota ${fmtScore(s.score)}`}
    >
      {s.flags.length ? FLAG_LABELS[s.flags[0]] : fmtScore(s.score)}
      {faces ? <span className="faces">· {faces} {faces === 1 ? 'cara' : 'caras'}</span> : null}
    </span>
  )
}

function PickGrid({ list, scored, missing, onPick, empty }: { list: PhotoEntry[]; scored: Map<string, Scored>; missing: Set<string>; onPick: (id: string) => void; empty?: string }) {
  if (!list.length) return empty ? <p className="muted small">{empty}</p> : null
  return (
    <div className="pick-grid">
      {list.map((p) => (
        <div key={p.id} className="tile-card">
          <button type="button" className="tile pick" onClick={() => onPick(p.id)} title={`${p.name} · clica para pôr no vídeo`}>
            <Thumb photo={p} missing={missing.has(p.id)} />
            <ScoreBadge s={scored.get(p.id)} photo={p} />
          </button>
          <AiReason photo={p} />
        </div>
      ))}
    </div>
  )
}
