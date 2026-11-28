import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, liveScenes, saveSceneElements, type Scene } from './db'
import { CAT, CATS, sceneElements, segments, tally, type Cat, type Element } from './breakdown'
import { parseHeading } from './screenplay'
import { useSceneLock } from './SceneEditor'
import { exportExcel } from './Stripboard'

const tint = (cat: Cat) => ({ '--c': CAT[cat].color }) as CSSProperties
const same = (a: string, b: string) => a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es')

// Pestaña Desglose: totales por categoría y en qué escenas aparece cada cosa.
export function BreakdownTab({ projectId, scenes }: { projectId: string; scenes: Scene[] }) {
  const t = tally(scenes)
  if (!scenes.length) return <p className="muted">Sin escenas todavía. Escribí o importá el guion en la pestaña Escenas.</p>

  return (
    <>
      <p className="muted">Abrí una escena, seleccioná una palabra y elegí su categoría. Los personajes con diálogo entran solos al reparto.</p>
      <ol className="list scenes">
        {scenes.map((s, i) => {
          const els = sceneElements(s.blocks, s.elements)
          return (
            <li key={s.id}>
              <a href={`#/p/${projectId}/d/${s.id}`} className="row">
                <span className="num">{i + 1}</span>
                <span className="grow">{parseHeading(s.blocks.find(b => b.type === 'heading')?.text ?? '').location || <em className="muted">Sin encabezado</em>}</span>
                <span className="ticks" aria-label={`${els.length} elementos`}>
                  {els.map((e, j) => <i key={j} style={tint(e.cat)} title={`${CAT[e.cat].label}: ${e.name}`} />)}
                </span>
              </a>
            </li>
          )
        })}
      </ol>

      <div className="actions"><button onClick={() => exportExcel(projectId)}>Exportar a Excel</button></div>

      <h2>Elementos</h2>
      {CATS.filter(c => t.has(c.id)).map(c => {
        const items = [...t.get(c.id)!.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))
        return (
          <details key={c.id} className="cat" style={tint(c.id)} open>
            <summary><span className={`swatch s-${c.id}`} />{c.label}<span className="count">{items.length}</span></summary>
            <ul>
              {items.map(it => (
                <li key={it.name}><span>{it.name}</span><span className="muted">{it.scenes.length === 1 ? 'Escena' : 'Escenas'} {it.scenes.join(', ')}</span></li>
              ))}
            </ul>
          </details>
        )
      })}
    </>
  )
}

