import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { MusicToSave, SavedMusic } from '../shared/types'
import { isMusicExtension, musicPath, serveMusic } from './media-server'
import { userDir } from './paths'

// Músicas de cada clube, lembradas entre arranques: <dados da app>/musicas/<clube>.json.
// As músicas NÃO são copiadas: guarda-se o caminho, a ordem e a análise do ritmo (para não a
// repetir). A interface só conhece os endereços; os caminhos ficam no processo principal.

type Stored = Omit<MusicToSave, 'url'> & { path: string; mtimeMs: number }

const file = (clubId: string) => join(userDir(), 'musicas', `${clubId.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`)
const mtime = (path: string) => {
  try {
    const st = statSync(path)
    return st.isFile() ? Math.trunc(st.mtimeMs) : null
  } catch {
    return null
  }
}

export async function loadMusic(clubId: string): Promise<SavedMusic> {
  let list: Stored[] = []
  try {
    const raw = JSON.parse(readFileSync(file(clubId), 'utf8'))
    if (raw?.version === 1 && Array.isArray(raw.tracks)) list = raw.tracks
  } catch {
    // ainda não há músicas guardadas
  }
  const out: SavedMusic = { tracks: [], missing: [] }
  for (const t of list) {
    if (typeof t?.path !== 'string' || !isMusicExtension(t.path)) continue
    const name = basename(t.path)
    const now = mtime(t.path)
    if (now === null) { out.missing.push(name); continue }
    // Ficheiro alterado desde a análise: a interface volta a analisá-lo.
    const changed = now !== t.mtimeMs || !(t.durationInSeconds > 0)
    out.tracks.push({ url: await serveMusic(t.path), name, durationInSeconds: t.durationInSeconds, beat: t.beat ?? null, changed })
  }
  return out
}

export function saveMusic(clubId: string, tracks: MusicToSave[]) {
  if (!clubId || !Array.isArray(tracks)) throw new Error('Lista de músicas inválida.')
  const list: Stored[] = []
  for (const t of tracks) {
    const path = musicPath(String(t?.url))
    if (path) list.push({ path, mtimeMs: mtime(path) ?? 0, durationInSeconds: Number(t.durationInSeconds), beat: t.beat ?? null })
  }
  const target = file(clubId)
  mkdirSync(join(target, '..'), { recursive: true })
  writeFileSync(`${target}.tmp`, JSON.stringify({ version: 1, tracks: list }), { mode: 0o600 })
  renameSync(`${target}.tmp`, target)
}
