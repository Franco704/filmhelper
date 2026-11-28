// Planos: lista de planos por escena, armado 3D, dibujo por capas y animatic.
import type { Item } from './db'
import { newId } from './id'

export const SIZES = {
  PG: 'Plano general', PE: 'Plano entero', PA: 'Plano americano', PM: 'Plano medio',
  PP: 'Primer plano', PPP: 'Primerísimo primer plano', PD: 'Plano detalle',
} as const
export type Size = keyof typeof SIZES
export const MOVES = ['Fijo', 'Paneo', 'Tilt', 'Travelling', 'Grúa', 'Cámara en mano', 'Steadicam', 'Zoom'] as const

export type ObjKind = 'person' | 'box' | 'wall' | 'car'
export interface Obj { id: string; kind: ObjKind; x: number; z: number; rot: number; label?: string; color: string }
// Cámara: posición en el piso (metros), altura, paneo y tilt en grados, lente en mm.
export interface Cam { x: number; z: number; h: number; yaw: number; pitch: number; lens: number }
export interface Layer { id: string; name: string; visible: boolean; opacity: number; png?: string }

export interface Shot {
  sceneId: string
  pos: number
  size: Size
  move: string
  desc: string
  duration: number // segundos en el animatic
  set3d?: { objs: Obj[]; cam: Cam }
  render?: string // foto del visor 3D (jpeg)
  base3d?: boolean // si el dibujo va encima del 3D
  layers: Layer[]
  frame?: string // cuadro final: 3D + capas (jpeg). Lo usan la lista y el animatic.
}

export const FRAME_W = 960, FRAME_H = 540

export const newShot = (sceneId: string, pos: number): Shot => ({
  sceneId, pos, size: 'PM', move: 'Fijo', desc: '', duration: 3, base3d: true,
  layers: [{ id: newId(), name: 'Capa 1', visible: true, opacity: 1 }],
})

export const defaultSet = (): NonNullable<Shot['set3d']> => ({
  objs: [{ id: newId(), kind: 'person', x: 0, z: 0, rot: 180, color: '#e5675c', label: 'A' }],
  cam: { x: 0, z: 4, h: 1.6, yaw: 0, pitch: -5, lens: 35 },
})

// 0 -> A, 25 -> Z, 26 -> AA (como en las listas de planos: 3A, 3B…)
export const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))

// Campo de visión vertical para un sensor Super 35 en 16:9 (14 mm de alto).
export const SENSOR_H = 14
export const vfov = (lens: number) => (2 * Math.atan(SENSOR_H / (2 * lens)) * 180) / Math.PI
export const hfov = (lens: number) => (2 * Math.atan((SENSOR_H * 16 / 9) / (2 * lens)) * 180) / Math.PI

export interface Ordered { item: Item<Shot>; label: string; sceneNum: number; start: number }

// Todos los planos en orden de guion, con etiqueta (3B) y segundo de inicio para el animatic.
export function orderShots(sceneIds: string[], shots: Item<Shot>[]): Ordered[] {
  const out: Ordered[] = []
  let t = 0
  sceneIds.forEach((sid, i) => {
    shots.filter(s => s.data.sceneId === sid).sort((a, b) => a.data.pos - b.data.pos).forEach((item, j) => {
      out.push({ item, label: `${i + 1}${letter(j)}`, sceneNum: i + 1, start: t })
      t += Math.max(0.5, item.data.duration || 0)
    })
  })
  return out
}

export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

const load = (src: string) => new Promise<HTMLImageElement>((ok, fail) => {
  const img = new Image()
  img.onload = () => ok(img)
  img.onerror = fail
  img.src = src
})

// Cuadro final: base 3D (si está activa) + capas visibles con su opacidad, sobre papel blanco.
export async function composeFrame(shot: Shot): Promise<string | undefined> {
  const useBase = shot.base3d !== false && !!shot.render
  const layers = shot.layers.filter(l => l.visible && l.png)
  if (!useBase && !layers.length) return undefined
  const c = Object.assign(document.createElement('canvas'), { width: FRAME_W, height: FRAME_H })
  const g = c.getContext('2d')!
  g.fillStyle = '#fbfaf6'
  g.fillRect(0, 0, FRAME_W, FRAME_H)
  if (useBase) g.drawImage(await load(shot.render!), 0, 0, FRAME_W, FRAME_H)
  for (const l of layers) { g.globalAlpha = l.opacity; g.drawImage(await load(l.png!), 0, 0, FRAME_W, FRAME_H) }
  return c.toDataURL('image/jpeg', 0.8)
}
