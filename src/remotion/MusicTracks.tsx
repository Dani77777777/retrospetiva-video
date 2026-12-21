import { useMemo } from 'react'
import { Html5Audio, Sequence } from 'remotion'
import { placeTracks, trackVolume, type MusicProps } from './music'

/** As músicas do vídeo, umas a seguir às outras. `duck` baixa a música em certos fotogramas (0–1). */
export function MusicTracks({ music, totalFrames, duck }: { music: MusicProps; totalFrames: number; duck: (frame: number) => number }) {
  const placed = useMemo(() => placeTracks(music.tracks, totalFrames), [music.tracks, totalFrames])
  const volume = Math.max(0, Math.min(1, music.volume))
  return placed.map((p) => {
    const { src } = music.tracks[p.index]
    return (
      <Sequence key={src} from={p.from} durationInFrames={p.frames} name={`música ${p.index + 1}`} layout="none">
        <Html5Audio src={src} crossOrigin="anonymous" volume={(f) => volume * trackVolume(p, f) * duck(p.from + f)} />
      </Sequence>
    )
  })
}
