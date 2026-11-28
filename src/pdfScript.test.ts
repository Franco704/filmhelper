import { describe, expect, it } from 'vitest'
import { pagesToBlocks, type PdfLine, type PdfPage } from './pdfScript'

// Página carta como la arma Final Draft: acción a 1,5", diálogo a 2,5", acotación a 3", personaje a 3,5".
const X = { action: 108, dialogue: 180, paren: 216, character: 252, transition: 430, sceneNumL: 72, pageNum: 520 }
function page(n: number, rows: [number, string, number?][]): PdfPage {
  let y = 740
  const lines: PdfLine[] = rows.map(([x, text, blank]) => {
    y -= 12 * (1 + (blank ?? 0))
    return { page: n, x, right: x + text.length * 7.2, y, text }
  })
  return { width: 612, height: 792, lines }
}

describe('importar PDF', () => {
  it('reconstruye un guion de Final Draft con portada, números y diálogo partido entre páginas', () => {
    const pages = [
      page(0, [[230, 'LA ÚLTIMA FUNCIÓN'], [250, 'Escrito por', 2], [250, 'Ana Gómez']]),
      page(1, [
        [X.pageNum, '1.'],
        [X.action, '1  INT. CINE ABANDONADO - NOCHE  1', 2],
        [X.action, 'Lucía entra con una linterna. El', 1],
        [X.action, 'proyector todavía funciona.'],
        [X.character, 'LUCÍA', 1],
        [X.paren, '(en voz baja, sin'],
        [X.paren, 'mirar atrás)'],
        [X.dialogue, '¿Quién dejó esto'],
        [X.dialogue, 'prendido?'],
        [X.character, '(MORE)'],
      ]),
      page(2, [
        [X.pageNum, '2.'],
        [X.action, 'CONTINUED:'],
        [X.character, "LUCÍA (CONT'D)", 1],
        [X.dialogue, 'Hace años que nadie viene.'],
        [X.transition, 'CORTE A:', 1],
        [X.sceneNumL, '2'], // número de escena solo, a la izquierda, en su propio pedazo
        [X.action, 'EXT. CALLE - DÍA', 1],
        [X.action, 'Llueve.', 1],
      ]),
    ]
    expect(pagesToBlocks(pages)).toEqual([
      { type: 'heading', text: 'INT. CINE ABANDONADO - NOCHE' },
      { type: 'action', text: 'Lucía entra con una linterna. El proyector todavía funciona.' },
      { type: 'character', text: 'LUCÍA' },
      { type: 'parenthetical', text: '(en voz baja, sin mirar atrás)' },
      { type: 'dialogue', text: '¿Quién dejó esto prendido? Hace años que nadie viene.' },
      { type: 'transition', text: 'CORTE A:' },
      { type: 'heading', text: 'EXT. CALLE - DÍA' },
      { type: 'action', text: 'Llueve.' },
    ])
  })

  it('sin sangrías (un Word) usa las reglas de Fountain', () => {
    const pages = [page(0, [
      [72, 'INT. CASA - DÍA'],
      [72, 'Juan entra y deja las llaves', 1],
      [72, 'sobre la mesa.'],
      [72, 'JUAN', 1],
      [72, '(sin mirarla,'],
      [72, 'cansado)'],
      [72, 'Hola.'],
    ])]
    expect(pagesToBlocks(pages)).toEqual([
      { type: 'heading', text: 'INT. CASA - DÍA' },
      { type: 'action', text: 'Juan entra y deja las llaves sobre la mesa.' },
      { type: 'character', text: 'JUAN' },
      { type: 'parenthetical', text: '(sin mirarla, cansado)' },
      { type: 'dialogue', text: 'Hola.' },
    ])
  })

  it('un PDF sin texto (escaneado) no devuelve bloques', () => {
    expect(pagesToBlocks([{ width: 612, height: 792, lines: [] }])).toEqual([])
  })
})
