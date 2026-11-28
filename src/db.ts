import Dexie, { type EntityTable } from 'dexie'
import type { Block } from './screenplay'
import type { Element } from './breakdown'
import type { ShootDay } from './stripboard'
import { newId } from './id'

// Todo se guarda primero en el dispositivo (IndexedDB) y después se sincroniza.
// dirty = 1: hay cambios locales sin subir. rev crece con cada edición local.
interface Synced { updatedAt: string; dirty: 0 | 1; rev: number; deleted: boolean }

export type Role = 'owner' | 'editor' | 'viewer'

export interface Project extends Synced {
  id: string
  name: string
  inviteCode?: string
  role: Role
}

export interface Scene extends Synced {
  id: string
  projectId: string
  pos: number // orden fraccionario: insertar entre dos escenas no renumera las demás
  blocks: Block[]
  elements?: Element[] // desglose marcado a mano
  lockedBy?: string | null
  lockedAt?: string | null
}

// Plan de rodaje: uno por proyecto (id = id del proyecto). Va aparte de las escenas
// para que reordenar el plan no choque con quien edita el guion.
export interface Board extends Synced {
  id: string
  days: ShootDay[]
}

// Registro genérico para los módulos que no necesitan tabla propia
// (kind: 'candidate' casting, 'location', 'mood', 'shot'). data es JSON libre de cada módulo.
export interface Item<T = unknown> extends Synced {
  id: string
  projectId: string
  kind: string
  data: T
}

export const db = new Dexie('filmhelper') as Dexie & {
  projects: EntityTable<Project, 'id'>
  scenes: EntityTable<Scene, 'id'>
  boards: EntityTable<Board, 'id'>
  items: EntityTable<Item, 'id'>
}

db.version(1).stores({
  projects: 'id, dirty',
  scenes: 'id, projectId, dirty, [projectId+pos]',
})
db.version(2).stores({ boards: 'id, dirty' })
db.version(3).stores({ items: 'id, dirty, [projectId+kind]' })

const now = () => new Date().toISOString()

export async function createProject(name: string): Promise<string> {
  const id = newId()
  await db.projects.add({ id, name, role: 'owner', rev: 1, deleted: false, dirty: 1, updatedAt: now() })
  return id
}

export const renameProject = (id: string, name: string) =>
  db.projects.where({ id }).modify(p => { p.name = name; p.rev++; p.dirty = 1; p.updatedAt = now() })

export const deleteProject = (id: string) =>
  db.projects.where({ id }).modify(p => { p.deleted = true; p.rev++; p.dirty = 1; p.updatedAt = now() })

export async function liveScenes(projectId: string): Promise<Scene[]> {
  const all = await db.scenes.where('[projectId+pos]').between([projectId, -Infinity], [projectId, Infinity]).toArray()
  return all.filter(s => !s.deleted)
}

export async function addScene(projectId: string, blocks: Block[], afterPos?: number): Promise<string> {
  const scenes = await liveScenes(projectId)
  let pos: number
  if (afterPos === undefined) pos = (scenes.at(-1)?.pos ?? 0) + 1
  else {
    const next = scenes.find(s => s.pos > afterPos)
    pos = next ? (afterPos + next.pos) / 2 : afterPos + 1
  }
  const id = newId()
  await db.scenes.add({ id, projectId, pos, blocks, rev: 1, deleted: false, dirty: 1, updatedAt: now() })
  return id
}

// Reemplaza el guion entero (importación). Las escenas viejas quedan marcadas como borradas.
export async function replaceScript(projectId: string, scenes: Block[][]) {
  await db.transaction('rw', db.scenes, async () => {
    await db.scenes.where({ projectId }).modify(s => { s.deleted = true; s.rev++; s.dirty = 1; s.updatedAt = now() })
    await db.scenes.bulkAdd(scenes.map((blocks, i) => ({
      id: newId(), projectId, pos: i + 1, blocks, rev: 1, deleted: false, dirty: 1 as const, updatedAt: now(),
    })))
  })
}

export const saveSceneBlocks = (id: string, blocks: Block[]) =>
  db.scenes.where({ id }).modify(s => { s.blocks = blocks; s.rev++; s.dirty = 1; s.updatedAt = now() })

export const saveSceneElements = (id: string, elements: Element[]) =>
  db.scenes.where({ id }).modify(s => { s.elements = elements; s.rev++; s.dirty = 1; s.updatedAt = now() })

export const deleteScene = (id: string) =>
  db.scenes.where({ id }).modify(s => { s.deleted = true; s.rev++; s.dirty = 1; s.updatedAt = now() })

export async function saveBoard(projectId: string, days: ShootDay[]) {
  const old = await db.boards.get(projectId)
  await db.boards.put({ id: projectId, days, rev: (old?.rev ?? 0) + 1, deleted: false, dirty: 1, updatedAt: now() })
}

export async function liveItems<T>(projectId: string, kind: string): Promise<Item<T>[]> {
  const all = await db.items.where('[projectId+kind]').equals([projectId, kind]).toArray()
  return (all as Item<T>[]).filter(i => !i.deleted)
}

// Crea (sin id) o reemplaza los datos de un item. Devuelve el id.
export async function saveItem<T>(projectId: string, kind: string, data: T, id?: string): Promise<string> {
  const old = id ? await db.items.get(id) : undefined
  const itemId = id ?? newId()
  await db.items.put({ id: itemId, projectId, kind, data, rev: (old?.rev ?? 0) + 1, deleted: false, dirty: 1, updatedAt: now() })
  return itemId
}

export const deleteItem = (id: string) =>
  db.items.where({ id }).modify(i => { i.deleted = true; i.rev++; i.dirty = 1; i.updatedAt = now() })
