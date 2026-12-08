import { useMemo, type ComponentType } from 'react'
import { AbsoluteFill, Html5Audio } from 'remotion'
import { linearTiming, TransitionSeries } from '@remotion/transitions'
import { fade } from '@remotion/transitions/fade'
import type { SceneId } from '../shared/scenes'
import { BeatCtx, ProvisionalBadge, SceneStartCtx, VideoCtx } from './components'
import { musicVolume, planForProps, TRANSITION_FRAMES } from './timeline'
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
  fecho: Fecho,
}

/** O vídeo inteiro: as cenas com dados e ligadas, com transições suaves entre elas. */
export function Retrospetiva(props: VideoProps) {
  const plan = useMemo(() => planForProps(props), [props])
  const beatCtx = useMemo(() => ({ beats: plan.beats, bars: plan.bars }), [plan])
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
        {props.music && (
          <Html5Audio
            src={props.music.src}
            crossOrigin="anonymous"
            volume={(f) => musicVolume(f, { totalFrames: plan.totalFrames, musicSeconds: props.music!.durationInSeconds, volume: props.music!.volume })}
          />
        )}
      </AbsoluteFill>
    </BeatCtx.Provider>
    </VideoCtx.Provider>
  )
}

/** Duração total em fotogramas (depende das cenas e dos dados). */
export function videoDurationInFrames(props: VideoProps): number {
  return Math.max(1, planForProps(props).totalFrames)
}
