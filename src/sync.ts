import { createClient, type Session } from '@supabase/supabase-js'
import { db, type Board, type Item, type Project, type Role, type Scene } from './db'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
// Sin credenciales la app sigue funcionando, solo en este dispositivo.
export const supabase = url && key ? createClient(url, key) : null

const cursorKey = (uid: string) => `filmhelper.cursor.${uid}`
const readCursor = (uid: string) => { try { return localStorage.getItem(cursorKey(uid)) } catch { return null } }
const writeCursor = (uid: string, v: string) => { try { localStorage.setItem(cursorKey(uid), v) } catch { /* sin storage: vuelve a bajar todo */ } }

let running: Promise<string | null> | null = null

// Devuelve un mensaje de error o null. Nunca pisa cambios locales sin subir.
export function sync(): Promise<string | null> {
  running ??= doSync().finally(() => { running = null })
  return running
}

async function doSync(): Promise<string | null> {
  if (!supabase || !navigator.onLine) return null
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return null
  const uid = session.user.id
  const errors: string[] = []

  // 1. Subir proyectos y escenas con cambios.
  const dirtyProjects = await db.projects.where({ dirty: 1 }).toArray()
  for (const p of dirtyProjects) {
    const { error } = await supabase.from('projects').upsert({ id: p.id, name: p.name, deleted: p.deleted })
    if (error) errors.push(`Proyecto "${p.name}": ${error.message}`)
    else await markClean('projects', p.id, p.rev)
  }
  const dirtyScenes = await db.scenes.where({ dirty: 1 }).toArray()
  if (dirtyScenes.length) {
    const { error } = await supabase.from('scenes').upsert(dirtyScenes.map(s => ({
      id: s.id, project_id: s.projectId, pos: s.pos, blocks: s.blocks, elements: s.elements ?? [], deleted: s.deleted,
    })))
    if (error) errors.push(`Escenas: ${error.message}`)
    else for (const s of dirtyScenes) await markClean('scenes', s.id, s.rev)
  }

  for (const b of await db.boards.where({ dirty: 1 }).toArray()) {
    const { error } = await supabase.from('boards').upsert({ id: b.id, days: b.days, deleted: b.deleted })
    if (error) errors.push(`Plan de rodaje: ${error.message}`)
    else await markClean('boards', b.id, b.rev)
  }

  // De a 20: con fotos adentro una sola subida puede pasar el límite de tamaño del pedido.
  const dirtyItems = await db.items.where({ dirty: 1 }).toArray()
  for (let i = 0; i < dirtyItems.length; i += 20) {
    const chunk = dirtyItems.slice(i, i + 20)
    const { error } = await supabase.from('items').upsert(chunk.map(it => ({
      id: it.id, project_id: it.projectId, kind: it.kind, data: it.data, deleted: it.deleted,
    })))
    if (error) { errors.push(`Datos: ${error.message}`); break }
    for (const it of chunk) await markClean('items', it.id, it.rev)
  }

  // 2. Bajar lo que cambió en el servidor desde la última vez.
  // shortcut: se resta 1 minuto al cursor para no perder filas confirmadas tarde; con mucho tráfico conviene un número de versión del servidor.
  const cursor = readCursor(uid)
  const since = cursor ? new Date(Date.parse(cursor) - 60_000).toISOString() : '1970-01-01T00:00:00Z'
  let maxSeen = cursor ?? since

  const [members, projects, scenes, boards, items] = await Promise.all([
    supabase.from('project_members').select('project_id, role').eq('user_id', uid),
    supabase.from('projects').select('id, name, invite_code, updated_at, deleted').gte('updated_at', since),
    supabase.from('scenes').select('id, project_id, pos, blocks, elements, updated_at, deleted, locked_by, locked_at').gte('updated_at', since),
    supabase.from('boards').select('id, days, updated_at, deleted').gte('updated_at', since),
    supabase.from('items').select('id, project_id, kind, data, updated_at, deleted').gte('updated_at', since),
  ])
  for (const r of [members, projects, scenes, boards, items]) if (r.error) errors.push(r.error.message)
  if (errors.length) return errors.join('\n')

  const roles = new Map(members.data!.map(m => [m.project_id as string, m.role as Role]))
  await db.transaction('rw', [db.projects, db.scenes, db.boards, db.items], async () => {
    for (const r of projects.data!) {
      maxSeen = r.updated_at > maxSeen ? r.updated_at : maxSeen
      const local = await db.projects.get(r.id)
      if (local?.dirty) continue
      await db.projects.put({
        id: r.id, name: r.name, inviteCode: r.invite_code, role: roles.get(r.id) ?? 'viewer',
        updatedAt: r.updated_at, deleted: r.deleted, dirty: 0, rev: local?.rev ?? 0,
      } satisfies Project)
    }
    // El rol puede cambiar sin que cambie el proyecto.
    for (const [id, role] of roles) await db.projects.update(id, { role })
    for (const r of scenes.data!) {
      maxSeen = r.updated_at > maxSeen ? r.updated_at : maxSeen
      const local = await db.scenes.get(r.id)
      if (local?.dirty) continue
      await db.scenes.put({
        id: r.id, projectId: r.project_id, pos: r.pos, blocks: r.blocks, elements: r.elements, updatedAt: r.updated_at,
        deleted: r.deleted, lockedBy: r.locked_by, lockedAt: r.locked_at, dirty: 0, rev: local?.rev ?? 0,
      } satisfies Scene)
    }
    // shortcut: el plan entero gana el último que guarda; si dos personas lo arman a la vez, pasar a una fila por jornada.
    for (const r of boards.data!) {
      maxSeen = r.updated_at > maxSeen ? r.updated_at : maxSeen
      const local = await db.boards.get(r.id)
      if (local?.dirty) continue
      await db.boards.put({ id: r.id, days: r.days, updatedAt: r.updated_at, deleted: r.deleted, dirty: 0, rev: local?.rev ?? 0 } satisfies Board)
    }
    for (const r of items.data!) {
      maxSeen = r.updated_at > maxSeen ? r.updated_at : maxSeen
      const local = await db.items.get(r.id)
      if (local?.dirty) continue
      await db.items.put({
        id: r.id, projectId: r.project_id, kind: r.kind, data: r.data, updatedAt: r.updated_at,
        deleted: r.deleted, dirty: 0, rev: local?.rev ?? 0,
      } satisfies Item)
    }
  })
  writeCursor(uid, maxSeen)
  return null
}

