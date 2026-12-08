import { app, shell, type WebContents } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateStatus } from '../shared/types'
import { isRendering } from './render'
import { isNewer } from '../shared/version'

// Atualizações a partir dos Releases do GitHub (repositório público, sem token).
// - Windows: electron-updater descarrega em segundo plano; a interface mostra
//   "Reiniciar e atualizar" (ou instala sozinha ao fechar a app).
// - Mac: sem assinatura da Apple não há atualização automática; a app consulta o
//   último Release e mostra "Há uma versão nova" com um botão para a descarregar.

const REPO = 'Dani77777777/retrospetiva-video'
const RELEASES_URL = `https://github.com/${REPO}/releases/latest`

let status: UpdateStatus = { kind: 'idle' }
let target: WebContents | null = null

function set(s: UpdateStatus) {
  status = s
  if (target && !target.isDestroyed()) target.send('update:status', s)
}

export const currentUpdateStatus = () => status

async function checkMac() {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'RetrospetivaVideo' },
    })
    if (!res.ok) return
    const r = (await res.json()) as { tag_name?: string; html_url?: string; assets?: { name: string; browser_download_url: string }[] }
    const version = (r.tag_name ?? '').replace(/^v/, '')
    if (!version || !isNewer(version, app.getVersion())) return set({ kind: 'none' })
    const dmg = r.assets?.find((a) => /\.dmg$/i.test(a.name))
    set({ kind: 'mac-available', version, url: dmg?.browser_download_url ?? r.html_url ?? RELEASES_URL })
  } catch {
    // Sem internet: tenta-se na próxima vez que a app abrir.
  }
}

function checkWindows() {
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-available', (info) => set({ kind: 'downloading', version: info.version, percent: 0 }))
  autoUpdater.on('download-progress', (p) => {
    if (status.kind === 'downloading') set({ ...status, percent: Math.round(p.percent) })
  })
  autoUpdater.on('update-downloaded', (info) => set({ kind: 'ready', version: info.version }))
  autoUpdater.on('update-not-available', () => set({ kind: 'none' }))
  autoUpdater.on('error', () => { if (status.kind !== 'ready') set({ kind: 'idle' }) })
  autoUpdater.checkForUpdates().catch(() => undefined)
}

/** Começa a procurar atualizações (só na app instalada), alguns segundos depois de abrir. */
export function startUpdates(webContents: WebContents) {
  target = webContents
  if (!app.isPackaged || process.env.RETRO_NO_UPDATES) return
  setTimeout(() => {
    if (process.platform === 'win32') checkWindows()
    else if (process.platform === 'darwin') void checkMac()
  }, 4000)
}

export function installUpdate(): boolean {
  if (status.kind !== 'ready' || isRendering()) return false
  // Silencioso (/S): sem isto o instalador "assistido" mostraria o assistente todo outra vez.
  // Depois de instalar, volta a abrir a app.
  setImmediate(() => autoUpdater.quitAndInstall(true, true))
  return true
}

export async function openDownload() {
  const url = status.kind === 'mac-available' ? status.url : RELEASES_URL
  if (/^https:\/\//.test(url)) await shell.openExternal(url)
}
