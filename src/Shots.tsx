import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, deleteItem, liveItems, liveScenes, saveItem, type Item, type Scene } from './db'
import { parseHeading } from './screenplay'
import { composeFrame, defaultSet, fmtTime, MOVES, newShot, orderShots, SIZES, type Shot, type Size } from './shots'
import { DrawLayers } from './Draw'

// three.js pesa: se baja solo al abrir el armado 3D.
const Blocking3D = lazy(() => import('./Blocking3D'))

export const useShots = (projectId: string) => useLiveQuery(() => liveItems<Shot>(projectId, 'shot'), [projectId])

const sceneTitle = (s: Scene) => parseHeading(s.blocks.find(b => b.type === 'heading')?.text ?? '').location || 'Sin encabezado'

// Pestaña Planos: la lista de planos de cada escena, con su cuadro.
export function ShotsTab({ projectId, scenes, canEdit }: { projectId: string; scenes: Scene[]; canEdit: boolean }) {
  const shots = useShots(projectId)
  if (!shots) return null
  if (!scenes.length) return <p className="muted">Sin escenas todavía. Escribí o importá el guion en la pestaña Escenas.</p>

  const ordered = orderShots(scenes.map(s => s.id), shots)
  const total = ordered.reduce((n, o) => n + Math.max(0.5, o.item.data.duration || 0), 0)

  async function add(sceneId: string) {
    const mine = shots!.filter(s => s.data.sceneId === sceneId)
    const id = await saveItem(projectId, 'shot', newShot(sceneId, Math.max(0, ...mine.map(s => s.data.pos)) + 1))
    location.hash = `#/p/${projectId}/plano/${id}`
  }

  // Intercambia posición con el vecino de la misma escena.
  function swap(a: Item<Shot>, b: Item<Shot>) {
    saveItem(projectId, 'shot', { ...a.data, pos: b.data.pos }, a.id)
    saveItem(projectId, 'shot', { ...b.data, pos: a.data.pos }, b.id)
  }

  return (
    <>
      <div className="actions">
        {ordered.length > 0 && <a className="button primary" href={`#/p/${projectId}/animatic`}>Ver animatic</a>}
        <span className="muted">{ordered.length} {ordered.length === 1 ? 'plano' : 'planos'}, {fmtTime(total)} de animatic</span>
      </div>
      {scenes.map((s, i) => {
        const mine = ordered.filter(o => o.item.data.sceneId === s.id)
        return (
          <section key={s.id} className="shot-scene">
            <h3><span className="num">{i + 1}</span>{sceneTitle(s)}</h3>
            {mine.length > 0 && (
              <ol className="shotlist">
                {mine.map((o, j) => {
                  const d = o.item.data
                  return (
                    <li key={o.item.id}>
                      <a href={`#/p/${projectId}/plano/${o.item.id}`} className="shot-row">
                        <span className="shot-thumb">{d.frame ? <img src={d.frame} alt="" loading="lazy" /> : <span>{o.label}</span>}</span>
                        <span className="shot-meta">
                          <strong>{o.label} <abbr title={SIZES[d.size]}>{d.size}</abbr></strong>
                          <span className="muted">{d.move}, {d.duration} s</span>
                          {d.desc && <span className="shot-desc">{d.desc}</span>}
                        </span>
                      </a>
                      {canEdit && (
                        <span className="shot-move">
                          <button disabled={j === 0} onClick={() => swap(o.item, mine[j - 1].item)} aria-label={`Subir plano ${o.label}`}>↑</button>
                          <button disabled={j === mine.length - 1} onClick={() => swap(o.item, mine[j + 1].item)} aria-label={`Bajar plano ${o.label}`}>↓</button>
                        </span>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}
            {canEdit && <button className="add-shot" onClick={() => add(s.id)}>Nuevo plano</button>}
          </section>
        )
      })}
    </>
  )
}

// Editor de un plano: datos, armado 3D y dibujo por capas.
export function ShotEditor({ projectId, shotId }: { projectId: string; shotId: string }) {
  const item = useLiveQuery(() => db.items.get(shotId).then(i => (i as Item<Shot> | undefined) ?? null), [shotId])
  const scenes = useLiveQuery(() => liveScenes(projectId), [projectId])
  const shots = useShots(projectId)
  const role = useLiveQuery(() => db.projects.get(projectId).then(p => p?.role ?? null), [projectId])
  const [mode, setMode] = useState<'3d' | 'draw'>('3d')
  const latest = useRef<Shot | null>(null)
  const timer = useRef<number | undefined>(undefined)

  // Mientras se edita manda la copia local; se guarda con una pausa para no recomponer el cuadro en cada movimiento.
  if (item && !latest.current) latest.current = item.data
  const flush = async () => {
    clearTimeout(timer.current)
    timer.current = undefined
    const s = latest.current
    if (!s) return
    await saveItem(projectId, 'shot', { ...s, frame: await composeFrame(s) }, shotId)
  }
  useEffect(() => () => { if (timer.current !== undefined) flush() }, [])
  const update = (patch: Partial<Shot>) => {
    latest.current = { ...latest.current!, ...patch }
    clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 350)
  }

  if (item === undefined || !scenes || !shots || role === undefined) return null // el rol decide si se puede editar: esperar a conocerlo
  if (!item || item.deleted) return <section className="page"><p>Este plano no existe o fue borrado. <a href={`#/p/${projectId}/planos`}>Volver</a></p></section>

  const canEdit = role === 'owner' || role === 'editor'
  const shot = latest.current!
  const ordered = orderShots(scenes.map(s => s.id), shots)
  const idx = ordered.findIndex(o => o.item.id === shotId)
  const prev = ordered[idx - 1], next = ordered[idx + 1]
  const scene = scenes.find(s => s.id === shot.sceneId)

  async function remove() {
    if (!confirm('¿Borrar este plano?')) return
    clearTimeout(timer.current); timer.current = undefined
    await deleteItem(shotId)
    location.hash = `#/p/${projectId}/planos`
  }

  return (
    <section className="page editor shot-editor">
      <nav className="scene-nav">
        <a href={`#/p/${projectId}/planos`}>Planos</a>
        {prev ? <a href={`#/p/${projectId}/plano/${prev.item.id}`} aria-label="Plano anterior">‹</a> : <span />}
        <strong>Plano {ordered[idx]?.label}</strong>
        {next ? <a href={`#/p/${projectId}/plano/${next.item.id}`} aria-label="Plano siguiente">›</a> : <span />}
      </nav>
      {scene && <p className="muted shot-of">Escena {ordered[idx]?.sceneNum}, {sceneTitle(scene)}</p>}

      <fieldset className="shot-fields" disabled={!canEdit}>
        <label>Tamaño
          <select defaultValue={shot.size} onChange={e => update({ size: e.target.value as Size })}>
            {Object.entries(SIZES).map(([k, v]) => <option key={k} value={k}>{v} ({k})</option>)}
          </select>
        </label>
        <label>Movimiento
          <select defaultValue={shot.move} onChange={e => update({ move: e.target.value })}>
            {MOVES.map(m => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label>Duración (s)
          <input type="number" min={0.5} max={120} step={0.5} defaultValue={shot.duration} inputMode="decimal"
            onChange={e => { const v = parseFloat(e.target.value); if (v > 0) update({ duration: v }) }} />
        </label>
        <label className="wide">Qué se ve
          <textarea className="notes" rows={2} defaultValue={shot.desc} placeholder="Lucía entra por el fondo; la cámara la espera."
            onChange={e => update({ desc: e.target.value })} />
        </label>
      </fieldset>

      <div className="seg" role="tablist" aria-label="Herramienta">
        <button role="tab" aria-selected={mode === '3d'} onClick={() => setMode('3d')}>Armado 3D</button>
        <button role="tab" aria-selected={mode === 'draw'} onClick={() => { flush(); setMode('draw') }}>Dibujo</button>
      </div>

      {mode === '3d'
        ? <Suspense fallback={<p className="muted">Cargando el armado 3D…</p>}>
            <Blocking3D value={shot.set3d ?? defaultSet()} isNew={!shot.set3d} readOnly={!canEdit}
              characters={characters(scene)} onChange={(set3d, render) => update({ set3d, render })} />
          </Suspense>
        : <DrawLayers key={shot.render ?? 'sin-3d'} shot={shot} readOnly={!canEdit} onChange={update} />}

      {canEdit && <div className="actions"><button className="danger" onClick={remove}>Borrar plano</button></div>}
    </section>
  )
}

const characters = (s?: Scene) => [...new Set((s?.blocks ?? []).filter(b => b.type === 'character').map(b => b.text.replace(/\(.*?\)/g, '').trim()))]
