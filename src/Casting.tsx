import { useState, type ChangeEvent, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { deleteItem, liveItems, saveItem, type Item, type Scene } from './db'
import { tally } from './breakdown'
import { castNumbers } from './stripboard'
import { photoToDataUrl } from './images'

export type Status = 'proposed' | 'callback' | 'chosen' | 'dropped'
export interface Candidate { role: string; name: string; contact?: string; notes?: string; photo?: string; status: Status }

const STATUS: Record<Status, string> = { proposed: 'Propuesto', callback: 'Callback', chosen: 'Elegido', dropped: 'Descartado' }
const ORDER: Status[] = ['chosen', 'callback', 'proposed', 'dropped']
const lower = (s: string) => s.toLocaleLowerCase('es')

export const useCandidates = (projectId: string) =>
  useLiveQuery(() => liveItems<Candidate>(projectId, 'candidate'), [projectId])

// Actor elegido por personaje (clave: nombre en minúsculas). Lo usa también la hoja de llamado.
export const chosenByRole = (cands: Item<Candidate>[] = []) =>
  new Map(cands.filter(c => c.data.status === 'chosen').map(c => [c.data.role, c.data.name]))

const contactHref = (c: string) => /@/.test(c) ? `mailto:${c}` : /^[+\d][\d\s()-]{5,}$/.test(c) ? `tel:${c.replace(/[^\d+]/g, '')}` : undefined

export function CastingTab({ projectId, scenes, canEdit }: { projectId: string; scenes: Scene[]; canEdit: boolean }) {
  const cands = useCandidates(projectId)
  if (!cands) return null
  const roles = [...(tally(scenes).get('cast')?.values() ?? [])]
  const nums = castNumbers(scenes)
  roles.sort((a, b) => nums.get(lower(a.name))! - nums.get(lower(b.name))!)
  if (!roles.length) return <p className="muted">Todavía no hay personajes. Aparecen solos cuando alguien tiene diálogo en el guion o lo marcás como reparto en el desglose.</p>

  const chosen = chosenByRole(cands)
  return (
    <>
      <p className="muted">{chosen.size} de {roles.length} papeles con actor elegido.</p>
      <div className="roles">
        {roles.map(r => {
          const key = lower(r.name)
          const mine = cands.filter(c => c.data.role === key).sort((a, b) => ORDER.indexOf(a.data.status) - ORDER.indexOf(b.data.status))
          return (
            <details key={key} className="role">
              <summary>
                <span className="num">{nums.get(key)}</span>
                <span className="grow"><strong>{r.name}</strong><small className="muted">{r.scenes.length} {r.scenes.length === 1 ? 'escena' : 'escenas'}</small></span>
                <span className={chosen.has(key) ? 'cast-chosen' : 'muted'}>{chosen.get(key) ?? (mine.length ? `${mine.length} ${mine.length === 1 ? 'candidato' : 'candidatos'}` : 'Sin candidatos')}</span>
              </summary>
              <ul className="headshots">
                {mine.map(c => <CandidateCard key={c.id} projectId={projectId} item={c} canEdit={canEdit} />)}
              </ul>
              {canEdit && <AddCandidate projectId={projectId} role={key} />}
            </details>
          )
        })}
      </div>
    </>
  )
}

function CandidateCard({ projectId, item, canEdit }: { projectId: string; item: Item<Candidate>; canEdit: boolean }) {
  const c = item.data
  const save = (patch: Partial<Candidate>) => saveItem(projectId, 'candidate', { ...c, ...patch }, item.id)
  const initials = c.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()
  const href = c.contact && contactHref(c.contact)

  async function photo(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f) save({ photo: await photoToDataUrl(f, 600) })
  }

  return (
    <li className={`headshot st-${c.status}`}>
      <div className="hs-photo">
        {c.photo ? <img src={c.photo} alt={`Foto de ${c.name}`} /> : <span aria-hidden>{initials}</span>}
        {canEdit && <label className="hs-change">Foto<input type="file" accept="image/*" hidden onChange={photo} /></label>}
      </div>
      <div className="hs-body">
        <strong>{c.name}</strong>
        {c.contact && (href ? <a href={href}>{c.contact}</a> : <span>{c.contact}</span>)}
        {c.notes && <p>{c.notes}</p>}
        {canEdit ? (
          <div className="hs-actions">
            <select value={c.status} onChange={e => save({ status: e.target.value as Status })} aria-label={`Estado de ${c.name}`}>
              {ORDER.map(s => <option key={s} value={s}>{STATUS[s]}</option>)}
            </select>
            <button className="danger" aria-label={`Borrar a ${c.name}`} onClick={() => confirm(`¿Borrar a ${c.name}?`) && deleteItem(item.id)}>Borrar</button>
          </div>
        ) : <span className="chip">{STATUS[c.status]}</span>}
      </div>
    </li>
  )
}

function AddCandidate({ projectId, role }: { projectId: string; role: string }) {
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [notes, setNotes] = useState('')
  const [file, setFile] = useState<File | null>(null)

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const photo = file ? await photoToDataUrl(file, 600) : undefined
    await saveItem<Candidate>(projectId, 'candidate', {
      role, name: name.trim(), contact: contact.trim() || undefined, notes: notes.trim() || undefined, photo, status: 'proposed',
    })
    setName(''); setContact(''); setNotes(''); setFile(null)
    ;(e.target as HTMLFormElement).reset()
  }

  return (
    <form className="add-cand" onSubmit={add}>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="Nombre del actor o actriz" aria-label="Nombre" />
      <input value={contact} onChange={e => setContact(e.target.value)} placeholder="Teléfono, mail o agencia" aria-label="Contacto" />
      <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notas" aria-label="Notas" />
      <label className="button">{file ? 'Foto lista' : 'Agregar foto'}<input type="file" accept="image/*" hidden onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
      <button className="primary" disabled={!name.trim()}>Sumar candidato</button>
    </form>
  )
}
