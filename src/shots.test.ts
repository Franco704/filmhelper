import { describe, expect, it } from 'vitest'
import { fmtTime, hfov, letter, orderShots, vfov, type Shot } from './shots'
import type { Item } from './db'

const shot = (id: string, sceneId: string, pos: number, duration: number) =>
  ({ id, data: { sceneId, pos, duration } as Shot }) as Item<Shot>

describe('planos', () => {
  it('etiqueta los planos con letras como en una lista de planos', () => {
    expect([0, 1, 25, 26, 27].map(letter)).toEqual(['A', 'B', 'Z', 'AA', 'AB'])
  })

  it('calcula el campo de visión de una lente en Super 35', () => {
    expect(vfov(35)).toBeCloseTo(22.6, 1)
    expect(hfov(35)).toBeCloseTo(39.1, 1)
    expect(vfov(85)).toBeLessThan(vfov(24))
  })

  it('ordena por escena y posición, y acumula el tiempo', () => {
    const o = orderShots(['s1', 's2'], [shot('b', 's1', 2, 4), shot('c', 's2', 1, 2), shot('a', 's1', 1, 0)])
    expect(o.map(x => [x.item.id, x.label, x.start])).toEqual([['a', '1A', 0], ['b', '1B', 0.5], ['c', '2A', 4.5]])
    expect(fmtTime(75)).toBe('1:15')
  })
})
