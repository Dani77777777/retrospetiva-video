import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { EntryAccount } from '../../shared/app-link'
import type { AppInfo, Club } from '../../shared/types'
import { checkAdmin, clientFor } from './supabase'
import { ClubScreen } from './screens/ClubScreen'
import { EntryDialog } from './screens/EntryDialog'
import { LoginScreen } from './screens/LoginScreen'
import { MainScreen } from './screens/MainScreen'
import { errorMessage } from './errors'

export type Source = { kind: 'supabase'; sb: SupabaseClient; email: string } | { kind: 'demo' }

type Stage =
  | { kind: 'loading' }
  | { kind: 'clubs'; notice?: string }
  | { kind: 'checking'; club: Club }
  | { kind: 'login'; club: Club; notice?: string }
  | { kind: 'main'; club: Club; source: Source }

export function App() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [clubs, setClubs] = useState<Club[]>([])
  const [stage, setStage] = useState<Stage>({ kind: 'loading' })
  /** Conta que veio do site, à espera de confirmação. */
  const [entry, setEntry] = useState<{ club: Club; account: EntryAccount } | null>(null)
  const stageRef = useRef(stage)
  stageRef.current = stage

  /** Abre um clube: se já houver sessão de admin, entra direto (true); senão pede o login (false). */
  const openClub = useCallback(async (club: Club, notice?: string) => {
    setStage({ kind: 'checking', club })
    await window.api.clubs.setLast(club.id)
    try {
      const sb = clientFor(club)
      const check = await checkAdmin(sb)
      if (check.ok) setStage({ kind: 'main', club, source: { kind: 'supabase', sb, email: check.email } })
      else setStage({ kind: 'login', club, notice: check.message || notice })
      return check.ok
    } catch (e) {
      setStage({ kind: 'login', club, notice: errorMessage(e) })
      return false
    }
  }, [])

  const reloadClubs = useCallback(async () => {
    const r = await window.api.clubs.list()
    setClubs(r.clubs)
    return r
  }, [])

  /** Trata o link vindo do site, se houver. Com a mesma conta já aberta não há nada a perguntar. */
  const takeEntry = useCallback(async (starting: boolean) => {
    const result = await window.api.entry.take()
    if (!result && !starting) return
    const { clubs: all, lastClubId } = await reloadClubs()
    const club = result?.clubId ? all.find((c) => c.id === result.clubId) : undefined
    const current = stageRef.current

    if (result?.ok && club) {
      const { data: { session } } = await clientFor(club).auth.getSession()
      if (session?.user.id === result.account.userId) {
        const open = current.kind === 'main' && current.source.kind === 'supabase' && current.club.id === club.id
        // A sessão guardada pode ter expirado: aí serve a conta que veio do site.
        if (!open && !(await openClub(club))) setEntry({ club, account: result.account })
        return
      }
    } else if (result && !result.ok && current.kind !== 'main') {
      // Falhou: o login normal, com a razão. Com a app já em uso, fica tudo como está.
      if (club) await openClub(club, result.message)
      else setStage({ kind: 'clubs', notice: result.message })
      return
    }

    if (starting) {
      const last = all.find((c) => c.id === lastClubId)
      if (last) await openClub(last)
      else setStage({ kind: 'clubs' })
    }
    // Só depois de a app acabar de abrir, para a conta confirmada não ser trocada pela anterior.
    if (result?.ok && club) setEntry({ club, account: result.account })
  }, [openClub, reloadClubs])

  useEffect(() => {
    void (async () => {
      setInfo(await window.api.appInfo())
      await takeEntry(true)
    })()
    return window.api.entry.onPending(() => void takeEntry(false))
  }, [takeEntry])

  const changeClub = async () => {
    await window.api.clubs.setLast(null)
    await reloadClubs()
    setStage({ kind: 'clubs' })
  }

  return (
    <>
      {renderStage()}
      {entry && (
        <EntryDialog
          key={entry.account.tokenHash}
          club={entry.club}
          account={entry.account}
          currentEmail={stage.kind === 'main' && stage.source.kind === 'supabase' && stage.club.id === entry.club.id ? stage.source.email : null}
          onSignedIn={(sb, email) => {
            void window.api.clubs.setLast(entry.club.id)
            setStage({ kind: 'main', club: entry.club, source: { kind: 'supabase', sb, email } })
            setEntry(null)
          }}
          onCancel={(sessionLost) => {
            setEntry(null)
            if (sessionLost) void openClub(entry.club)
          }}
        />
      )}
    </>
  )

  function renderStage() {
    if (stage.kind === 'loading' || stage.kind === 'checking') {
      return (
        <div className="center-screen">
          {stage.kind === 'checking' && <img className="logo-xl pulse" src={stage.club.logoDataUrl} alt="" />}
          <p className="muted">{stage.kind === 'checking' ? `A abrir ${stage.club.nome}…` : 'A abrir…'}</p>
        </div>
      )
    }

    if (stage.kind === 'clubs') {
      return <ClubScreen clubs={clubs} notice={stage.notice} onPick={(club) => openClub(club)} onChanged={reloadClubs} version={info?.version} />
    }

    if (stage.kind === 'login') {
      return (
        <LoginScreen
          club={stage.club}
          notice={stage.notice}
          demo={!!info?.demo}
          onSignedIn={(sb, email) => setStage({ kind: 'main', club: stage.club, source: { kind: 'supabase', sb, email } })}
          onDemo={() => setStage({ kind: 'main', club: stage.club, source: { kind: 'demo' } })}
          onChangeClub={changeClub}
        />
      )
    }

    return (
      <MainScreen
        key={`${stage.club.id}|${stage.source.kind === 'supabase' ? stage.source.email : ''}`}
        club={stage.club}
        source={stage.source}
        onChangeClub={changeClub}
        onSignOut={async () => {
          if (stage.source.kind === 'supabase') await stage.source.sb.auth.signOut({ scope: 'local' })
          setStage({ kind: 'login', club: stage.club })
        }}
      />
    )
  }
}
