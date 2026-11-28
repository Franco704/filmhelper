import { describe, expect, it } from 'vitest'
import { crc32, esc, xlsx } from './xlsx'

describe('xlsx', () => {
  it('calcula el CRC32 estándar', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })

  it('escapa XML y saca caracteres de control', () => {
    expect(esc('a<b & "c"\u0001')).toBe('a&lt;b &amp; &quot;c&quot;')
  })

  it('arma un zip con las partes de una planilla', () => {
    const z = xlsx([{ name: 'Plan: día 1', rows: [['Esc.', 'Lugar'], [1, 'Cine & café']] }])
    const text = new TextDecoder().decode(z)
    expect(text.startsWith('PK')).toBe(true)
    expect(text).toContain('xl/worksheets/sheet1.xml')
    expect(text).toContain('<sheet name="Plan  día 1"')
    expect(text).toContain('<v>1</v>')
    expect(text).toContain('Cine &amp; café')
  })
})
