import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api, RenderProgress, UpdateStatus } from '../shared/types'

// Só estas funções ficam visíveis para a interface (window.api).
const api: Api = {
  appInfo: () => ipcRenderer.invoke('app:info'),
  clubs: {
    list: () => ipcRenderer.invoke('clubs:list'),
    saveCustom: (input) => ipcRenderer.invoke('clubs:saveCustom', input),
    removeCustom: (id) => ipcRenderer.invoke('clubs:removeCustom', id),
    setLast: (id) => ipcRenderer.invoke('clubs:setLast', id),
    pickLogo: () => ipcRenderer.invoke('clubs:pickLogo'),
  },
  session: {
    get: (clubId, key) => ipcRenderer.invoke('session:get', clubId, key),
    set: (clubId, key, value) => ipcRenderer.invoke('session:set', clubId, key, value),
    remove: (clubId, key) => ipcRenderer.invoke('session:remove', clubId, key),
  },
  entry: {
    take: () => ipcRenderer.invoke('entry:take'),
    onPending: (cb) => {
      const listener = () => cb()
      ipcRenderer.on('entry:pending', listener)
      return () => { ipcRenderer.removeListener('entry:pending', listener) }
    },
  },
  images: {
    download: (url) => ipcRenderer.invoke('images:download', url),
  },
  music: {
    pick: () => ipcRenderer.invoke('music:pick'),
    load: (clubId) => ipcRenderer.invoke('music:load', clubId),
    save: (clubId, tracks) => ipcRenderer.invoke('music:save', clubId, tracks),
    remove: (url) => ipcRenderer.invoke('music:remove', url),
  },
  render: {
    chooseOutput: (defaultName) => ipcRenderer.invoke('render:chooseOutput', defaultName),
    start: (inputProps, output) => ipcRenderer.invoke('render:start', inputProps, output),
    cancel: () => ipcRenderer.invoke('render:cancel'),
    onProgress: (cb) => {
      const listener = (_e: IpcRendererEvent, p: RenderProgress) => cb(p)
      ipcRenderer.on('render:progress', listener)
      return () => { ipcRenderer.removeListener('render:progress', listener) }
    },
    showInFolder: (path) => ipcRenderer.invoke('render:showInFolder', path),
  },
  updates: {
    status: () => ipcRenderer.invoke('update:status'),
    onStatus: (cb) => {
      const listener = (_e: IpcRendererEvent, s: UpdateStatus) => cb(s)
      ipcRenderer.on('update:status', listener)
      return () => { ipcRenderer.removeListener('update:status', listener) }
    },
    install: () => ipcRenderer.invoke('update:install'),
    openDownload: () => ipcRenderer.invoke('update:openDownload'),
  },
  photos: {
    load: (clubId, year) => ipcRenderer.invoke('photos:load', clubId, year),
    save: (library) => ipcRenderer.invoke('photos:save', library),
    pickFiles: () => ipcRenderer.invoke('photos:pickFiles'),
    pickOne: () => ipcRenderer.invoke('photos:pickOne'),
    pickFolders: () => ipcRenderer.invoke('photos:pickFolders'),
    scan: (paths, timeZone) => ipcRenderer.invoke('photos:scan', paths, timeZone),
    onScanProgress: (cb) => {
      const listener = (_e: IpcRendererEvent, done: number, total: number) => cb(done, total)
      ipcRenderer.on('photos:scanProgress', listener)
      return () => { ipcRenderer.removeListener('photos:scanProgress', listener) }
    },
    saveThumb: (id, mtimeMs, bytes) => ipcRenderer.invoke('photos:saveThumb', id, mtimeMs, bytes),
    videoUrls: (items) => ipcRenderer.invoke('photos:videoUrls', items),
    storeVideoPhoto: (id, mtimeMs, bytes) => ipcRenderer.invoke('photos:storeVideoPhoto', id, mtimeMs, bytes),
  },
  videos: {
    analyse: (id) => ipcRenderer.invoke('videos:analyse', id),
    cancelAnalysis: () => ipcRenderer.invoke('videos:cancelAnalysis'),
    filmstrip: (id, count) => ipcRenderer.invoke('videos:filmstrip', id, count),
    prepared: (items) => ipcRenderer.invoke('videos:prepared', items),
    prepare: (item) => ipcRenderer.invoke('videos:prepare', item),
    onPrepareProgress: (cb) => {
      const listener = (_e: IpcRendererEvent, id: string, f: number) => cb(id, f)
      ipcRenderer.on('videos:prepareProgress', listener)
      return () => { ipcRenderer.removeListener('videos:prepareProgress', listener) }
    },
  },
  ai: {
    getConfig: () => ipcRenderer.invoke('ai:getConfig'),
    setConfig: (patch) => ipcRenderer.invoke('ai:setConfig', patch),
    keys: () => ipcRenderer.invoke('ai:keys'),
    setKey: (provider, key) => ipcRenderer.invoke('ai:setKey', provider, key),
    removeKey: (provider) => ipcRenderer.invoke('ai:removeKey', provider),
    models: (provider) => ipcRenderer.invoke('ai:models', provider),
    ollama: () => ipcRenderer.invoke('ai:ollama'),
    score: (runId, provider, model, jpeg, event) => ipcRenderer.invoke('ai:score', runId, provider, model, jpeg, event),
    caption: (runId, provider, model, jpegs, event) => ipcRenderer.invoke('ai:caption', runId, provider, model, jpegs, event),
    cancel: (runId) => ipcRenderer.invoke('ai:cancel', runId),
    endRun: (runId) => ipcRenderer.invoke('ai:endRun', runId),
  },
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
}

contextBridge.exposeInMainWorld('api', api)
