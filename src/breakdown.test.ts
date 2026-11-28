import { describe, expect, it } from 'vitest'
import { sceneElements, segments, tally } from './breakdown'
import type { Block } from './screenplay'

const blocks: Block[] = [
  { type: 'heading', text: 'INT. CASA - NOCHE' },
  { type: 'action', text: 'Juan deja las llaves junto al auto rojo.' },
  { type: 'character', text: "JUAN (CONT'D)" },
  { type: 'dialogue', text: 'Hola.' },
]

describe('desglose', () => {
  it('suma los personajes con diálogo al reparto sin repetir', () => {
    expect(sceneElements(blocks, [{ cat: 'cast', name: 'Juan' }, { cat: 'props', name: 'llaves' }]))
      .toEqual([{ cat: 'cast', name: 'JUAN' }, { cat: 'props', name: 'llaves' }])
  })

  it('marca sin importar mayúsculas, palabras enteras y el nombre más largo', () => {
    const segs = segments(blocks[1].text, [
      { cat: 'cast', name: 'JUAN' }, { cat: 'vehicles', name: 'auto' }, { cat: 'props', name: 'auto rojo' },
    ])
    expect(segs.filter(s => s.cat)).toEqual([{ text: 'Juan', cat: 'cast' }, { text: 'auto rojo', cat: 'props' }])
    expect(segs.map(s => s.text).join('')).toBe(blocks[1].text)
    expect(segments('Juana llega', [{ cat: 'cast', name: 'Juan' }])).toEqual([{ text: 'Juana llega' }])
  })

  it('cuenta en qué escenas aparece cada elemento', () => {
    const t = tally([{ blocks }, { blocks: [], elements: [{ cat: 'props', name: 'Llaves' }] }, { blocks }])
    expect(t.get('cast')!.get('juan')!.scenes).toEqual([1, 3])
    expect(t.get('props')!.get('llaves')!.scenes).toEqual([2])
  })
})
