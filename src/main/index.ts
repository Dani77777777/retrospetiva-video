import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { listClubs, pickedLogoPreview, removeCustomClub, saveCustomClub } from './clubs'
import { downloadImage } from './images'
import { isMusicExtension, serveMusic, stopServingMusic, storeVideoPhoto, videoPhotoUrls } from './media-server'
import { loadMusic, saveMusic } from './music'
import { cancelRender, isRendering, renderVideo } from './render'
import { sessionGet, sessionRemove, sessionSet, updateSettings } from './store'
import { handlePhotoScheme, registerPhotoScheme, saveThumb } from './photos/protocol'
import { loadLibrary, saveLibrary } from './photos/store'
import { pickOnePhoto, pickPhotoFiles, pickPhotoFolders, scanPhotos } from './photos/files'
import { registerAiIpc } from './ai'
import { registerVideoIpc } from './videos'
import { receiveLink, registerEntryLinks, takeEntry } from './entry'
import { currentUpdateStatus, installUpdate, openDownload, startUpdates } from './updates'
import { entryLinkFromArgs } from '../shared/app-link'
import type { AppInfo, CustomClubInput, MusicFile } from '../shared/types'

// Testes automáticos: pasta de dados à parte, para não mexer nas sessões verdadeiras.
if (process.env.RETRO_USER_DATA) app.setPath('userData', process.env.RETRO_USER_DATA)

// User-Agent só com ASCII. O Chromium põe o nome da app ("Retrospetiva em Vídeo") no
// User-Agent e os cabeçalhos HTTP vão em Latin-1: o "í" chegava ao Supabase como o byte
// 0xED, o Auth gravava-o em auth.sessions.user_agent e o Postgres recusava-o (UTF-8
// inválido) → "Database error granting user" em todos os logins.
app.userAgentFallback = app.userAgentFallback
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^\x20-\x7e]/g, '')

const demo = !app.isPackaged || process.argv.includes('--demo')

// Protocolo das fotos dos eventos (tem de ser registado antes de a app estar pronta).
registerPhotoScheme()

let win: BrowserWindow | null = null

// O link do site (retrospetiva-video://): no Mac pode chegar antes de a app estar pronta.
registerEntryLinks(() => win)

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: '#0b1433',
    title: 'Retrospetiva em Vídeo',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  win.once('ready-to-show', () => win?.show())
  startUpdates(win.webContents)

  // Fechar a meio de uma exportação: perguntar primeiro.
  win.on('close', (e) => {
    if (!isRendering() || !win) return
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Continuar a exportar', 'Cancelar e sair'],
      defaultId: 0,
      cancelId: 0,
      title: 'Exportação a decorrer',
      message: 'O vídeo ainda está a ser exportado.',
      detail: 'Se saíres agora, a exportação é cancelada e o ficheiro não fica guardado.',
    })
    if (choice === 0) e.preventDefault()
    else cancelRender()
  })

  // Links externos abrem no browser; a janela nunca navega para fora da app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://') && !(process.env.ELECTRON_RENDERER_URL && url.startsWith(process.env.ELECTRON_RENDERER_URL))) {
      e.preventDefault()
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')

