import { useState, type ChangeEvent, type CSSProperties, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { deleteItem, liveItems, saveItem, type Item } from './db'
import { photoToDataUrl } from './images'

const DEPTS = [
  ['general', 'General'], ['foto', 'Fotografía'], ['arte', 'Arte'],
  ['vestuario', 'Vestuario'], ['maquillaje', 'Maquillaje'], ['sonido', 'Sonido'],
] as const
type Dept = (typeof DEPTS)[number][0]

interface Mood { dept: Dept; type: 'image' | 'color' | 'note' | 'link'; src?: string; text?: string; at: string }

export function MoodBoardTab({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const items = useLiveQuery(() => liveItems<Mood>(projectId, 'mood'), [projectId])
  const [dept, setDept] = useState<Dept>('general')
  const [adding, setAdding] = useState<'note' | 'link' | null>(null)
  const [text, setText] = useState('')
  const [color, setColor] = useState('#8a6f4d')
  const [busy, setBusy] = useState(false)
  if (!items) return null

  const mine = items.filter(i => i.data.dept === dept).sort((a, b) => a.data.at.localeCompare(b.data.at))
  const add = (data: Omit<Mood, 'dept' | 'at'>) => saveItem<Mood>(projectId, 'mood', { ...data, dept, at: new Date().toISOString() })

  async function photos(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    setBusy(true)
    try { for (const f of files) await add({ type: 'image', src: await photoToDataUrl(f) }) } finally { setBusy(false) }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    if (adding === 'link') add({ type: 'link', src: /^https?:\/\//.test(t) ? t : `https://${t}` })
    else add({ type: 'note', text: t })
    setText(''); setAdding(null)
  }

  return (
    <>
      <nav className="depts" aria-label="Departamento">
        {DEPTS.map(([id, label]) => {
          const n = items.filter(i => i.data.dept === id).length
          return <button key={id} aria-pressed={dept === id} onClick={() => setDept(id)}>{label}{n > 0 && <span className="count">{n}</span>}</button>
        })}
      </nav>

      {canEdit && <>
        <div className="actions">
          <label className="button">{busy ? 'Guardando fotos…' : 'Fotos'}<input type="file" accept="image/*" multiple hidden onChange={photos} disabled={busy} /></label>
          <span className="color-add">
            <input type="color" value={color} onChange={e => setColor(e.target.value)} aria-label="Elegir color" />
            <button onClick={() => add({ type: 'color', src: color })}>Sumar color</button>
          </span>
          <button aria-pressed={adding === 'note'} onClick={() => setAdding(adding === 'note' ? null : 'note')}>Nota</button>
          <button aria-pressed={adding === 'link'} onClick={() => setAdding(adding === 'link' ? null : 'link')}>Enlace</button>
        </div>
        {adding && (
          <form className="inline" onSubmit={submit}>
            {adding === 'note'
              ? <input autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="Ej.: luz de tungsteno, nada de azules" aria-label="Nota" />
              : <input autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="Pegá un enlace de Pinterest, YouTube…" aria-label="Enlace" inputMode="url" />}
            <button className="primary" disabled={!text.trim()}>Sumar</button>
          </form>
        )}
      </>}

      {mine.length === 0
        ? <p className="muted">Este tablero está vacío. {canEdit ? 'Sumá fotos de referencia, colores o notas para el departamento.' : ''}</p>
        : <ul className="wall">{mine.map(i => <Card key={i.id} projectId={projectId} item={i} canEdit={canEdit} />)}</ul>}
    </>
  )
}

function Card({ projectId, item, canEdit }: { projectId: string; item: Item<Mood>; canEdit: boolean }) {
  const m = item.data
  const remove = canEdit && <button className="wall-x" aria-label="Quitar del tablero" onClick={() => deleteItem(item.id)}>×</button>
  const caption = (placeholder: string) => canEdit
    ? <input className="wall-cap" defaultValue={m.text ?? ''} placeholder={placeholder} aria-label="Descripción"
        onChange={e => saveItem(projectId, 'mood', { ...m, text: e.target.value || undefined }, item.id)} />
    : m.text && <p className="wall-cap">{m.text}</p>

  if (m.type === 'image') return <li className="wall-img"><img src={m.src} alt={m.text ?? 'Referencia'} loading="lazy" />{caption('Agregar descripción')}{remove}</li>
  if (m.type === 'color') return (
    <li className="wall-chip" style={{ '--chip': m.src } as CSSProperties}>
      <span className="chip-swatch" />
      <span className="chip-hex">{m.src?.toUpperCase()}</span>
      {caption('Nombre del color')}{remove}
    </li>
  )
  if (m.type === 'link') {
    const host = (() => { try { return new URL(m.src!).hostname.replace(/^www\./, '') } catch { return m.src } })()
    return <li className="wall-link"><a href={m.src} target="_blank" rel="noopener noreferrer">{host}</a>{caption('¿Qué mirar acá?')}{remove}</li>
  }
  return <li className="wall-note"><p>{m.text}</p>{remove}</li>
}
