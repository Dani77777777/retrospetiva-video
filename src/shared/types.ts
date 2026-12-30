// Tipos partilhados entre o processo principal, o preload e a interface.

import type { EntryAccount } from './app-link'
import type { BeatInfo } from './beat'

/** Um clube tal como está no clubs.json (editado à mão). */
export type ClubFileEntry = {
  nome: string
  supabaseUrl: string
  anonKey: string
  /** Ficheiro em clubs/logos/ (opcional). Sem logo usa-se o dos Desbravadores. */
  logo?: string
  /** Endereço do site, mostrado no fecho do vídeo (ex.: desbravadores-abrantes.vercel.app). */
  siteUrl?: string
  /** Fuso horário dos eventos (por omissão Europe/Lisbon; ex.: Atlantic/Azores). */
  fusoHorario?: string
}

/** Clube pronto a usar na interface. */
export type Club = {
  /** Identificador estável: "ref" do projeto Supabase (+ prefixo "custom-" nos clubes à mão). */
  id: string
  nome: string
  supabaseUrl: string
  anonKey: string
  siteUrl: string
  /** Logo do clube em data URL (ou o logo genérico dos Desbravadores). */
  logoDataUrl: string
  /** true se o clube não tem logo próprio e está a usar o genérico. */
  genericLogo: boolean
  /** true = acrescentado em "Outro clube..." (guardado neste computador). */
  custom: boolean
  /** Fuso horário dos eventos do clube. */
  timeZone: string
}

export type CustomClubInput = {
  nome: string
  supabaseUrl: string
  anonKey: string
  siteUrl?: string
  /** Caminho de um ficheiro de imagem escolhido pelo utilizador (copiado para a pasta da app). */
  logoPath?: string | null
}

export type AppInfo = {
  version: string
  platform: NodeJS.Platform
  /** Modo de dados de exemplo (desenvolvimento ou --demo). */
  demo: boolean
}

/** Resultado de um link de entrada vindo do site do clube. */
export type EntryResult =
  | { ok: true; clubId: string; account: EntryAccount }
  | { ok: false; clubId: string | null; message: string }

export type RenderProgress = {
  stage: 'preparar' | 'fotogramas' | 'codificar' | 'juntar'
  /** 0 a 1 */
  progress: number
  renderedFrames: number
  encodedFrames: number
  totalFrames: number
}

export type MusicFile = { url: string; name: string }
/** Uma música da lista, para guardar (o caminho fica no processo principal). */
export type MusicToSave = { url: string; durationInSeconds: number; beat: BeatInfo | null }
/** As músicas da última vez; `changed` = o ficheiro mudou e é preciso analisá-lo outra vez. */
export type SavedMusic = { tracks: (MusicToSave & { name: string; changed: boolean })[]; missing: string[] }

export type { PhotoEntry, PhotoLibrary } from './photos/types'
import type { PhotoEntry, PhotoLibrary, VideoAnalysis } from './photos/types'

/** Um trecho de um vídeo dos eventos para preparar (H.264, para o vídeo final). */
export type ClipRequest = { id: string; mtimeMs: number; start: number; duration: number }
/** Trecho preparado: o vídeo e a imagem do início, servidos em 127.0.0.1. `key` muda com o corte. */
export type PreparedClip = { src: string; poster: string; key: string }
import type { AiConfig, AiModels, AiProvider, AiReply, AiResult, CloudProvider } from './photos/ai'

export type UpdateStatus =
  | { kind: 'idle' }
  | { kind: 'none' }
  | { kind: 'downloading'; version: string; percent: number }
  | { kind: 'ready'; version: string }
  | { kind: 'mac-available'; version: string; url: string }

