import { describe, expect, it } from 'vitest'
import { dayNight, parseFountain, parseHeading, splitScenes, toFountain } from './screenplay'

const SAMPLE = `Title: La prueba
Author: Equipo

INT. CASA DE JUAN - NOCHE

Juan entra empapado.
Deja las llaves.

JUAN
(susurrando)
¿Hay alguien?
Nadie contesta.

CORTE A:

EXT. CALLE - DÍA

!MARÍA corre.

@McGregor
Llegás tarde.
`

describe('parseFountain', () => {
  const blocks = parseFountain(SAMPLE)
  it('reconoce cada tipo de bloque', () => {
    expect(blocks.map(b => b.type)).toEqual([
      'heading', 'action', 'character', 'parenthetical', 'dialogue', 'transition',
      'heading', 'action', 'character', 'dialogue',
    ])
  })
  it('junta líneas seguidas de acción y diálogo', () => {
    expect(blocks[1].text).toBe('Juan entra empapado.\nDeja las llaves.')
    expect(blocks[4].text).toBe('¿Hay alguien?\nNadie contesta.')
  })
  it('respeta los forzados ! y @', () => {
    expect(blocks[7].text).toBe('MARÍA corre.')
    expect(blocks[8].text).toBe('McGregor')
  })
  it('ida y vuelta con toFountain', () => {
    expect(parseFountain(toFountain(splitScenes(blocks)))).toEqual(blocks)
  })
})

describe('escenas', () => {
  it('parsea encabezados', () => {
    expect(parseHeading('INT. CASA DE JUAN - NOCHE')).toEqual({ intExt: 'INT', location: 'CASA DE JUAN', time: 'NOCHE' })
    expect(parseHeading('int./ext. auto - día').intExt).toBe('INT/EXT')
    expect(parseHeading('.FLASHBACK')).toEqual({ intExt: '', location: 'FLASHBACK', time: '' })
  })
  it('clasifica día y noche', () => {
    expect(dayNight('NOCHE')).toBe('night')
    expect(dayNight('DÍA')).toBe('day')
    expect(dayNight('CONTINUO')).toBe('')
  })
  it('corta en escenas', () => {
    expect(splitScenes(parseFountain(SAMPLE)).map(s => s.length)).toEqual([6, 4])
  })
})

import { twoColumns } from './screenplay'
describe('dos columnas', () => {
  it('pone la acción a la izquierda y el diálogo que sigue a la derecha', () => {
    const rows = twoColumns([
      { type: 'heading', text: 'INT. CINE - NOCHE' },
      { type: 'action', text: 'Lucía entra.' },
      { type: 'character', text: 'LUCÍA' }, { type: 'dialogue', text: 'Hola.' },
      { type: 'character', text: 'TOMÁS' }, { type: 'dialogue', text: 'Chau.' },
      { type: 'action', text: 'Se apaga la luz.' },
    ])
    expect(rows.map(r => [r.video.map(b => b.text), r.audio.map(b => b.text)])).toEqual([
      [['INT. CINE - NOCHE', 'Lucía entra.'], ['LUCÍA', 'Hola.', 'TOMÁS', 'Chau.']],
      [['Se apaga la luz.'], []],
    ])
  })
})
