import { useLiveQuery } from 'dexie-react-hooks'
import { db, liveScenes, saveBoard } from './db'
import { CATS, tally } from './breakdown'
import { castNumbers, cleanDays, eighths, fmtEighths, type ShootDay } from './stripboard'
import { parseHeading } from './screenplay'
import { chosenByRole, useCandidates } from './Casting'
import { placeBySet, usePlaces } from './places'

const lower = (s: string) => s.toLocaleLowerCase('es')
const longDate = (d?: string) => d ? new Date(d + 'T12:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Sin fecha'

// Hoja de llamado de una jornada: sale del plan de rodaje más el desglose. Se imprime igual que el guion.
export function CallSheet({ projectId, dayId }: { projectId: string; dayId: string }) {
  const project = useLiveQuery(() => db.projects.get(projectId), [projectId])
  const scenes = useLiveQuery(() => liveScenes(projectId), [projectId])
  const board = useLiveQuery(() => db.boards.get(projectId).then(b => b ?? null), [projectId])
  const actors = chosenByRole(useCandidates(projectId))
  const places = placeBySet(usePlaces(projectId))
  if (!project || !scenes || board === undefined) return null

  const { days } = cleanDays(board?.days ?? [], scenes.map(s => s.id))
  const idx = days.findIndex(d => d.id === dayId)
  if (idx < 0) return <section className="page"><p>Esta jornada ya no existe. <a href={`#/p/${projectId}/plan`}>Volver al plan</a></p></section>

  const day = days[idx]
  const canEdit = project.role !== 'viewer'
  // Campos sin controlar (defaultValue): guardan en cada tecla sin que el cursor salte al volver de la base.
  const update = (patch: Partial<ShootDay>) => saveBoard(projectId, days.map(d => d.id === dayId ? { ...d, ...patch } : d))
  const num = new Map(scenes.map((s, i) => [s.id, i + 1]))
  const dayScenes = day.sceneIds.map(id => scenes.find(s => s.id === id)!)
  const cast = castNumbers(scenes)
  const t = tally(dayScenes.map(s => ({ ...s, num: num.get(s.id) })))
  const castRows = [...(t.get('cast')?.values() ?? [])]
    .map(c => ({ ...c, n: cast.get(lower(c.name))! })).sort((a, b) => a.n - b.n)
  const needs = CATS.filter(c => c.id !== 'cast' && t.has(c.id))
  const pages = day.sceneIds.reduce((n, id) => n + eighths(scenes.find(s => s.id === id)!.blocks), 0)

  return (
    <section className="page">
      <div className="actions no-print">
        <a className="button" href={`#/p/${projectId}/plan`}>Volver al plan</a>
        <button className="primary" onClick={() => print()}>Imprimir / Guardar PDF</button>
      </div>

      <article className="callsheet">
        <header className="cs-head">
          <div>
            <h1>{project.name}</h1>
            <p>Hoja de llamado</p>
          </div>
          <div className="cs-day">
            <strong>Jornada {idx + 1} de {days.length}</strong>
            <span>{longDate(day.date)}</span>
          </div>
        </header>

        <div className="cs-call">
          <label className="cs-time">
            <span>Llamado general</span>
            <input type="time" className="no-print" defaultValue={day.call ?? ''} readOnly={!canEdit} onChange={e => update({ call: e.target.value || undefined })} />
            <strong className="print-only">{day.call || '\u00a0'}</strong>
          </label>
          <div className="cs-where">
            <label>
              <span>Lugar de encuentro</span>
              <input defaultValue={day.place ?? ''} readOnly={!canEdit} placeholder={canEdit ? 'Dirección o punto de encuentro' : ''}
                onChange={e => update({ place: e.target.value || undefined })} />
            </label>
            <p>{day.sceneIds.length} {day.sceneIds.length === 1 ? 'escena' : 'escenas'}, {fmtEighths(pages)} pág.</p>
          </div>
        </div>

        <h2>Escenas</h2>
        {dayScenes.length === 0 ? <p className="cs-empty">Esta jornada no tiene escenas. Sumalas desde el plan de rodaje.</p> : (
          <table>
            <thead><tr><th>Esc.</th><th>Decorado</th><th>Momento</th><th className="r">Pág.</th><th className="r">Reparto</th></tr></thead>
            <tbody>
              {dayScenes.map(s => {
                const h = parseHeading(s.blocks.find(b => b.type === 'heading')?.text ?? '')
                const ids = [...(t.get('cast')?.values() ?? [])].filter(c => c.scenes.includes(num.get(s.id)!))
                  .map(c => cast.get(lower(c.name))!).sort((a, b) => a - b)
                return (
                  <tr key={s.id}>
                    <td className="n">{num.get(s.id)}</td>
                    <td>{h.intExt && <small>{h.intExt} </small>}{h.location || 'Sin encabezado'}
                      {places.get(h.location) && <small className="cs-actor">{places.get(h.location)!.name}{places.get(h.location)!.address && `, ${places.get(h.location)!.address}`}</small>}</td>
                    <td>{h.time}</td>
                    <td className="r n">{fmtEighths(eighths(s.blocks))}</td>
                    <td className="r n">{ids.join(' ')}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}

        {castRows.length > 0 && <>
          <h2>Reparto</h2>
          <table>
            <thead><tr><th>N°</th><th>Personaje</th><th>Escenas</th><th className="r">Llamado</th></tr></thead>
            <tbody>
              {castRows.map(c => (
                <tr key={c.n}>
                  <td className="n">{c.n}</td>
                  <td>{c.name}{actors.get(lower(c.name)) && <small className="cs-actor">{actors.get(lower(c.name))}</small>}</td>
                  <td className="n">{c.scenes.join(', ')}</td>
                  <td className="r">
                    <input type="time" aria-label={`Llamado de ${c.name}`} defaultValue={day.castCalls?.[lower(c.name)] ?? ''} readOnly={!canEdit}
                      onChange={e => update({ castCalls: { ...day.castCalls, [lower(c.name)]: e.target.value } })} className="cs-small no-print" />
                    <span className="print-only">{day.castCalls?.[lower(c.name)]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>}

        {needs.length > 0 && <>
          <h2>Qué hace falta</h2>
          <dl className="cs-needs">
            {needs.map(c => (
              <div key={c.id}>
                <dt>{c.label}</dt>
                <dd>{[...t.get(c.id)!.values()].map(e => `${e.name} (${e.scenes.join(', ')})`).join(', ')}</dd>
              </div>
            ))}
          </dl>
        </>}

        <h2>Notas</h2>
        <textarea className="cs-notes" defaultValue={day.notes ?? ''} readOnly={!canEdit} rows={3}
          placeholder={canEdit ? 'Clima, estacionamiento, comidas, contactos…' : ''}
          onChange={e => update({ notes: e.target.value || undefined })} />
      </article>
    </section>
  )
}
