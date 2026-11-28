import { useLiveQuery } from 'dexie-react-hooks'
import { db, liveScenes } from './db'
import { twoColumns } from './screenplay'

// Guion con formato estándar. El PDF sale del "Guardar como PDF" del navegador.
export function PrintScript({ projectId }: { projectId: string }) {
  const project = useLiveQuery(() => db.projects.get(projectId), [projectId])
  const scenes = useLiveQuery(() => liveScenes(projectId), [projectId])
  if (!project || !scenes) return null

  return (
    <section className="page print-view">
      <div className="actions no-print">
        <a className="button" href={`#/p/${projectId}/escenas`}>Volver</a>
        <button className="primary" onClick={() => print()}>Imprimir / Guardar PDF</button>
      </div>
      <p className="muted no-print">En el cuadro de impresión elegí «Guardar como PDF» como destino.</p>
      <article className="script">
        <header className="title-page"><h1>{project.name}</h1></header>
        {scenes.map((s, i) => s.blocks.map((b, j) => (
          <p key={`${s.id}-${j}`} className={`b-${b.type}`} data-num={b.type === 'heading' && j === 0 ? i + 1 : undefined}>{b.text}</p>
        )))}
      </article>
    </section>
  )
}

// Guion a dos columnas: imagen | sonido, fila por fila. Se imprime igual que el guion.
export function TwoColumnScript({ projectId }: { projectId: string }) {
  const project = useLiveQuery(() => db.projects.get(projectId), [projectId])
  const scenes = useLiveQuery(() => liveScenes(projectId), [projectId])
  if (!project || !scenes) return null

  return (
    <section className="page print-view">
      <div className="actions no-print">
        <a className="button" href={`#/p/${projectId}/escenas`}>Volver</a>
        <button className="primary" onClick={() => print()}>Imprimir / Guardar PDF</button>
      </div>
      <article className="script av">
        <header className="title-page"><h1>{project.name}</h1></header>
        <div className="av-head" aria-hidden><span>Imagen</span><span>Sonido</span></div>
        {scenes.map((s, i) => twoColumns(s.blocks).map((r, j) => (
          <div key={`${s.id}-${j}`} className="av-row">
            <div>{r.video.map((b, k) => <p key={k} className={`b-${b.type}`} data-num={b.type === 'heading' && j === 0 && k === 0 ? i + 1 : undefined}>{b.text}</p>)}</div>
            <div>{r.audio.map((b, k) => <p key={k} className={`a-${b.type}`}>{b.text}</p>)}</div>
          </div>
        )))}
      </article>
    </section>
  )
}
