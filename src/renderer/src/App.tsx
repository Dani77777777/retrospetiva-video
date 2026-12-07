import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AppInfo, Club } from '../../shared/types'
import { checkAdmin, clientFor } from './supabase'
import { ClubScreen } from './screens/ClubScreen'
import { LoginScreen } from './screens/LoginScreen'
import { MainScreen } from './screens/MainScreen'
import { errorMessage } from './errors'

export type Source = { kind: 'supabase'; sb: SupabaseClient; email: string } | { kind: 'demo' }

type Stage =
  | { kind: 'loading' }
  | { kind: 'clubs' }
  | { kind: 'checking'; club: Club }
  | { kind: 'login'; club: Club; notice?: string }
  | { kind: 'main'; club: Club; source: Source }

export function App() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [clubs, setClubs] = useState<Club[]>([])
  const [stage, setStage] = useState<Stage>({ kind: 'loading' })

  /** Abre um clube: se já houver sessão de admin, entra direto; senão pede o login. */
  const openClub = useCallback(async (club: Club) => {
    setStage({ kind: 'checking', club })
    await window.api.clubs.setLast(club.id)
    try {
      const sb = clientFor(club)
      const check = await checkAdmin(sb)
      if (check.ok) setStage({ kind: 'main', club, source: { kind: 'supabase', sb, email: check.email } })
      else setStage({ kind: 'login', club, notice: check.message || undefined })
    } catch (e) {
      setStage({ kind: 'login', club, notice: errorMessage(e) })
    }
  }, [])

  const reloadClubs = useCallback(async () => {
    const r = await window.api.clubs.list()
    setClubs(r.clubs)
    return r
  }, [])

  useEffect(() => {
    void (async () => {
      setInfo(await window.api.appInfo())
      const r = await reloadClubs()
      const last = r.clubs.find((c) => c.id === r.lastClubId)
      if (last) await openClub(last)
      else setStage({ kind: 'clubs' })
    })()
  }, [openClub, reloadClubs])

  const changeClub = async () => {
    await window.api.clubs.setLast(null)
    await reloadClubs()
    setStage({ kind: 'clubs' })
  }

  if (stage.kind === 'loading' || stage.kind === 'checking') {
    return (
      <div className="center-screen">
        {stage.kind === 'checking' && <img className="logo-xl pulse" src={stage.club.logoDataUrl} alt="" />}
        <p className="muted">{stage.kind === 'checking' ? `A abrir ${stage.club.nome}…` : 'A abrir…'}</p>
      </div>
    )
  }

  if (stage.kind === 'clubs') {
    return <ClubScreen clubs={clubs} onPick={openClub} onChanged={reloadClubs} version={info?.version} />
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