// Solo se marca limpio si nadie lo editó mientras se subía.
async function markClean(table: 'projects' | 'scenes' | 'boards' | 'items', id: string, rev: number) {
  await db.table(table).where({ id }).modify(r => { if (r.rev === rev) r.dirty = 0 })
}

export async function joinProject(code: string): Promise<string | null> {
  if (!supabase) return 'No hay servidor configurado'
  const { error } = await supabase.rpc('join_project', { code: code.trim() })
  if (error) return error.message
  writeCursorReset()
  return sync()
}

// Al unirse a un proyecto hay que bajar su historia completa, no solo lo nuevo.
function writeCursorReset() {
  try { Object.keys(localStorage).filter(k => k.startsWith('filmhelper.cursor.')).forEach(k => localStorage.removeItem(k)) } catch { /* nada */ }
}

// Bloqueo de escena mientras alguien la edita. Devuelve true si el bloqueo es nuestro
// (o si estamos sin conexión: ahí se edita igual y gana el último cambio).
export async function lockScene(id: string): Promise<boolean> {
  if (!supabase || !navigator.onLine) return true
  const { data, error } = await supabase.rpc('lock_scene', { scene: id })
  return error ? true : data === true // si el servidor falla no bloqueamos el trabajo
}

export async function unlockScene(id: string) {
  if (supabase && navigator.onLine) await supabase.rpc('unlock_scene', { scene: id })
}

export function onSession(cb: (s: Session | null) => void) {
  if (!supabase) { cb(null); return () => {} }
  supabase.auth.getSession().then(({ data }) => cb(data.session))
  const { data } = supabase.auth.onAuthStateChange((_e, s) => cb(s))
  return () => data.subscription.unsubscribe()
}
