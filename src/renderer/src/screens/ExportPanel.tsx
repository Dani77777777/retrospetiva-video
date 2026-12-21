import { useEffect, useRef, useState } from 'react'
import type { RenderProgress } from '../../../shared/types'
import type { VideoProps } from '../../../remotion/props'
import { formatDuration, FPS } from '../../../remotion/timeline'
import { musicMissing, musicSeconds } from '../../../remotion/music'
import { errorMessage } from '../errors'

type Props = {
  videoProps: VideoProps
  totalFrames: number
  fileName: string
  onBusy: (busy: boolean) => void
  /** Motivo para ainda não deixar exportar (ex.: fotos a preparar). */
  blocked?: string | null
}

type State =
  | { kind: 'idle' }
  | { kind: 'confirm-short' }
  | { kind: 'rendering'; output: string; progress: RenderProgress | null; started: number; cancelling: boolean }
  | { kind: 'done'; output: string; seconds: number }
  | { kind: 'error'; message: string }

const secs = (s: number) => formatDuration(Math.round(s * FPS))

const STAGES: Record<RenderProgress['stage'], string> = {
  preparar: 'A preparar…',
  fotogramas: 'A desenhar os fotogramas…',
  codificar: 'A codificar o vídeo…',
  juntar: 'A juntar o som e o vídeo…',
}

export function ExportPanel({ videoProps, totalFrames, fileName, onBusy, blocked }: Props) {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [, tick] = useState(0)
  const startedRef = useRef(0)

  useEffect(() => window.api.render.onProgress((p) => {
    setState((s) => (s.kind === 'rendering' ? { ...s, progress: p } : s))
  }), [])

  // Atualiza o "faltam cerca de…" a cada segundo.
  useEffect(() => {
    if (state.kind !== 'rendering') return
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [state.kind])

  useEffect(() => { onBusy(state.kind === 'rendering') }, [state.kind, onBusy])

  const begin = async () => {
    const output = await window.api.render.chooseOutput(fileName)
    if (!output) { setState({ kind: 'idle' }); return }
    startedRef.current = Date.now()
    setState({ kind: 'rendering', output, progress: null, started: startedRef.current, cancelling: false })
    try {
      const r = await window.api.render.start(videoProps, output)
      setState({ kind: 'done', output: r.output, seconds: r.seconds })
    } catch (e) {
      const msg = errorMessage(e)
      setState(/CANCELADO/.test(msg) ? { kind: 'idle' } : { kind: 'error', message: msg })
    }
  }

  const music = videoProps.music
  const missing = music ? musicMissing(music.tracks, totalFrames) : 0

  const onExport = () => {
    if (missing > 0) setState({ kind: 'confirm-short' })
    else void begin()
  }

  return (
    <>
      <button type="button" className="btn primary export-btn" onClick={onExport} disabled={state.kind === 'rendering' || !!blocked}>
        {blocked ?? 'Exportar MP4'}
      </button>
      <p className="muted small center">
        {videoProps.format === 'portrait' ? '1080×1920 (vertical)' : '1920×1080'} · {formatDuration(totalFrames)} · {music ? 'com música' : 'sem música'}
      </p>

      {state.kind === 'confirm-short' && music && (
        <Modal>
          <h3>A música não chega ao fim do vídeo</h3>
          <p>
            {music.tracks.length > 1 ? 'As músicas duram' : 'A música dura'} <strong>{secs(musicSeconds(music.tracks))}</strong> e o vídeo <strong>{formatDuration(totalFrames)}</strong>.
            Os últimos <strong>{secs(missing)}</strong> do vídeo ficam sem música. Podes voltar e juntar outra.
          </p>
          <div className="row end">
            <button type="button" className="btn ghost" onClick={() => setState({ kind: 'idle' })}>Voltar</button>
            <button type="button" className="btn primary" onClick={() => void begin()}>Exportar mesmo assim</button>
          </div>
        </Modal>
      )}

      {state.kind === 'rendering' && (
        <Modal>
          <h3>A exportar o vídeo</h3>
          <Progress state={state} />
          <p className="muted small">Podes continuar a usar o computador. Não feches a app até acabar.</p>
          <div className="row end">
            <button
              type="button"
              className="btn ghost"
              disabled={state.cancelling}
              onClick={() => { setState({ ...state, cancelling: true }); void window.api.render.cancel() }}
            >
              {state.cancelling ? 'A cancelar…' : 'Cancelar'}
            </button>
          </div>
        </Modal>
      )}

      {state.kind === 'done' && (
        <Modal>
          <h3>Vídeo guardado ✓</h3>
          <p className="break">{state.output}</p>
          <p className="muted small">Exportado em {state.seconds >= 60 ? `${Math.floor(state.seconds / 60)} min ${state.seconds % 60} s` : `${state.seconds} s`}.</p>
          <div className="row end">
            <button type="button" className="btn ghost" onClick={() => setState({ kind: 'idle' })}>Fechar</button>
            <button type="button" className="btn primary" onClick={() => void window.api.render.showInFolder(state.output)}>Mostrar na pasta</button>
          </div>
        </Modal>
      )}

      {state.kind === 'error' && (
        <Modal>
          <h3>Não foi possível exportar</h3>
          <p className="alert error">{state.message}</p>
          <div className="row end">
            <button type="button" className="btn primary" onClick={() => setState({ kind: 'idle' })}>Fechar</button>
          </div>
        </Modal>
      )}
    </>
  )
}

function Progress({ state }: { state: Extract<State, { kind: 'rendering' }> }) {
  const p = state.progress
  const pct = Math.round((p?.progress ?? 0) * 100)
  const elapsed = (Date.now() - state.started) / 1000
  const eta = p && p.progress > 0.03 ? (elapsed / p.progress) * (1 - p.progress) : null
  return (
    <div className="progress-block">
      <div className="row between">
        <span>{state.cancelling ? 'A cancelar…' : STAGES[p?.stage ?? 'preparar']}</span>
        <strong>{pct}%</strong>
      </div>
      <div className="progress"><div className="progress-bar" style={{ width: `${pct}%` }} /></div>
      <div className="row between muted small">
        <span>{p && p.totalFrames ? `${p.renderedFrames} de ${p.totalFrames} fotogramas` : ' '}</span>
        <span>{eta !== null ? `faltam cerca de ${formatEta(eta)}` : `${Math.round(elapsed)} s`}</span>
      </div>
    </div>
  )
}

function formatEta(s: number): string {
  if (s < 60) return `${Math.max(5, Math.round(s / 5) * 5)} s`
  const m = Math.round(s / 60)
  return `${m} ${m === 1 ? 'minuto' : 'minutos'}`
}

function Modal({ children }: { children: React.ReactNode }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal panel">{children}</div>
    </div>
  )
}
