// O link retrospetiva-video:// com que o site do clube abre a app.
//   retrospetiva-video://abrir                              → só abre
//   retrospetiva-video://entrar?projeto=<ref>&codigo=<...>  → abre com a conta de quem carregou no botão
// Qualquer página o pode chamar, por isso nada do que traz é de confiança: só diz qual dos clubes
// que a app já conhece, e um código que só o site desse clube sabe ler.
// Lógica pura, testada em app-link.test.ts.

export const APP_SCHEME = 'retrospetiva-video'

export type EntryLink = { project: string; code: string }

export function parseEntryLink(raw: unknown): EntryLink | null {
  if (typeof raw !== 'string' || raw.length > 4000) return null
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  if (u.protocol !== `${APP_SCHEME}:` || u.host !== 'entrar') return null
  const project = u.searchParams.get('projeto') ?? ''
  const code = u.searchParams.get('codigo') ?? ''
  if (!/^[a-z0-9-]{1,63}$/i.test(project) || !/^[\w-]{40,2000}$/.test(code)) return null
  return { project, code }
}

/** O link nos argumentos com que o Windows abriu a app. */
export function entryLinkFromArgs(argv: string[]): EntryLink | null {
  for (const arg of argv) {
    const link = parseEntryLink(arg)
    if (link) return link
  }
  return null
}

export type EntryAccount = { userId: string; name: string; email: string; tokenHash: string }

/** A resposta do site ao código; null se não tiver o formato certo. */
export function parseEntryAccount(raw: unknown): EntryAccount | null {
  const r = raw as Record<string, unknown> | null
  if (!r || typeof r !== 'object') return null
  const { userId, name, email, tokenHash } = r
  if (typeof userId !== 'string' || typeof email !== 'string' || typeof tokenHash !== 'string' || !userId || !email || !tokenHash) return null
  return { userId, email, tokenHash, name: typeof name === 'string' ? name : '' }
}
