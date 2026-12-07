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
  images: {
    download: (url) => ipcRenderer.invoke('images:download', url),
  },
  music: {
    pick: () => ipcRenderer.invoke('music:pick'),
    clear: () => ipcRenderer.invoke('music:clear'),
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
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
}

contextBridge.exposeInMainWorld('api', api)
