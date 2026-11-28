import { lazy, Suspense, useState, type ChangeEvent, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Session } from '@supabase/supabase-js'
import { addScene, db, deleteProject, liveScenes, renameProject, replaceScript, type Scene } from './db'
import { dayNight, parseFdx, parseFountain, parseHeading, splitScenes, toFountain } from './screenplay'
import { ROLE } from './Projects'
import { supabase } from './sync'
import { BreakdownTab } from './Breakdown'
import { StripboardTab } from './Stripboard'
import { CastingTab } from './Casting'
import { MoodBoardTab } from './MoodBoard'
import { ShotsTab } from './Shots'

// El mapa (Leaflet) se baja solo al abrir la pestaña.
const LocationsTab = lazy(() => import('./Locations'))

// En el orden de trabajo de una producción.
const TABS: [string, string][] = [
  ['escenas', 'Escenas'], ['desglose', 'Desglose'], ['casting', 'Casting'], ['locaciones', 'Locaciones'], ['arte', 'Mood boards'],
  ['planos', 'Planos'], ['plan', 'Plan de rodaje'], ['ajustes', 'Equipo y ajustes'],
]

const LOCK_MS = 5 * 60_000 // igual que en lock_scene del servidor

export const lockedByOther = (s: Scene, userId?: string) =>
  !!s.lockedBy && s.lockedBy !== userId && !!s.lockedAt && Date.now() - Date.parse(s.lockedAt) < LOCK_MS

export function ProjectView({ projectId, tab, session }: { projectId: string; tab: string; session: Session | null }) {
  const project = useLiveQuery(() => db.projects.get(projectId).then(p => p ?? null), [projectId])
  const scenes = useLiveQuery(() => liveScenes(projectId), [projectId])
  if (project === undefined || scenes === undefined) return null
  if (!project || project.deleted) return <section className="page"><p>Este proyecto no existe o fue borrado. <a href="#/">Volver</a></p></section>

  const base = `#/p/${projectId}`
  const canEdit = project.role !== 'viewer'
  return (
    <section className="page">
      <p className="crumbs"><a href="#/">Proyectos</a></p>
      <h1>{project.name} <span className="chip">{ROLE[project.role]}</span></h1>
      <nav className="tabs">
        {TABS.map(([id, label]) => <a key={id} href={`${base}/${id}`} aria-current={tab === id ? 'page' : undefined}>{label}</a>)}
      </nav>
      {tab === 'ajustes'
        ? <Settings projectId={projectId} name={project.name} role={project.role} inviteCode={project.inviteCode} session={session} />
        : tab === 'locaciones' ? <Suspense fallback={<p className="muted">Cargando el mapa…</p>}><LocationsTab projectId={projectId} scenes={scenes} canEdit={canEdit} /></Suspense>
        : tab === 'planos' ? <ShotsTab projectId={projectId} scenes={scenes} canEdit={canEdit} />
        : tab === 'arte' ? <MoodBoardTab projectId={projectId} canEdit={canEdit} />
        : tab === 'casting' ? <CastingTab projectId={projectId} scenes={scenes} canEdit={canEdit} />
        : tab === 'plan' ? <StripboardTab projectId={projectId} scenes={scenes} canEdit={canEdit} />
        : tab === 'desglose' ? <BreakdownTab projectId={projectId} scenes={scenes} />
        : <SceneList projectId={projectId} name={project.name} scenes={scenes} canEdit={project.role !== 'viewer'} userId={session?.user.id} />}
    </section>
  )
}

