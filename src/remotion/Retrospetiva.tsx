import { useMemo, type ComponentType } from 'react'
import { AbsoluteFill } from 'remotion'
import { linearTiming, TransitionSeries } from '@remotion/transitions'
import { fade } from '@remotion/transitions/fade'
import type { SceneId } from '../shared/scenes'
import { BeatCtx, makeBeats, ProvisionalBadge, SceneStartCtx, VideoCtx } from './components'
import { duckFactor, layoutOurYear, soundRanges } from './ourYearLayout'
import { MusicTracks } from './MusicTracks'
import { planForProps, TRANSITION_FRAMES } from './timeline'
import type { VideoProps } from './props'
import { C } from './theme'
import { Abertura } from './scenes/Abertura'
import { Numeros } from './scenes/Numeros'
import { NossoAno } from './scenes/NossoAno'
import { Jogos } from './scenes/Jogos'
import { Recordes } from './scenes/Recordes'
import { Classes } from './scenes/Classes'
import { Familias } from './scenes/Familias'
import { Podio } from './scenes/Podio'
import { Direcao } from './scenes/Direcao'
import { Fecho } from './scenes/Fecho'

const SCENE_COMPONENTS: Record<SceneId, ComponentType<{ frames: number }>> = {
  abertura: Abertura,
  numeros: Numeros,
  nossoano: NossoAno,
  jogos: Jogos,
  recordes: Recordes,
  classes: Classes,
  familias: Familias,
  podio: Podio,
  direcao: Direcao,
  fecho: Fecho,
}

/** O vídeo inteiro: as cenas com dados e ligadas, com transições suaves entre elas. */
export function Retrospetiva(props: VideoProps) {
  const plan = useMemo(() => planForProps(props), [props])
  const beatCtx = useMemo(() => ({ beats: plan.beats, bars: plan.bars }), [plan])
  // A música baixa durante os vídeos dos eventos que têm o som ligado.
  const duck = useMemo(() => {
    const sc = plan.scenes.find((s) => s.id === 'nossoano')
    if (!sc) return []
    return soundRanges(layoutOurYear(props.ourYear, sc.frames, makeBeats(plan.beats, plan.bars, sc.start).bar), sc.start)
  }, [plan, props.ourYear])
  return (
    <VideoCtx.Provider value={props}>
    <BeatCtx.Provider value={beatCtx}>
      <AbsoluteFill style={{ background: C.navyDeep }}>
        <TransitionSeries>
          {plan.scenes.flatMap((s, i) => {
            const Scene = SCENE_COMPONENTS[s.id]
            const items = [
              <TransitionSeries.Sequence key={s.id} durationInFrames={s.frames} name={s.id}>
                <SceneStartCtx.Provider value={s.start}>
                  <Scene frames={s.frames} />
                </SceneStartCtx.Provider>
              </TransitionSeries.Sequence>,
            ]
            if (i < plan.scenes.length - 1) {
              items.push(<TransitionSeries.Transition key={`${s.id}-t`} presentation={fade()} timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })} />)
            }
            return items
          })}
        </TransitionSeries>
        {props.provisional && <ProvisionalBadge />}
        {props.music && <MusicTracks music={props.music} totalFrames={plan.totalFrames} duck={(f) => duckFactor(f, duck)} />}
      </AbsoluteFill>
    </BeatCtx.Provider>
    </VideoCtx.Provider>
  )
}

/** Duração total em fotogramas (depende das cenas e dos dados). */
export function videoDurationInFrames(props: VideoProps): number {
  return Math.max(1, planForProps(props).totalFrames)
}
