import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { onSession, supabase, sync } from './sync'
import { Projects } from './Projects'
import { ProjectView } from './ProjectView'
import { SceneEditor } from './SceneEditor'
import { PrintScript, TwoColumnScript } from './PrintScript'
import { Account } from './Account'
import { SceneBreakdown } from './Breakdown'
import { CallSheet } from './CallSheet'
import { ShotEditor } from './Shots'
import { Animatic } from './Animatic'

// Rutas con # para que funcione en cualquier hosting estático y sin conexión.
function useRoute() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => { setHash(location.hash); window.scrollTo(0, 0) }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean)
}

export default function App() {
  const route = useRoute()
  const [session, setSession] = useState<Session | null>(null)
  const [online, setOnline] = useState(navigator.onLine)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)

  useEffect(() => onSession(setSession), [])

  useEffect(() => {
    if (!session) return
    const run = async () => { setSyncing(true); setSyncError(await sync()); setSyncing(false) }
    const onOnline = () => { setOnline(true); run() }
    const onOffline = () => setOnline(false)
    const onVisible = () => { if (document.visibilityState === 'visible') run() }
    run()
    const t = setInterval(run, 15_000)
    addEventListener('online', onOnline)
    addEventListener('offline', onOffline)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(t)
      removeEventListener('online', onOnline)
      removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [session])

  const [r0, r1, r2, r3] = route
  let page
  if (r0 === 'p' && r1 && r2 === 's' && r3) page = <SceneEditor key={r3} projectId={r1} sceneId={r3} userId={session?.user.id} />
  else if (r0 === 'p' && r1 && r2 === 'd' && r3) page = <SceneBreakdown key={r3} projectId={r1} sceneId={r3} />
  else if (r0 === 'p' && r1 && r2 === 'plano' && r3) page = <ShotEditor key={r3} projectId={r1} shotId={r3} />
  else if (r0 === 'p' && r1 && r2 === 'animatic') page = <Animatic projectId={r1} />
  else if (r0 === 'p' && r1 && r2 === 'llamado' && r3) page = <CallSheet key={r3} projectId={r1} dayId={r3} />
  else if (r0 === 'p' && r1 && r2 === 'dos-columnas') page = <TwoColumnScript projectId={r1} />
  else if (r0 === 'p' && r1 && r2 === 'imprimir') page = <PrintScript projectId={r1} />
  else if (r0 === 'p' && r1) page = <ProjectView projectId={r1} tab={r2 ?? 'escenas'} session={session} />
  else if (r0 === 'cuenta' || r0 === 'unirse') page = <Account session={session} inviteCode={r0 === 'unirse' ? r1 : undefined} />
  else page = <Projects session={session} />

  const status = !supabase ? 'Solo en este dispositivo'
    : !session ? 'Sin sesión' : !online ? 'Sin conexión · se guarda local'
    : syncError ? 'Error al sincronizar' : syncing ? 'Sincronizando…' : 'Sincronizado'

  return (
    <>
      <header className="topbar no-print">
        <a href="#/" className="brand">FilmHelper</a>
        <a href="#/cuenta" className={`status ${syncError ? 'bad' : !online || !session ? 'warn' : ''}`} title={syncError ?? ''}>
          {status}
        </a>
      </header>
      <main>{page}</main>
    </>
  )
}
