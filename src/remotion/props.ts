import type { SeasonHighlights } from '../shared/highlights'
import type { SceneId } from '../shared/scenes'
import type { BeatInfo } from '../shared/beat'

export const FPS = 30
export const WIDTH = 1920
export const HEIGHT = 1080
export const COMPOSITION_ID = 'Retrospetiva'

/** Tudo o que o vídeo precisa. Os mesmos props servem a pré-visualização e a exportação. */
export type VideoProps = {
  club: {
    nome: string
    siteUrl: string
    /** Logo em data URL (o do clube ou o genérico dos Desbravadores). */
    logo: string
  }
  year: number
  /** Época ainda aberta: o vídeo mostra a marca "PROVISÓRIA". */
  provisional: boolean
  highlights: SeasonHighlights
  /** avatar_url → data URL (descarregadas antes). */
  photos: Record<string, string>
  hidePhotos: boolean
  /** Cenas ligadas pelo utilizador (as sem dados são ignoradas na mesma). */
  scenes: SceneId[]
  /** Música escolhida (servida pela app em http://127.0.0.1), ou null para um vídeo sem música. */
  music?: { src: string; durationInSeconds: number; volume: number; beat?: BeatInfo | null } | null
  /** Acertar os cortes e as entradas ao ritmo da música (se o ritmo foi detetado). */
  syncToMusic?: boolean
}

export const EMPTY_PROPS: VideoProps = {
  club: { nome: 'Clube', siteUrl: '', logo: '' },
  year: new Date().getFullYear(),
  provisional: true,
  highlights: {},
  photos: {},
  hidePhotos: false,
  scenes: [],
}
