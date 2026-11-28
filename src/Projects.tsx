import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Session } from '@supabase/supabase-js'
import { createProject, db } from './db'
import { joinProject, supabase } from './sync'

export function Projects({ session }: { session: Session | null }) {
  const projects = useLiveQuery(() => db.projects.filter(p => !p.deleted).sortBy('name'), [])
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const id = await createProject(name.trim())
    location.hash = `#/p/${id}`
  }

  async function join(e: FormEvent) {
    e.preventDefault()
    // Acepta el código solo o el enlace completo de invitación.
    const c = code.trim().split('/').pop() ?? ''
    setMsg(await joinProject(c) ?? 'Listo, ya sos parte del proyecto.')
    setCode('')
  }

  return (
    <section className="page">
      <h1>Proyectos</h1>
      {projects?.length === 0 && <p className="muted">Todavía no hay proyectos. Creá uno o unite con un código de invitación.</p>}
      <ul className="list">
        {projects?.map(p => (
          <li key={p.id}>
            <a href={`#/p/${p.id}`} className="row">
              <span className="grow">{p.name}</span>
              <span className="chip">{ROLE[p.role]}</span>
            </a>
          </li>
        ))}
      </ul>

      <form className="inline" onSubmit={create}>
        <input placeholder="Nombre de la película" value={name} onChange={e => setName(e.target.value)} aria-label="Nombre del proyecto nuevo" />
        <button className="primary">Crear</button>
      </form>

      {supabase && session && (
        <form className="inline" onSubmit={join}>
          <input placeholder="Código o enlace de invitación" value={code} onChange={e => setCode(e.target.value)} aria-label="Código de invitación" />
          <button disabled={!code.trim()}>Unirme</button>
        </form>
      )}
      {supabase && !session && <p className="muted"><a href="#/cuenta">Iniciá sesión</a> para sincronizar y trabajar en equipo.</p>}
      {msg && <p className="muted" role="status">{msg}</p>}
    </section>
  )
}

export const ROLE = { owner: 'Dueño', editor: 'Editor', viewer: 'Lectura' } as const