// Rayado de una escena: el guion en papel con los elementos resaltados, y la hoja de desglose abajo.
export function SceneBreakdown({ projectId, sceneId }: { projectId: string; sceneId: string }) {
  const scene = useLiveQuery(() => db.scenes.get(sceneId).then(s => s ?? null), [sceneId])
  const scenes = useLiveQuery(() => liveScenes(projectId), [projectId])
  const role = useLiveQuery(() => db.projects.get(projectId).then(p => p?.role ?? null), [projectId])
  const [lock, setLock] = useState<boolean | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [manual, setManual] = useState('')
  const [manualCat, setManualCat] = useState<Cat>('props')
  const paper = useRef<HTMLElement>(null)
  const picked = useRef('')

  const canEditRole = role === 'owner' || role === 'editor'
  useSceneLock(sceneId, canEditRole, setLock)
  const canMark = canEditRole && lock === true && !!scene && !scene.deleted

  // En el celular tocar un botón puede borrar la selección: se guarda la última hecha sobre el guion.
  useEffect(() => {
    const on = () => {
      const sel = getSelection()
      const text = sel?.toString().replace(/\s+/g, ' ').trim() ?? ''
      if (text && paper.current?.contains(sel!.anchorNode)) { picked.current = text.slice(0, 80); setHint(null) }
    }
    document.addEventListener('selectionchange', on)
    return () => document.removeEventListener('selectionchange', on)
  }, [])

  if (!scene || !scenes) return null
  const marked = scene.elements ?? []
  const all = sceneElements(scene.blocks, marked)

  // Una palabra va en una sola categoría: marcarla de nuevo la cambia.
  function add(cat: Cat, name: string) {
    const clean = name.replace(/\s+/g, ' ').trim()
    if (!clean) return
    saveSceneElements(sceneId, [...marked.filter(e => !same(e.name, clean)), { cat, name: clean }])
  }

  function mark(cat: Cat) {
    if (!picked.current) return setHint('Primero seleccioná una palabra del guion.')
    add(cat, picked.current)
    picked.current = ''
    getSelection()?.removeAllRanges()
  }

  const remove = (e: Element) => saveSceneElements(sceneId, marked.filter(m => !(m.cat === e.cat && same(m.name, e.name))))

  function addManual(e: FormEvent) {
    e.preventDefault()
    add(manualCat, manual)
    setManual('')
  }

  const idx = scenes.findIndex(s => s.id === sceneId)
  const prev = scenes[idx - 1], next = scenes[idx + 1]
  const notice = !canEditRole ? 'Solo lectura: tu rol en este proyecto no permite marcar.'
    : lock === false ? 'Otra persona está editando esta escena. Se habilita sola cuando termine.'
    : lock === null ? 'Abriendo…' : null

  return (
    <section className="page editor">
      <nav className="scene-nav">
        <a href={`#/p/${projectId}/desglose`}>Desglose</a>
        {prev ? <a href={`#/p/${projectId}/d/${prev.id}`} aria-label="Escena anterior">‹</a> : <span />}
        <strong>Escena {idx + 1} de {scenes.length}</strong>
        {next ? <a href={`#/p/${projectId}/d/${next.id}`} aria-label="Escena siguiente">›</a> : <span />}
      </nav>
      {notice && <p className="muted" role="status">{notice}</p>}

      <article className="script rayado" ref={paper}>
        {scene.blocks.map((b, i) => (
          <p key={i} className={`b-${b.type}`}>
            {segments(b.text, all).map((s, j) => s.cat
              ? <mark key={j} className={`mk s-${s.cat}`} style={tint(s.cat)} title={CAT[s.cat].label}>{s.text}</mark>
              : s.text)}
          </p>
        ))}
      </article>

      <h2>Hoja de desglose</h2>
      {all.length === 0 && <p className="muted">Nada marcado en esta escena.</p>}
      <dl className="sheet">
        {CATS.filter(c => all.some(e => e.cat === c.id)).map(c => (
          <div key={c.id} style={tint(c.id)}>
            <dt><span className={`swatch s-${c.id}`} />{c.label}</dt>
            <dd>
              {all.filter(e => e.cat === c.id).map(e => marked.some(m => m.cat === e.cat && same(m.name, e.name)) && canMark
                ? <button key={e.name} className="tag" onClick={() => remove(e)} aria-label={`Quitar ${e.name}`}>{e.name}<span className="x" aria-hidden>×</span></button>
                : <span key={e.name} className="tag" title={c.id === 'cast' ? 'Sale de los diálogos' : undefined}>{e.name}</span>)}
            </dd>
          </div>
        ))}
      </dl>

      {canMark && <>
        <form className="inline add" onSubmit={addManual}>
          <input value={manual} onChange={e => setManual(e.target.value)} placeholder="Algo que no está escrito, ej. paraguas" aria-label="Elemento" />
          <select value={manualCat} onChange={e => setManualCat(e.target.value as Cat)} aria-label="Categoría">
            {CATS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <button disabled={!manual.trim()}>Agregar</button>
        </form>
        {hint && <p className="muted" role="status">{hint}</p>}
        <div className="toolbar" role="toolbar" aria-label="Marcar la selección como">
          {CATS.map(c => (
            <button key={c.id} style={tint(c.id)}
              onPointerDown={e => e.preventDefault() /* que no se pierda la selección */}
              onMouseDown={e => e.preventDefault()}
              onClick={() => mark(c.id)}>
              <span className={`swatch s-${c.id}`} />{c.label}
            </button>
          ))}
        </div>
      </>}
    </section>
  )
}
