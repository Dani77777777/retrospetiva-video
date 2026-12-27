import { app, type BrowserWindow } from 'electron'
import { listClubs } from './clubs'
import { isRendering } from './render'
import { APP_SCHEME, entryLinkFromArgs, parseEntryAccount, parseEntryLink, type EntryLink } from '../shared/app-link'
import { projectRef } from '../shared/club-validation'
import type { EntryResult } from '../shared/types'

// Entrar com a conta do site: o link traz um código, a app troca-o no site do clube e a
// interface mostra a conta antes de entrar. Só se fala com sites de clubes que a app já conhece.

const FAILED = 'Não consegui entrar com a conta do site. Volta a abrir a app a partir do site, ou entra aqui.'

let pending: EntryLink | null = null

/** Guarda o link até a interface o vir buscar (a app pode ainda estar a arrancar). */
export function receiveLink(link: EntryLink | null, win: BrowserWindow | null) {
  if (!link) return
  pending = link
  if (win && !win.isDestroyed()) win.webContents.send('entry:pending')
}

/** Windows: o link vem nos argumentos. Mac: vem no evento open-url, que pode chegar antes de a app estar pronta. */
export function registerEntryLinks(getWindow: () => BrowserWindow | null) {
  receiveLink(entryLinkFromArgs(process.argv), null)
  app.on('open-url', (e, url) => {
    if (!url.startsWith(`${APP_SCHEME}:`)) return
    e.preventDefault()
    receiveLink(parseEntryLink(url), getWindow())
  })
}

/** Troca o código pela conta. null = não há link à espera (ou está a exportar, e não se interrompe). */
export async function takeEntry(): Promise<EntryResult | null> {
  const link = pending
  pending = null
  if (!link || isRendering()) return null
  const club = listClubs().clubs.find((c) => projectRef(c.supabaseUrl) === link.project)
  if (!club) return { ok: false, clubId: null, message: 'O clube desse site ainda não está nesta app. Escolhe-o em baixo ou acrescenta-o em "Outro clube…".' }
  const failed = { ok: false as const, clubId: club.id, message: FAILED }
  const site = process.env.RETRO_SITE_URL ?? (club.siteUrl && `https://${club.siteUrl}`)
  if (!site) return failed
  try {
    const res = await fetch(`${site}/api/retro-app/entrar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ codigo: link.code }),
      signal: AbortSignal.timeout(10_000),
    })
    const account = res.ok ? parseEntryAccount(await res.json()) : null
    return account ? { ok: true, clubId: club.id, account } : failed
  } catch {
    return failed
  }
}
