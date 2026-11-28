// Desglose (rayado): cada escena guarda los elementos marcados; el reparto sale además de los personajes que hablan.
import type { Block } from './screenplay'

export type Cat = 'cast' | 'stunts' | 'extras' | 'sfx' | 'props' | 'vehicles' | 'sound' | 'wardrobe' | 'makeup'
export interface Element { cat: Cat; name: string }

// Colores del código estándar de desglose. Vestuario va en círculo y maquillaje con asterisco, como a mano.
export const CATS: { id: Cat; label: string; color: string }[] = [
  { id: 'cast', label: 'Reparto', color: '#e5484d' },
  { id: 'stunts', label: 'Dobles', color: '#f08c3e' },
  { id: 'extras', label: 'Extras', color: '#46a758' },
  { id: 'sfx', label: 'Efectos', color: '#3e8ef0' },
  { id: 'props', label: 'Utilería', color: '#8e5cf0' },
  { id: 'vehicles', label: 'Vehículos y animales', color: '#e66ab4' },
  { id: 'sound', label: 'Sonido', color: '#9a6b47' },
  { id: 'wardrobe', label: 'Vestuario', color: '#1fa7a0' },
  { id: 'makeup', label: 'Maquillaje', color: '#c2410c' },
]
export const CAT = Object.fromEntries(CATS.map(c => [c.id, c])) as Record<Cat, (typeof CATS)[number]>

const key = (s: string) => s.trim().toLocaleLowerCase('es')

// "JUAN (CONT'D)" -> "JUAN"
const characterName = (t: string) => t.replace(/\(.*?\)/g, '').replace(/\^$/, '').trim().toUpperCase()

// Elementos marcados más los personajes con diálogo (sin repetir).
export function sceneElements(blocks: Block[], marked: Element[] = []): Element[] {
  const out: Element[] = []
  const seen = new Set<string>()
  const add = (e: Element) => { const k = `${e.cat}:${key(e.name)}`; if (e.name.trim() && !seen.has(k)) { seen.add(k); out.push(e) } }
  for (const b of blocks) if (b.type === 'character') add({ cat: 'cast', name: characterName(b.text) })
  marked.forEach(add)
  return out
}

export interface Segment { text: string; cat?: Cat }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Corta el texto en tramos marcados y sin marcar. Gana el nombre más largo ("auto rojo" antes que "auto").
export function segments(text: string, elements: Element[]): Segment[] {
  const byKey = new Map(elements.map(e => [key(e.name), e.cat]))
  const names = [...byKey.keys()].filter(Boolean).sort((a, b) => b.length - a.length)
  if (!names.length || !text) return [{ text }]
  // Sin lookbehind (?<!…): Safari lo soporta recién desde iOS 16.4. El carácter previo se captura aparte.
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${names.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'giu')
  const out: Segment[] = []
  let last = 0
  for (const m of text.matchAll(re)) {
    const start = m.index + m[1].length, word = m[2]
    if (start > last) out.push({ text: text.slice(last, start) })
    out.push({ text: word, cat: byKey.get(key(word)) })
    last = start + word.length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}

// Para cada categoría: elemento -> números de escena (1 en adelante) donde aparece.
// `num` permite numerar con el orden del guion cuando se pasa un subconjunto (una jornada).
export function tally(scenes: { blocks: Block[]; elements?: Element[]; num?: number }[]) {
  const res = new Map<Cat, Map<string, { name: string; scenes: number[] }>>()
  scenes.forEach((s, i) => {
    for (const e of sceneElements(s.blocks, s.elements)) {
      const cat = res.get(e.cat) ?? res.set(e.cat, new Map()).get(e.cat)!
      const k = key(e.name)
      const item = cat.get(k) ?? cat.set(k, { name: e.name, scenes: [] }).get(k)!
      item.scenes.push(s.num ?? i + 1)
    }
  })
  return res
}
