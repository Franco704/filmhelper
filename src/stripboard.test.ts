import { describe, expect, it } from 'vitest'
import { castNumbers, cleanDays, eighths, fmtEighths, moveScene, stripKind, workbook } from './stripboard'

describe('plan de rodaje', () => {
  it('estima octavos de página y los escribe como en un stripboard', () => {
    expect(eighths([{ type: 'heading', text: 'INT. CASA - DÍA' }])).toBe(1)
    expect(eighths([{ type: 'action', text: 'x'.repeat(60 * 54) }])).toBe(8)
    expect([3, 8, 11, 0].map(fmtEighths)).toEqual(['3/8', '1', '1 3/8', '0'])
  })

  it('colorea según interior/exterior y día/noche', () => {
    expect(stripKind('INT. CASA - DÍA')).toBe('int-day')
    expect(stripKind('EXT. CALLE - NOCHE')).toBe('ext-night')
    expect(stripKind('INT./EXT. AUTO - NOCHE')).toBe('ext-night')
    expect(stripKind('')).toBe('int-day')
  })

  it('numera el reparto por cantidad de escenas', () => {
    const s = (...names: string[]) => ({ blocks: names.map(text => ({ type: 'character' as const, text })) })
    const n = castNumbers([s('TOMÁS', 'LUCÍA'), s('LUCÍA'), s('ANA')])
    expect([...n]).toEqual([['lucía', 1], ['ana', 2], ['tomás', 3]])
  })

  it('limpia jornadas y mueve escenas', () => {
    const { days, unscheduled } = cleanDays([{ id: 'd1', sceneIds: ['a', 'x', 'a'] }, { id: 'd2', sceneIds: ['b'] }], ['a', 'b', 'c'])
    expect(days.map(d => d.sceneIds)).toEqual([['a'], ['b']])
    expect(unscheduled).toEqual(['c'])
    expect(moveScene(days, 'b', 'd1', 0).map(d => d.sceneIds)).toEqual([['b', 'a'], []])
    expect(moveScene(days, 'a', null).map(d => d.sceneIds)).toEqual([[], ['b']])
  })

  it('arma la planilla de Excel con plan, desglose y reparto', () => {
    const scenes = [
      { id: 'a', blocks: [{ type: 'heading' as const, text: 'INT. CINE - NOCHE' }, { type: 'character' as const, text: 'LUCÍA' }], elements: [{ cat: 'props' as const, name: 'linterna' }] },
      { id: 'b', blocks: [{ type: 'heading' as const, text: 'EXT. PLAZA - DÍA' }] },
    ]
    const [plan, desglose, reparto] = workbook(scenes, [{ id: 'd1', date: '2026-12-07', sceneIds: ['a'] }])
    expect(plan.rows.slice(1)).toEqual([
      [1, '2026-12-07', 1, 'INT', 'CINE', 'NOCHE', '1/8', 1, '1'],
      ['Sin programar', '', 2, 'EXT', 'PLAZA', 'DÍA', '1/8', 1, ''],
    ])
    expect(desglose.rows.slice(1)).toEqual([[1, 'Reparto', 'LUCÍA'], [1, 'Utilería', 'linterna']])
    expect(reparto.rows.slice(1)).toEqual([[1, 'LUCÍA', '1', 1]])
  })
})
