import type { Board } from '../shared/board'
import type { SeasonHighlights } from '../shared/highlights'
import type { SceneId } from '../shared/scenes'
import type { MusicProps } from './music'

export const FPS = 30
export const WIDTH = 1920
export const HEIGHT = 1080

/** Horizontal (TV, projetor) ou vertical (Reels, estado do WhatsApp, stories). */
export type Format = 'landscape' | 'portrait'
export const SIZES: Record<Format, { width: number; height: number }> = {
  landscape: { width: 1920, height: 1080 },
  portrait: { width: 1080, height: 1920 },
}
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
  /** Músicas pela ordem em que tocam (servidas pela app em http://127.0.0.1), ou null. */
  music?: MusicProps | null
  /** Acertar os cortes e as entradas ao ritmo da música (se o ritmo foi detetado). */
  syncToMusic?: boolean
  /** Horizontal (1920×1080) ou vertical (1080×1920). Por omissão horizontal. */
  format?: Format
  /** Versão completa (2–3 min) ou curta (até 58 s). Por omissão completa. */
  cut?: 'full' | 'short'
  /** Cena "O nosso ano": eventos da época pela ordem do calendário, com as fotos escolhidas. */
  ourYear?: OurYear | null
  /** Cena "Direção do clube": as pessoas (do site) e a foto de grupo (do computador). */
  board?: Board | null
}

export type OurYearPhoto = {
  /**
   * Foto: endereço da foto já preparada (1920 px, orientação certa). Vídeo: o trecho já
   * convertido (H.264, 30 fps). Servidos pela app em 127.0.0.1.
   */
  src: string
  /** largura / altura */
  aspect: number
  /** 'video' nos trechos de vídeo; sem nada = foto. */
  kind?: 'video'
  /** Vídeo: duração do trecho (segundos). */
  duration?: number
  /** Vídeo: ouvir o som do trecho (a música baixa por baixo). */
  sound?: boolean
  /** Vídeo: imagem do início do trecho (fundo desfocado e capa do evento). */
  poster?: string
}

/** A imagem parada de uma foto ou de um vídeo (para fundos e capas). */
export const stillOf = (m: OurYearPhoto) => (m.kind === 'video' ? m.poster ?? '' : m.src)

export type OurYear = {
  events: {
    id: string
    title: string
    /** "14 de novembro de 2026" */
    date: string
    location: string | null
    caption?: string | null
    /** Fotos e trechos de vídeo, pela ordem em que aparecem. */
    photos: OurYearPhoto[]
    /** Índice da foto de capa em `photos`. */
    cover: number
  }[]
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