function registerIpc() {
  ipcMain.handle('app:info', (): AppInfo => ({ version: app.getVersion(), platform: process.platform, demo }))

  ipcMain.handle('clubs:list', () => listClubs())
  ipcMain.handle('clubs:saveCustom', (_e, input: CustomClubInput) => saveCustomClub(input))
  ipcMain.handle('clubs:removeCustom', (_e, id: unknown) => removeCustomClub(str(id)))
  ipcMain.handle('clubs:setLast', (_e, id: unknown) => { updateSettings({ lastClubId: typeof id === 'string' ? id : null }) })
  ipcMain.handle('clubs:pickLogo', async () => {
    const opts = {
      title: 'Escolher o logo do clube',
      properties: ['openFile' as const],
      filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg'] }],
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || !r.filePaths[0]) return null
    const dataUrl = pickedLogoPreview(r.filePaths[0])
    if (!dataUrl) throw new Error('Não consegui abrir essa imagem (usa PNG ou JPG).')
    return { path: r.filePaths[0], dataUrl }
  })

  ipcMain.handle('session:get', (_e, clubId: unknown, key: unknown) => sessionGet(str(clubId), str(key)))
  ipcMain.handle('session:set', (_e, clubId: unknown, key: unknown, value: unknown) => sessionSet(str(clubId), str(key), str(value)))
  ipcMain.handle('session:remove', (_e, clubId: unknown, key: unknown) => sessionRemove(str(clubId), str(key)))

  ipcMain.handle('entry:take', () => takeEntry())

  ipcMain.handle('images:download', (_e, url: unknown) => downloadImage(str(url)))

  ipcMain.handle('shell:openExternal', async (_e, url: unknown) => {
    const u = str(url)
    if (/^https:\/\//i.test(u)) await shell.openExternal(u)
  })

  // ── Música ──────────────────────────────────────────────────────────────
  ipcMain.handle('music:pick', async (): Promise<MusicFile[]> => {
    const opts = {
      title: 'Escolher músicas',
      properties: ['openFile' as const, 'multiSelections' as const],
      filters: [{ name: 'Música (MP3 ou M4A)', extensions: ['mp3', 'm4a'] }],
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled) return []
    if (!r.filePaths.every(isMusicExtension)) throw new Error('Formato não suportado. Usa ficheiros MP3 ou M4A.')
    // O Windows devolve-os pela ordem dos cliques ao contrário: pelo nome é mais previsível (depois ordena-se na app).
    const files = [...r.filePaths].sort((a, b) => basename(a).localeCompare(basename(b), 'pt', { numeric: true }))
    return Promise.all(files.map(async (file) => ({ url: await serveMusic(file), name: basename(file) })))
  })
  ipcMain.handle('music:load', (_e, clubId: unknown) => loadMusic(str(clubId)))
  ipcMain.handle('music:save', (_e, clubId: unknown, tracks: unknown) => saveMusic(str(clubId), tracks as Parameters<typeof saveMusic>[1]))
  ipcMain.handle('music:remove', (_e, url: unknown) => stopServingMusic(str(url)))

  // ── Exportação ──────────────────────────────────────────────────────────
  // Só se exporta para o caminho escolhido na janela "Guardar como" (a interface não escolhe caminhos).
  let chosenOutput: string | null = null
  ipcMain.handle('render:chooseOutput', async (_e, defaultName: unknown) => {
    const name = str(defaultName).replace(/[\\/:*?"<>|]/g, '-') || 'Retrospetiva.mp4'
    const opts = {
      title: 'Guardar o vídeo',
      defaultPath: join(app.getPath('videos'), name.endsWith('.mp4') ? name : `${name}.mp4`),
      filters: [{ name: 'Vídeo MP4', extensions: ['mp4'] }],
    }
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return null
    chosenOutput = /\.mp4$/i.test(r.filePath) ? r.filePath : `${r.filePath}.mp4`
    return chosenOutput
  })
  ipcMain.handle('render:start', async (e, inputProps: unknown, output: unknown) => {
    if (!chosenOutput || str(output) !== chosenOutput) throw new Error('Escolhe primeiro onde guardar o vídeo.')
    const target = chosenOutput
    chosenOutput = null
    return renderVideo(inputProps as Record<string, unknown>, target, (p) => {
      if (!e.sender.isDestroyed()) e.sender.send('render:progress', p)
    })
  })
  ipcMain.handle('render:cancel', () => cancelRender())

  // ── Fotos dos eventos ───────────────────────────────────────────────────
  ipcMain.handle('photos:load', (_e, clubId: unknown, year: unknown) => loadLibrary(str(clubId), Number(year)))
  ipcMain.handle('photos:save', (_e, lib: unknown) => saveLibrary(lib as Parameters<typeof saveLibrary>[0]))
  ipcMain.handle('photos:pickFiles', () => pickPhotoFiles(win))
  ipcMain.handle('photos:pickOne', () => pickOnePhoto(win))
  ipcMain.handle('photos:pickFolders', () => pickPhotoFolders(win))
  ipcMain.handle('photos:scan', (e, paths: unknown, timeZone: unknown) =>
    scanPhotos(Array.isArray(paths) ? paths.map(str).filter(Boolean) : [], (done, total) => {
      if (!e.sender.isDestroyed()) e.sender.send('photos:scanProgress', done, total)
    }, str(timeZone) || undefined))
  ipcMain.handle('photos:videoUrls', (_e, items: unknown) =>
    videoPhotoUrls(Array.isArray(items) ? items.map((x) => ({ id: str(x?.id), mtimeMs: Number(x?.mtimeMs) })) : []))
  ipcMain.handle('photos:storeVideoPhoto', (_e, id: unknown, mtime: unknown, bytes: unknown) => {
    if (!(bytes instanceof Uint8Array)) throw new Error('Foto inválida.')
    return storeVideoPhoto(str(id), Number(mtime), bytes)
  })
  ipcMain.handle('photos:saveThumb', (_e, id: unknown, mtime: unknown, bytes: unknown) => {
    if (bytes instanceof Uint8Array) saveThumb(str(id), Number(mtime), bytes)
  })

  // ── Vídeos dos eventos ─────────────────────────────────────────────────
  registerVideoIpc()

  // ── IA (níveis 2 e 3 da seleção das fotos) ─────────────────────────────
  registerAiIpc()

  // ── Atualizações ────────────────────────────────────────────────────────
  ipcMain.handle('update:status', () => currentUpdateStatus())
  ipcMain.handle('update:install', () => installUpdate())
  ipcMain.handle('update:openDownload', () => openDownload())
  ipcMain.handle('render:showInFolder', (_e, path: unknown) => {
    const p = str(path)
    if (p && existsSync(p)) shell.showItemInFolder(p)
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    receiveLink(entryLinkFromArgs(argv), win)
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  app.whenReady().then(() => {
    handlePhotoScheme()
    registerIpc()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
  app.on('window-all-closed', () => app.quit())
}
