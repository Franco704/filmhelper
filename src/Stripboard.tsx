import { useLiveQuery } from 'dexie-react-hooks'
import { db, liveScenes, saveBoard, type Scene } from './db'
import { sceneElements } from './breakdown'
import { castNumbers, cleanDays, eighths, fmtEighths, moveScene, stripKind, workbook, type ShootDay } from './stripboard'
import { download, xlsx } from './xlsx'
import { parseHeading } from './screenplay'
import { newId } from './id'

// Planilla con plan, desglose y reparto. Lee de la base local, así sirve desde cualquier pestaña.
export async function exportExcel(projectId: string) {
  const [project, scenes, board] = await Promise.all([db.projects.get(projectId), liveScenes(projectId), db.boards.get(projectId)])
  download(`${project?.name ?? 'proyecto'}.xlsx`, xlsx(workbook(scenes, board?.days ?? [])), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}

const heading = (s: Scene) => s.blocks.find(b => b.type === 'heading')?.text ?? ''

// Pestaña Plan de rodaje: tiras de colores agrupadas en jornadas, como un stripboard de cartulina.
export function StripboardTab({ projectId, scenes, canEdit }: { projectId: string; scenes: Scene[]; canEdit: boolean }) {
  const board = useLiveQuery(() => db.boards.get(projectId).then(b => b ?? null), [projectId])
  if (board === undefined) return null
  if (!scenes.length) return <p className="muted">Sin escenas todavía. Escribí o importá el guion en la pestaña Escenas.</p>

  const num = new Map(scenes.map((s, i) => [s.id, i + 1]))
  const byId = new Map(scenes.map(s => [s.id, s]))
  const { days, unscheduled } = cleanDays(board?.days ?? [], scenes.map(s => s.id))
  const cast = castNumbers(scenes)
  const len = (ids: string[]) => ids.reduce((n, id) => n + eighths(byId.get(id)!.blocks), 0)
  const save = (d: ShootDay[]) => saveBoard(projectId, d)

  function removeDay(d: ShootDay, i: number) {
    if (d.sceneIds.length && !confirm(`Las ${d.sceneIds.length} escenas de la jornada ${i + 1} vuelven a Sin programar. ¿Seguir?`)) return
    save(days.filter(x => x.id !== d.id))
  }

  function strip(id: string, day: string | null, i: number, count: number) {
    const s = byId.get(id)!
    const h = parseHeading(heading(s))
    const ids = [...new Set(sceneElements(s.blocks, s.elements).filter(e => e.cat === 'cast')
      .map(e => cast.get(e.name.toLocaleLowerCase('es'))!))].sort((a, b) => a - b)
    const n = num.get(id)!
    return (
      <li key={id} className={`strip ${stripKind(heading(s))}`}>
        <span className="sn">{n}</span>
        <span className="ie">{h.intExt || 'INT'}<br />{h.time || 'DÍA'}</span>
        <a className="loc" href={`#/p/${projectId}/s/${id}`}>{h.location || 'Sin encabezado'}</a>
        <span className="len" title="Páginas">{fmtEighths(eighths(s.blocks))}</span>
        <span className="ids" title="Reparto">{ids.join(' ')}</span>
        {canEdit && (
          <span className="ctl">
            {day && <>
              <button disabled={i === 0} onClick={() => save(moveScene(days, id, day, i - 1))} aria-label={`Subir escena ${n}`}>↑</button>
              <button disabled={i === count - 1} onClick={() => save(moveScene(days, id, day, i + 1))} aria-label={`Bajar escena ${n}`}>↓</button>
            </>}
            <select value={day ?? ''} onChange={e => save(moveScene(days, id, e.target.value || null))} aria-label={`Jornada de la escena ${n}`}>
              <option value="">Sin programar</option>
              {days.map((d, j) => <option key={d.id} value={d.id}>Jornada {j + 1}</option>)}
            </select>
          </span>
        )}
      </li>
    )
  }

  const scheduled = scenes.length - unscheduled.length
  return (
    <>
      <p className="muted">
        {days.length ? `${days.length} ${days.length === 1 ? 'jornada' : 'jornadas'}, ${scheduled} de ${scenes.length} escenas programadas.`
          : 'Agregá la primera jornada y pasá escenas desde Sin programar.'}
      </p>
      <p className="legend">
        <span className="strip-key int-day">INT día</span><span className="strip-key ext-day">EXT día</span>
        <span className="strip-key int-night">INT noche</span><span className="strip-key ext-night">EXT noche</span>
      </p>
      {cast.size > 0 && (
        <details className="castlist">
          <summary>Números de reparto</summary>
          <ol>{[...cast].map(([name, n]) => <li key={n} value={n}>{name.toLocaleUpperCase('es')}</li>)}</ol>
        </details>
      )}

      <div className="board">
        {days.map((d, i) => (
          <section key={d.id} className="day" aria-label={`Jornada ${i + 1}`}>
            <header>
              <h3>Jornada {i + 1}</h3>
              {canEdit
                ? <input type="date" value={d.date ?? ''} aria-label={`Fecha de la jornada ${i + 1}`}
                    onChange={e => save(days.map(x => x.id === d.id ? { ...x, date: e.target.value || undefined } : x))} />
                : d.date && <span className="muted">{new Date(d.date + 'T12:00').toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' })}</span>}
              {canEdit && <button className="danger" onClick={() => removeDay(d, i)} aria-label={`Quitar jornada ${i + 1}`}>Quitar</button>}
            </header>
            {d.sceneIds.length === 0
              ? <p className="muted empty">Sin escenas. Elegí «Jornada {i + 1}» en una escena de abajo.</p>
              : <ol className="strips">{d.sceneIds.map((id, j) => strip(id, d.id, j, d.sceneIds.length))}</ol>}
            <p className="daybreak">
              <span>Fin de la jornada {i + 1}: {fmtEighths(len(d.sceneIds))} pág., {d.sceneIds.length} {d.sceneIds.length === 1 ? 'escena' : 'escenas'}</span>
              <a href={`#/p/${projectId}/llamado/${d.id}`}>Hoja de llamado</a>
            </p>
          </section>
        ))}
        <div className="actions">
          {canEdit && <button className="primary" onClick={() => save([...days, { id: newId(), sceneIds: [] }])}>Agregar jornada</button>}
          <button onClick={() => exportExcel(projectId)}>Exportar a Excel</button>
        </div>

        {unscheduled.length > 0 && (
          <section className="day bank" aria-label="Sin programar">
            <header><h3>Sin programar</h3><span className="muted">{fmtEighths(len(unscheduled))} pág.</span></header>
            <ol className="strips">{unscheduled.map((id, j) => strip(id, null, j, unscheduled.length))}</ol>
          </section>
        )}
      </div>
    </>
  )
}
