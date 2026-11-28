// Plan de rodaje: las escenas repartidas en jornadas, en el orden en que se filman.
import { parseHeading, dayNight, type Block } from './screenplay'
import { CAT, sceneElements, tally, type Element } from './breakdown'
import type { Sheet } from './xlsx'

export interface ShootDay {
  id: string
  date?: string
  sceneIds: string[]
  // Hoja de llamado
  call?: string // horario general, "07:30"
  place?: string // lugar de encuentro
  notes?: string
  castCalls?: Record<string, string> // nombre del personaje en minúsculas -> horario
}

// Largo estimado en octavos de página (Courier 12: ~55 renglones por página).
// shortcut: cuenta caracteres por renglón, no corta por palabras; alcanza para planificar, no para el guion final.
const WIDTH: Record<Block['type'], number> = { heading: 60, action: 60, character: 38, parenthetical: 25, dialogue: 35, transition: 60 }
export function eighths(blocks: Block[]): number {
  let lines = 0
  for (const b of blocks) {
    if (b.type !== 'dialogue' && b.type !== 'parenthetical') lines++ // renglón en blanco antes del bloque
    lines += b.text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / WIDTH[b.type])), 0)
  }
  return Math.max(1, Math.round((lines / 55) * 8))
}

// 11 -> "1 3/8", 8 -> "1", 3 -> "3/8"
export function fmtEighths(n: number): string {
  const whole = Math.floor(n / 8), rest = n % 8
  return [whole || '', rest ? `${rest}/8` : ''].filter(Boolean).join(' ') || '0'
}

// Color de la tira según el código de la industria.
export function stripKind(headingText: string): 'int-day' | 'ext-day' | 'int-night' | 'ext-night' {
  const h = parseHeading(headingText)
  const ext = h.intExt.startsWith('EXT') || h.intExt === 'INT/EXT'
  return `${ext ? 'ext' : 'int'}-${dayNight(h.time) === 'night' ? 'night' : 'day'}`
}

// Número de reparto: 1 es quien aparece en más escenas (empate: orden alfabético).
export function castNumbers(scenes: { blocks: Block[]; elements?: Element[] }[]): Map<string, number> {
  const cast = [...(tally(scenes).get('cast')?.values() ?? [])]
    .sort((a, b) => b.scenes.length - a.scenes.length || a.name.localeCompare(b.name, 'es'))
  return new Map(cast.map((c, i) => [c.name.toLocaleLowerCase('es'), i + 1]))
}

// Saca escenas borradas o repetidas; las que no están en ninguna jornada quedan sin programar.
export function cleanDays(days: ShootDay[], sceneIds: string[]): { days: ShootDay[]; unscheduled: string[] } {
  const alive = new Set(sceneIds), used = new Set<string>()
  const clean = days.map(d => ({ ...d, sceneIds: d.sceneIds.filter(id => alive.has(id) && !used.has(id) && !!used.add(id)) }))
  return { days: clean, unscheduled: sceneIds.filter(id => !used.has(id)) }
}

// Mueve una escena a la jornada `to` (null = sin programar), al final o en la posición `at`.
export function moveScene(days: ShootDay[], sceneId: string, to: string | null, at?: number): ShootDay[] {
  const out = days.map(d => ({ ...d, sceneIds: d.sceneIds.filter(id => id !== sceneId) }))
  const target = out.find(d => d.id === to)
  if (target) target.sceneIds.splice(at ?? target.sceneIds.length, 0, sceneId)
  return out
}

// Planilla para Excel: plan de rodaje, desglose y reparto. Las escenas van numeradas como en el guion.
export function workbook(scenes: { id: string; blocks: Block[]; elements?: Element[] }[], days: ShootDay[]): Sheet[] {
  const num = new Map(scenes.map((s, i) => [s.id, i + 1]))
  const byId = new Map(scenes.map(s => [s.id, s]))
  const cast = castNumbers(scenes)
  const { days: clean, unscheduled } = cleanDays(days, scenes.map(s => s.id))
  const castIds = (s: (typeof scenes)[number]) => sceneElements(s.blocks, s.elements).filter(e => e.cat === 'cast')
    .map(e => cast.get(e.name.toLocaleLowerCase('es'))!).sort((a, b) => a - b).join(' ')
  const strip = (jornada: string | number, fecha: string, id: string): (string | number)[] => {
    const s = byId.get(id)!, h = parseHeading(s.blocks.find(b => b.type === 'heading')?.text ?? ''), e = eighths(s.blocks)
    return [jornada, fecha, num.get(id)!, h.intExt, h.location, h.time, fmtEighths(e), e, castIds(s)]
  }
  const plan = [
    ['Jornada', 'Fecha', 'Esc.', 'INT/EXT', 'Locación', 'Momento', 'Páginas', 'Octavos', 'Reparto'],
    ...clean.flatMap((d, i) => d.sceneIds.map(id => strip(i + 1, d.date ?? '', id))),
    ...unscheduled.map(id => strip('Sin programar', '', id)),
  ]
  const desglose = [['Esc.', 'Categoría', 'Elemento'], ...scenes.flatMap((s, i) =>
    sceneElements(s.blocks, s.elements).map(e => [i + 1, CAT[e.cat].label, e.name]))]
  const reparto = [['N°', 'Personaje', 'Escenas', 'Cantidad'], ...[...(tally(scenes).get('cast')?.values() ?? [])]
    .map(c => [cast.get(c.name.toLocaleLowerCase('es'))!, c.name, c.scenes.join(', '), c.scenes.length])
    .sort((a, b) => (a[0] as number) - (b[0] as number))]
  return [{ name: 'Plan de rodaje', rows: plan }, { name: 'Desglose', rows: desglose }, { name: 'Reparto', rows: reparto }]
}
