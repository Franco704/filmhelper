import { useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { joinProject, supabase } from './sync'

export function Account({ session, inviteCode }: { session: Session | null; inviteCode?: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!supabase) return (
    <section className="page">
      <h1>Cuenta</h1>
      <p className="muted">No hay servidor configurado (falta el archivo <code>.env</code>). Todo se guarda solo en este dispositivo.</p>
    </section>
  )

  async function auth(e: FormEvent, mode: 'in' | 'up') {
    e.preventDefault()
    setBusy(true); setMsg(null)
    const { error } = mode === 'in'
      ? await supabase!.auth.signInWithPassword({ email, password })
      : await supabase!.auth.signUp({ email, password })
    setBusy(false)
    if (error) setMsg(error.message)
    else if (mode === 'up') setMsg('Cuenta creada. Si pide confirmar el correo, revisá tu casilla.')
  }

  async function join() {
    setBusy(true)
    const err = await joinProject(inviteCode!)
    setBusy(false)
    if (err) setMsg(err)
    else location.hash = '#/'
  }

  if (!session) return (
    <section className="page narrow">
      <h1>{inviteCode ? 'Iniciá sesión para unirte' : 'Iniciar sesión'}</h1>
      <p className="muted">Con una cuenta tus proyectos se sincronizan entre dispositivos y con el equipo.</p>
      <form className="stack" onSubmit={e => auth(e, 'in')}>
        <label>Correo<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label>Contraseña<input type="password" required minLength={6} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
        <button className="primary" disabled={busy}>Entrar</button>
        <button type="button" disabled={busy || !email || password.length < 6} onClick={e => auth(e, 'up')}>Crear cuenta</button>
      </form>
      {msg && <p className="error" role="alert">{msg}</p>}
    </section>
  )

  return (
    <section className="page narrow">
      <h1>Cuenta</h1>
      <p>Sesión iniciada como <strong>{session.user.email}</strong>.</p>
      {inviteCode && (
        <div className="card stack">
          <p>Te invitaron a un proyecto.</p>
          <button className="primary" disabled={busy} onClick={join}>Unirme al proyecto</button>
        </div>
      )}
      <button onClick={() => supabase!.auth.signOut()}>Cerrar sesión</button>
      {msg && <p className="error" role="alert">{msg}</p>}
    </section>
  )
}
