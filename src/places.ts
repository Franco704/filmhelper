// Locaciones sin el mapa: lo que necesitan otras pantallas (hoja de llamado) sin cargar Leaflet.
import { useLiveQuery } from 'dexie-react-hooks'
import { liveItems, type Item, type Scene } from './db'
import { parseHeading } from './screenplay'

export interface Place {
  name: string
  address?: string
  lat?: number
  lng?: number
  contact?: string
  notes?: string
  photos?: string[]
  sets?: string[] // decorados del guion que se filman acá (como aparecen en el encabezado)
}

// Decorados del guion: lugares distintos de los encabezados, con sus números de escena.
export function scriptSets(scenes: Scene[]): Map<string, number[]> {
  const sets = new Map<string, number[]>()
  scenes.forEach((s, i) => {
    const loc = parseHeading(s.blocks.find(b => b.type === 'heading')?.text ?? '').location
    if (loc) sets.set(loc, [...(sets.get(loc) ?? []), i + 1])
  })
  return sets
}

export const usePlaces = (projectId: string) => useLiveQuery(() => liveItems<Place>(projectId, 'location'), [projectId])

// Locación real asignada a cada decorado. La usa también la hoja de llamado.
export const placeBySet = (places: Item<Place>[] = []) =>
  new Map(places.flatMap(p => (p.data.sets ?? []).map(s => [s, p.data] as const)))