/** API exposta pelo preload em window.api. */
export type Api = {
  appInfo(): Promise<AppInfo>
  clubs: {
    list(): Promise<{ clubs: Club[]; lastClubId: string | null }>
    saveCustom(input: CustomClubInput): Promise<Club>
    removeCustom(id: string): Promise<void>
    setLast(id: string | null): Promise<void>
    pickLogo(): Promise<{ path: string; dataUrl: string } | null>
  }
  /** Armazenamento da sessão do Supabase, separado por clube. */
  session: {
    get(clubId: string, key: string): Promise<string | null>
    set(clubId: string, key: string, value: string): Promise<void>
    remove(clubId: string, key: string): Promise<void>
  }
  /** Entrar com a conta do site, pelo link retrospetiva-video://. */
  entry: {
    /** A conta do link que está à espera; null se não houver nenhum. */
    take(): Promise<EntryResult | null>
    onPending(cb: () => void): () => void
  }
  /** Descarrega uma imagem (foto de perfil); a interface descodifica-a e reduz-a. */
  images: {
    download(url: string): Promise<{ bytes: Uint8Array; type: string } | null>
  }
  music: {
    /** Abre a janela para escolher um ou vários MP3/M4A e devolve os endereços locais (vazio = cancelou). */
    pick(): Promise<MusicFile[]>
    /** As músicas deste clube, da última vez. */
    load(clubId: string): Promise<SavedMusic>
    save(clubId: string, tracks: MusicToSave[]): Promise<void>
    /** Deixa de servir uma música tirada da lista. */
    remove(url: string): Promise<void>
  }
  render: {
    /** Pergunta onde guardar. null = cancelou. */
    chooseOutput(defaultName: string): Promise<string | null>
    start(inputProps: unknown, output: string): Promise<{ output: string; seconds: number }>
    cancel(): Promise<void>
    onProgress(cb: (p: RenderProgress) => void): () => void
    showInFolder(path: string): Promise<void>
  }
  updates: {
    status(): Promise<UpdateStatus>
    onStatus(cb: (s: UpdateStatus) => void): () => void
    /** Windows: reinicia e instala a versão descarregada. false se não der agora (ex.: a exportar). */
    install(): Promise<boolean>
    /** Mac: abre a página de transferência da versão nova. */
    openDownload(): Promise<void>
  }
  photos: {
    load(clubId: string, year: number): Promise<{ library: PhotoLibrary; missing: string[] }>
    save(library: PhotoLibrary): Promise<void>
    /** Janela para escolher ficheiros / pastas; devolve os caminhos das fotos. */
    pickFiles(): Promise<string[]>
    pickFolders(): Promise<string[]>
    /** Uma só foto (a foto de grupo da direção); null = cancelou. */
    pickOne(): Promise<string | null>
    /** Lê tamanho, data e EXIF das fotos (e, nos vídeos, a duração, o tamanho e a data de gravação). */
    scan(paths: string[], timeZone?: string): Promise<PhotoEntry[]>
    onScanProgress(cb: (done: number, total: number) => void): () => void
    saveThumb(id: string, mtimeMs: number, bytes: Uint8Array): Promise<void>
    /** Fotos já preparadas para o vídeo: id → endereço. */
    videoUrls(items: { id: string; mtimeMs: number }[]): Promise<Record<string, string>>
    /** Guarda uma foto preparada (JPEG 1920 px) e devolve o endereço. */
    storeVideoPhoto(id: string, mtimeMs: number, bytes: Uint8Array): Promise<string>
  }
  /** Vídeos dos eventos (ffmpeg no processo principal). */
  videos: {
    /** Amostras ao longo do vídeo (nitidez, luz, movimento) para achar o melhor momento. */
    analyse(id: string): Promise<{ analysis: VideoAnalysis; frames: { t: number; jpg: Uint8Array }[] }>
    cancelAnalysis(): Promise<void>
    /** Imagens JPEG espalhadas pelo vídeo, para a linha do tempo do corte. */
    filmstrip(id: string, count: number): Promise<Uint8Array[]>
    /** Trechos já preparados: id → endereços. */
    prepared(items: ClipRequest[]): Promise<Record<string, PreparedClip>>
    /** Prepara um trecho (pode demorar uns segundos nos vídeos 4K). */
    prepare(item: ClipRequest): Promise<PreparedClip>
    onPrepareProgress(cb: (id: string, fraction: number) => void): () => void
  }
  /** IA para escolher as fotos. As chaves ficam no processo principal: aqui só se sabe se existem. */
  ai: {
    getConfig(): Promise<AiConfig>
    setConfig(patch: Partial<AiConfig>): Promise<AiConfig>
    /** Que serviços têm chave guardada. */
    keys(): Promise<Record<CloudProvider, boolean>>
    /** Testa a chave (lista os modelos, sem enviar fotos) e guarda-a só se funcionar. */
    setKey(provider: CloudProvider, key: string): Promise<AiModels>
    removeKey(provider: CloudProvider): Promise<void>
    models(provider: CloudProvider): Promise<AiModels>
    /** Ollama neste computador: está aberto? que modelos de visão tem? (nunca instala nada) */
    ollama(): Promise<{ running: boolean; models: string[]; others: string[] }>
    /** Avalia uma foto (JPEG já reduzido). runId agrupa os pedidos de uma avaliação, para cancelar. */
    score(runId: string, provider: AiProvider, model: string, jpeg: Uint8Array, event: { title: string; date?: string | null }): Promise<AiResult<AiReply>>
    caption(runId: string, provider: AiProvider, model: string, jpegs: Uint8Array[], event: { title: string; date?: string | null; location?: string | null }): Promise<AiResult<string>>
    cancel(runId: string): Promise<void>
    endRun(runId: string): Promise<void>
  }
  openExternal(url: string): Promise<void>
}
