// Fotos e vídeos dos eventos (cena "O nosso ano"). Ficam no computador: guarda-se só o
// caminho de cada um e as marcações, por clube e por época. Os vídeos vivem na mesma lista
// que as fotos (kind: 'video'), por isso marcam-se e escolhem-se da mesma maneira.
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
  /** 'video' nos vídeos; sem nada = foto. */
  kind?: 'video'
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
  /** Vídeos: o que o ffprobe leu ao importar. */
  video?: VideoMeta
  /** Vídeos: análise do nível 1 (amostras ao longo do vídeo). */
  videoAnalysis?: VideoAnalysis
  /** Vídeos: o trecho que entra no vídeo (escolhido pelo admin; sem isto, o melhor momento). */
  clip?: VideoClip
}

export type VideoMeta = {
  /** segundos */
  duration: number
  /** Tamanho já com a rotação aplicada (vídeos gravados ao alto). */
  width: number
  height: number
  hasAudio: boolean
}

/** Amostras do vídeo: [tempo (s), nitidez, luminância média 0..1, movimento 0..1]. */
export type VideoSample = [number, number, number, number]

/** Caras ao longo do vídeo: [tempo (s), número de caras, área que ocupam 0..1]. */
export type VideoFaces = [number, number, number][]

export type VideoAnalysis = {
  v: 1
  mtimeMs: number
  samples: VideoSample[]
  /** Caras (MediaPipe, no renderer); sem isto a nota usa só nitidez, luz e movimento. */
  faces?: VideoFaces
}

export type VideoClip = {
  /** Início do trecho (s) */
  start: number
  /** Duração do trecho (s) */
  duration: number
  /** Ouvir o som do vídeo (a música baixa durante o trecho). */
  sound: boolean
  /** true = o admin escolheu; sem isto, o trecho segue o melhor momento da análise. */
  manual?: boolean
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

export type BoardChoice = {
  /** Foto de grupo (não faz parte de `photos`: não é de nenhum evento). */
  photo?: PhotoEntry | null
  /** Só a foto de grupo, sem as fotos do site uma a uma. */
  onlyPhoto?: boolean
  /** Pessoas do site que o admin tirou da cena (user_id). */
  hidden?: string[]
}

export type PhotoLibrary = {
  version: 1
  clubId: string
  year: number
  photos: PhotoEntry[]
  selection: Record<string, EventSelection>
  /** Direção do clube nesta época: a foto de grupo e quem não aparece. */
  board?: BoardChoice
  settings: { maxPerEvent: number; maxCandidates: number; maxVideosPerEvent?: number }
}

export const DEFAULT_PHOTO_SETTINGS: PhotoLibrary['settings'] = { maxPerEvent: 4, maxCandidates: 30, maxVideosPerEvent: 1 }

export const PHOTO_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']
/** Vídeos de telemóvel e câmara (o ffmpeg da app lê H.264, HEVC, VP9, AV1, ProRes…). */
export const VIDEO_EXTENSIONS = ['mp4', 'mov', 'm4v', '3gp', 'mkv', 'webm', 'avi']
export const MEDIA_EXTENSIONS = [...PHOTO_EXTENSIONS, ...VIDEO_EXTENSIONS]

export const isVideo = (p: Pick<PhotoEntry, 'kind'>) => p.kind === 'video'
export const isVideoFile = (name: string) => VIDEO_EXTENSIONS.includes(name.split('.').pop()?.toLowerCase() ?? '')
/** Máximo de vídeos por evento (as marcações antigas não têm esta definição). */
export const maxVideos = (lib: Pick<PhotoLibrary, 'settings'>) => lib.settings.maxVideosPerEvent ?? DEFAULT_PHOTO_SETTINGS.maxVideosPerEvent!

export type PhotoStatus = 'marcada' | 'por-confirmar' | 'sem-evento'

export function photoStatus(p: PhotoEntry): PhotoStatus {
  if (p.eventId) return 'marcada'
  if (p.suggestedEventId) return 'por-confirmar'
  return 'sem-evento'
}
