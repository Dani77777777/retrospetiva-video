import { useState } from 'react'
import type { PhotoEntry } from '../../../shared/photos/types'
import { diskThumbUrl, requestThumb, useThumb } from './thumbs'

/** Miniatura de uma foto: cache em disco; se não houver, gera-a (worker). */
export function Thumb({ photo, missing }: { photo: PhotoEntry; missing?: boolean }) {
  const thumb = useThumb(photo.id)
  const [diskFailed, setDiskFailed] = useState(false)
  if (missing) return <div className="tile-ph">Em falta<br /><span className="tile-ph-name">{photo.name}</span></div>
  const src = thumb && thumb !== 'pending' && 'url' in thumb ? thumb.url : !diskFailed ? diskThumbUrl(photo) : null
  const failed = thumb && thumb !== 'pending' && 'error' in thumb
  if (!src) return <div className="tile-ph">{failed ? 'Não abre' : ''}</div>
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      draggable={false}
      onError={() => { if (!diskFailed) { setDiskFailed(true); requestThumb(photo, true) } }}
    />
  )
}
