import { useState } from 'react'
import { isVideo, type PhotoEntry } from '../../../shared/photos/types'
import { formatSeconds } from '../../../shared/photos/video'
import { diskThumbUrl, requestThumb, useThumb } from './thumbs'

/**
 * Miniatura de uma foto: cache em disco; se não houver, gera-a (worker). Nos vídeos a
 * miniatura é feita ao importar (processo principal) e leva a marca ▶ com a duração.
 */
export function Thumb({ photo, missing }: { photo: PhotoEntry; missing?: boolean }) {
  const thumb = useThumb(photo.id)
  const [diskFailed, setDiskFailed] = useState(false)
  if (missing) return <div className="tile-ph">Em falta<br /><span className="tile-ph-name">{photo.name}</span></div>
  const video = isVideo(photo)
  const badge = video ? <span className="tile-video">▶ {formatSeconds(photo.video?.duration ?? 0)}</span> : null
  const src = thumb && thumb !== 'pending' && 'url' in thumb ? thumb.url : !diskFailed ? diskThumbUrl(photo) : null
  const failed = (thumb && thumb !== 'pending' && 'error' in thumb) || (video && diskFailed)
  if (!src) return <div className="tile-ph">{failed ? (video ? 'Vídeo' : 'Não abre') : ''}{badge}</div>
  return (
    <>
      <img
        src={src}
        alt=""
        loading="lazy"
        draggable={false}
        onError={() => { if (!diskFailed) { setDiskFailed(true); if (!video) requestThumb(photo, true) } }}
      />
      {badge}
    </>
  )
}
