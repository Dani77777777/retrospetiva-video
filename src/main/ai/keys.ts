import { safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { userDir } from '../paths'
import type { CloudProvider } from '../../shared/photos/ai'

// Chaves de API dos serviços de IA na nuvem, uma por ficheiro, cifradas com o safeStorage
// (Windows: DPAPI; Mac: Porta-chaves). Só o processo principal as lê; a interface sabe
// apenas se há chave ou não. Nunca vão para os logs nem para o repositório.

const dir = () => join(userDir(), 'chaves-ia')
const file = (p: CloudProvider) => join(dir(), `${p}.dat`)

export function hasKey(p: CloudProvider): boolean {
  return existsSync(file(p))
}

export function readKey(p: CloudProvider): string | null {
  try {
    const buf = readFileSync(file(p))
    if (buf.subarray(0, 4).toString() === 'enc:') return safeStorage.decryptString(buf.subarray(4))
    if (buf.subarray(0, 4).toString() === 'raw:') return buf.subarray(4).toString('utf8')
    return null
  } catch {
    // não há chave, ou já não se consegue decifrar (ex.: outra conta do sistema)
    return null
  }
}

export function writeKey(p: CloudProvider, key: string) {
  mkdirSync(dir(), { recursive: true })
  // Sem cifra disponível (ex.: Linux sem porta-chaves) fica só legível pelo utilizador.
  const data = safeStorage.isEncryptionAvailable()
    ? Buffer.concat([Buffer.from('enc:'), safeStorage.encryptString(key)])
    : Buffer.concat([Buffer.from('raw:'), Buffer.from(key, 'utf8')])
  const tmp = `${file(p)}.tmp`
  writeFileSync(tmp, data, { mode: 0o600 })
  renameSync(tmp, file(p))
}

export function removeKey(p: CloudProvider) {
  rmSync(file(p), { force: true })
}
