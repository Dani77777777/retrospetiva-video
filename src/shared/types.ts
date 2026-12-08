// Tipos partilhados entre o processo principal, o preload e a interface.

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

export type RenderProgress = {
  stage: 'preparar' | 'fotogramas' | 'codificar' | 'juntar'
  /** 0 a 1 */
  progress: number
  renderedFrames: number
  encodedFrames: number
  totalFrames: number
}

export type MusicFile = { url: string; name: string }

export type { PhotoEntry, PhotoLibrary } from './photos/types'
import type { PhotoEntry, PhotoLibrary } from './photos/types'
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
  /** Descarrega uma imagem (foto de perfil); a interface descodifica-a e reduz-a. */
  images: {
    download(url: string): Promise<{ bytes: Uint8Array; type: string } | null>
  }
  music: {
    /** Abre a janela para escolher um MP3/M4A e devolve o endereço local para o vídeo. */
    pick(): Promise<MusicFile | null>
    clear(): Promise<void>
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
    /** Lê tamanho, data e EXIF das fotos. */
    scan(paths: string[]): Promise<PhotoEntry[]>
    onScanProgress(cb: (done: number, total: number) => void): () => void
    saveThumb(id: string, mtimeMs: number, bytes: Uint8Array): Promise<void>
    /** Fotos já preparadas para o vídeo: id → endereço. */
    videoUrls(items: { id: string; mtimeMs: number }[]): Promise<Record<string, string>>
    /** Guarda uma foto preparada (JPEG 1920 px) e devolve o endereço. */
    storeVideoPhoto(id: string, mtimeMs: number, bytes: Uint8Array): Promise<string>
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