function SceneList({ projectId, name, scenes, canEdit, userId }:
  { projectId: string; name: string; scenes: Scene[]; canEdit: boolean; userId?: string }) {
  const [msg, setMsg] = useState<string | null>(null)

  async function newScene() {
    const id = await addScene(projectId, [{ type: 'heading', text: '' }])
    location.hash = `#/p/${projectId}/s/${id}`
  }

  async function importFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
    try {
      let blocks
      if (isPdf) {
        setMsg('Leyendo el PDF…')
        // pdf.js se descarga recién acá: no pesa para quien no importa PDFs.
        const { readPdf, pagesToBlocks } = await import('./pdfScript')
        blocks = pagesToBlocks(await readPdf(await file.arrayBuffer()))
        if (!blocks.length) return setMsg('Este PDF no tiene texto: parece escaneado (una foto del papel). Pedí el PDF exportado desde el programa de guion, o el archivo .fdx o .fountain.')
      } else {
        const text = await file.text()
        blocks = /\.fdx$/i.test(file.name) ? parseFdx(text) : parseFountain(text)
      }
      if (!blocks.length) return setMsg('No se encontró texto de guion en el archivo.')
      if (scenes.length && !confirm(`Esto reemplaza las ${scenes.length} escenas actuales. ¿Seguir?`)) return
      const split = splitScenes(blocks)
      await replaceScript(projectId, split)
      setMsg(isPdf
        ? `Importadas ${split.length} escenas desde el PDF. Revisá algunas: el tipo de cada bloque se deduce por su sangría.`
        : `Importadas ${split.length} escenas.`)
    } catch (err) {
      const e = err as Error
      setMsg(e.name === 'PasswordException' ? 'El PDF tiene contraseña. Pedí una copia sin contraseña.' : `No se pudo importar: ${e.message}`)
    }
  }

  function exportFountain() {
    const url = URL.createObjectURL(new Blob([toFountain(scenes.map(s => s.blocks))], { type: 'text/plain' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.fountain` })
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      {scenes.length === 0 && <p className="muted">Sin escenas todavía. Creá la primera o importá un guion: PDF, .fdx de Final Draft o .fountain.</p>}
      <ol className="list scenes">
        {scenes.map((s, i) => {
          const h = parseHeading(s.blocks.find(b => b.type === 'heading')?.text ?? '')
          return (
            <li key={s.id}>
              <a href={`#/p/${projectId}/s/${s.id}`} className={`row ${dayNight(h.time)}`}>
                <span className="num">{i + 1}</span>
                <span className="grow">{h.location || <em className="muted">Sin encabezado</em>}</span>
                {h.intExt && <span className="chip">{h.intExt}</span>}
                {h.time && <span className="chip">{h.time}</span>}
                {lockedByOther(s, userId) && <span className="chip warn" title="Otra persona la está editando">En edición</span>}
              </a>
            </li>
          )
        })}
      </ol>
      <div className="actions">
        {canEdit && <button className="primary" onClick={newScene}>Nueva escena</button>}
        {canEdit && <label className="button">Importar guion<input type="file" accept=".fountain,.txt,.fdx,.pdf,application/pdf" hidden onChange={importFile} /></label>}
        {scenes.length > 0 && <button onClick={exportFountain}>Exportar .fountain</button>}
        {scenes.length > 0 && <a className="button" href={`#/p/${projectId}/imprimir`}>Imprimir / PDF</a>}
        {scenes.length > 0 && <a className="button" href={`#/p/${projectId}/dos-columnas`}>Dos columnas</a>}
      </div>
      {msg && <p className="muted" role="status">{msg}</p>}
    </>
  )
}

function Settings({ projectId, name, role, inviteCode, session }:
  { projectId: string; name: string; role: string; inviteCode?: string; session: Session | null }) {
  const [newName, setNewName] = useState(name)
  const [copied, setCopied] = useState(false)
  const isOwner = role === 'owner'
  const link = inviteCode && `${location.origin}${location.pathname}#/unirse/${inviteCode}`

  function rename(e: FormEvent) {
    e.preventDefault()
    if (newName.trim() && newName.trim() !== name) renameProject(projectId, newName.trim())
  }

  async function remove() {
    if (!confirm(`¿Borrar "${name}" para todo el equipo?`)) return
    await deleteProject(projectId)
    location.hash = '#/'
  }

  async function copy() {
    try { await navigator.clipboard.writeText(link!); setCopied(true) } catch { prompt('Copiá el enlace:', link!) }
  }

  return (
    <div className="stack">
      <h2>Equipo</h2>
      {!supabase ? <p className="muted">No hay servidor configurado: el proyecto vive solo en este dispositivo.</p>
        : !session ? <p className="muted"><a href="#/cuenta">Iniciá sesión</a> para compartir el proyecto.</p>
        : !isOwner ? <p className="muted">Solo el dueño puede invitar gente.</p>
        : !link ? <p className="muted">El enlace de invitación aparece cuando el proyecto termina de sincronizarse.</p>
        : (
          <div className="card stack">
            <p>Mandá este enlace a quien quieras sumar. Entra como editor.</p>
            <input readOnly value={link} onFocus={e => e.target.select()} aria-label="Enlace de invitación" />
            <button onClick={copy}>{copied ? 'Copiado' : 'Copiar enlace'}</button>
          </div>
        )}

      {isOwner && <>
        <h2>Proyecto</h2>
        <form className="inline" onSubmit={rename}>
          <input value={newName} onChange={e => setNewName(e.target.value)} aria-label="Nombre del proyecto" />
          <button disabled={!newName.trim() || newName.trim() === name}>Renombrar</button>
        </form>
        <button className="danger" onClick={remove}>Borrar proyecto</button>
      </>}
    </div>
  )
}
