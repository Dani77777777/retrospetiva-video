/** Mensagem legível de um erro (tira o prefixo que o Electron põe nos erros do IPC). */
export function errorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : 'Erro desconhecido.'
  return raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

/** Erros de rede do fetch, em português. */
export function isNetworkError(msg: string): boolean {
  return /failed to fetch|networkerror|network request failed|load failed|err_internet_disconnected|err_name_not_resolved/i.test(msg)
}

export const OFFLINE_MSG = 'Sem ligação ao servidor do clube. Confirma a ligação à internet e tenta de novo.'
