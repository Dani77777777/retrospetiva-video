// Fotos dos eventos (cena "O nosso ano"). As fotos ficam no computador: guarda-se só o
// caminho de cada uma e as marcações, por clube e por época.
import type { PhotoAi } from './ai'

/** Um evento da época (tabela public.events do site). */
export type ClubEvent = {
  id: string
  title: string
  location: string | null
  /** ISO (UTC) */
  start: string
  /** ISO (UTC); null = acaba no mesmo dia */
  end: string | null
}

/** De onde veio a data da foto. */
export type DateSource = 'exif' | 'nome'

export type PhotoEntry = {
  /** Identificador estável (hash do caminho). */
  id: string
  path: string
  name: string
  size: number
  mtimeMs: number
  /** Data/hora local em que a foto foi tirada, "AAAA-MM-DDTHH:MM:SS" (sem fuso); só a data se não houver hora. */
  takenAt: string | null
  dateSource: DateSource | null
  /** Evento confirmado pelo admin (só estas entram no vídeo). */
  eventId: string | null
  /** Evento sugerido pela data, à espera de confirmação. */
  suggestedEventId: string | null
  /** O admin tirou o evento de propósito: não voltar a sugerir. */
  noSuggestion?: boolean
  /** Análise do nível 1 (feita uma vez; refeita se o ficheiro mudar). */
  analysis?: PhotoAnalysis
  /** Avaliação da IA (níveis 2 e 3), se foi pedida. */
  ai?: PhotoAi
}

/** Resultado do nível 1 (sem IA). */
export type PhotoAnalysis = {
  v: 2
  /** mtime do ficheiro analisado (se mudar, analisa-se outra vez). */
  mtimeMs: number
  /** Nitidez nas zonas com detalhe (percentil 90 da variância do Laplaciano em 6×6 blocos, lado maior a 640 px). */
  sharp: number
  /** Luminância média 0..1 e frações de píxeis quase pretos / quase brancos. */
  mean: number
  dark: number
  bright: number
  /** dHash de 64 bits em hexadecimal. */
  hash: string
  /** Caras encontradas (null = o detetor não arrancou) e área total que ocupam (0..1). */
  faces: number | null
  faceArea: number
  /** Proporção largura/altura (com a orientação certa). */
  aspect: number
}

export type EventSelection = {
  /** Fotos escolhidas para o vídeo, pela ordem em que aparecem. */
  chosen: string[]
  /** Foto de capa do evento. */
  cover?: string | null
  /** Frase curta do evento (opcional). */
  caption?: string | null
  /** true = escolhida automaticamente (o nível 1 pode refazê-la); false = o admin mexeu. */
  auto?: boolean
}

export type PhotoLibrary = {
  version: 1
  clubId: string
  year: number
  photos: PhotoEntry[]
  selection: Record<string, EventSelection>
  settings: { maxPerEvent: number; maxCandidates: number }
}

export const DEFAULT_PHOTO_SETTINGS: PhotoLibrary['settings'] = { maxPerEvent: 4, maxCandidates: 30 }

export const PHOTO_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']

export type PhotoStatus = 'marcada' | 'por-confirmar' | 'sem-evento'

export function photoStatus(p: PhotoEntry): PhotoStatus {
  if (p.eventId) return 'marcada'
  if (p.suggestedEventId) return 'por-confirmar'
  return 'sem-evento'
}
