import { Composition } from 'remotion'
import { Retrospetiva, videoDurationInFrames } from './Retrospetiva'
import { COMPOSITION_ID, EMPTY_PROPS, FPS, HEIGHT, SIZES, WIDTH, type VideoProps } from './props'

export function Root() {
  return (
    <Composition
      id={COMPOSITION_ID}
      component={Retrospetiva}
      width={WIDTH}
      height={HEIGHT}
      fps={FPS}
      durationInFrames={videoDurationInFrames(EMPTY_PROPS)}
      defaultProps={EMPTY_PROPS}
      calculateMetadata={({ props }: { props: VideoProps }) => ({ durationInFrames: videoDurationInFrames(props), ...SIZES[props.format ?? 'landscape'] })}
    />
  )
}
