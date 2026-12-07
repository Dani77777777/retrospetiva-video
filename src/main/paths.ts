import { app } from 'electron'
import { join } from 'node:path'

/**
 * Pasta com os ficheiros que vão ao lado da app (clubs/, remotion-bundle/, binaries/).
 * Em desenvolvimento é a raiz do projeto; instalada é a pasta "resources" da app.
 */
export function resourcesRoot(): string {
  return app.isPackaged ? process.resourcesPath : app.getAppPath()
}

export const clubsDir = () => join(resourcesRoot(), 'clubs')

/** Dados deste computador: definições, clubes acrescentados à mão e sessões. */
export const userDir = () => app.getPath('userData')
