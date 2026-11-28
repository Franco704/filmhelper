// Importar guiones en PDF (Final Draft, Celtx, WriterDuet, Word…). El PDF no guarda "esto es un personaje",
// pero sí dónde empieza cada renglón: la sangría dice el tipo, igual que en papel.
import { looksLikeHeading, looksLikeTransition, parseFountain, type Block, type BlockType } from './screenplay'

// Un renglón del PDF: x es dónde empieza el texto y right dónde termina (en puntos, 72 = 1 pulgada).
export interface PdfLine { page: number; x: number; right: number; y: number; text: string }
export interface PdfPage { width: number; height: number; lines: PdfLine[] }

const UPPER = /[A-ZÁÉÍÓÚÑÜ]/, LOWER = /[a-záéíóúñü]/
const isUpper = (s: string) => UPPER.test(s) && !LOWER.test(s)
const PAGE_NUM = /^\d{1,3}\.?$/
const SCENE_NUM = /^\d{1,4}[A-Z]{0,2}\.?$/
const MORE = /^\((MORE|M[AÁ]S|SIGUE)\)$/i
const CONTINUED = /^\(?(CONTINUED|CONTINÚA|CONTINUA|CONT\.?)\)?:?(\s*\(\d+\))?$/i
const CONTD = /\s*\((CONT['’]D|CONT\.|CONTINUED|CONT|CONTINÚA|CONTINUA|SIGUE)\)\s*$/i

// Sangría (en puntos, desde el margen de la acción) a partir de la cual cada cosa es lo que es.
// Final Draft: diálogo +72, acotación +108, personaje +144, transición +288. Otros programas andan cerca.
const DIALOGUE_FROM = 30, CHARACTER_FROM = 120, TRANSITION_FROM = 250

// Margen de la acción: el x más chico que se repite (los números de escena quedan afuera porque se sacan antes).
function actionMargin(lines: PdfLine[]): number {
  const counts = new Map<number, number>()
  for (const l of lines) { const k = Math.round(l.x / 4) * 4; counts.set(k, (counts.get(k) ?? 0) + 1) }
  const min = Math.max(3, lines.length * 0.03)
  const common = [...counts].filter(([, n]) => n >= min).map(([x]) => x)
  return common.length ? Math.min(...common) : Math.min(...lines.map(l => l.x))
}

// Si casi todo arranca en el mismo margen, el PDF no tiene sangrías útiles (un Word sin formato).
const hasLayout = (lines: PdfLine[], margin: number) =>
  lines.filter(l => l.x - margin >= DIALOGUE_FROM).length >= Math.max(3, lines.length * 0.1)

function classify(l: PdfLine, margin: number, pageWidth: number): BlockType {
  const d = l.x - margin, t = l.text
  if (d < DIALOGUE_FROM) {
    if (looksLikeHeading(t)) return 'heading'
    if (looksLikeTransition(t)) return 'transition'
    return 'action'
  }
  if (isUpper(t) && (d >= TRANSITION_FROM || pageWidth - l.right < 100 && d > CHARACTER_FROM + 40) && (looksLikeTransition(t) || /[:.]$/.test(t))) return 'transition'
  if (t.startsWith('(')) return 'parenthetical'
  if (d >= CHARACTER_FROM && isUpper(t.replace(CONTD, '')) && t.length <= 45) return 'character'
  return 'dialogue'
}

export function pagesToBlocks(pages: PdfPage[]): Block[] {
  // 1. Sacar números de página, (MORE), CONTINUED y números de escena; la portada si no tiene escenas.
  const firstHeadingPage = pages.findIndex(p => p.lines.some(l => looksLikeHeading(stripSceneNums(l.text))))
  const lines: PdfLine[] = []
  pages.forEach((p, i) => {
    if (i === 0 && firstHeadingPage > 0) return // portada
    for (const l of p.lines) {
      const text = stripSceneNums(l.text)
      if (!text || PAGE_NUM.test(text) || CONTINUED.test(text)) continue
      lines.push({ ...l, text })
    }
  })
  if (!lines.length) return []

  const margin = actionMargin(lines)
  // 2. Sin sangrías: armar texto plano con párrafos y usar las reglas de Fountain (mayúsculas = personaje, etc.).
  // En un PDF los cortes de renglón son de la página, no del texto: dentro de cada bloque se unen con espacios.
  if (!hasLayout(lines, margin)) return parseFountain(toPlainText(lines)).map(b => ({ ...b, text: b.text.replace(/\s*\n\s*/g, ' ') }))

  // 3. Con sangrías: cada renglón según su posición; los renglones seguidos del mismo tipo forman un bloque.
  const spacing = lineSpacing(lines)
  const out: Block[] = []
  let prev: PdfLine | null = null
  let continuing: string | null = null // personaje cuyo diálogo sigue en la página siguiente
  let glue = false // el próximo renglón continúa el bloque anterior aunque cambie la página
  for (const l of lines) {
    if (MORE.test(l.text)) { continuing = [...out].reverse().find(b => b.type === 'character')?.text ?? null; continue }
    const last = out.at(-1)
    const inParen = last?.type === 'parenthetical' && unclosed(last.text) // acotación de varios renglones
    const type: BlockType = inParen ? 'parenthetical' : classify(l, margin, pages[l.page]?.width ?? 612)
    const text = type === 'character' ? l.text.replace(CONTD, '').trim() : l.text
    if (type === 'character' && continuing === text) { continuing = null; glue = true; prev = l; continue }
    continuing = null
    const gap = prev && prev.page === l.page ? prev.y - l.y : Infinity
    const join = last && type === last.type && type !== 'character' && type !== 'heading' && (inParen || glue || gap <= spacing * 1.5)
    if (join) last.text += ' ' + text
    else out.push({ type, text })
    glue = false
    prev = l
  }
  return out.map(b => ({ ...b, text: b.text.replace(/\s+/g, ' ').trim() })).filter(b => b.text)
}

const unclosed = (t: string) => (t.match(/\(/g)?.length ?? 0) > (t.match(/\)/g)?.length ?? 0)

// "12  INT. CASA - DÍA  12" -> "INT. CASA - DÍA" (Final Draft pone el número de escena a los dos lados).
function stripSceneNums(t: string): string {
  const parts = t.trim().split(/\s{2,}|\t/)
  if (parts.length > 1 && SCENE_NUM.test(parts[0])) parts.shift()
  if (parts.length > 1 && SCENE_NUM.test(parts.at(-1)!)) parts.pop()
  let s = parts.join(' ').trim()
  const m = s.match(/^(\d{1,4}[A-Z]{0,2}\.?)\s+(.*?)(?:\s+\1)?$/)
  if (m && looksLikeHeading(m[2])) s = m[2]
  return s
}

// Distancia típica entre renglones seguidos: más que eso es una línea en blanco (cambio de párrafo).
function lineSpacing(lines: PdfLine[]): number {
  const gaps: number[] = []
  for (let i = 1; i < lines.length; i++) {
    const g = lines[i - 1].y - lines[i].y
    if (lines[i].page === lines[i - 1].page && g > 2) gaps.push(g)
  }
  gaps.sort((a, b) => a - b)
  return gaps[Math.floor(gaps.length * 0.25)] ?? 12
}

function toPlainText(lines: PdfLine[]): string {
  const spacing = lineSpacing(lines)
  let text = ''
  lines.forEach((l, i) => {
    const prev = lines[i - 1]
    const para = prev && (prev.page !== l.page || prev.y - l.y > spacing * 1.5)
    // Una acotación que sigue en el renglón de abajo se une: Fountain la lee renglón por renglón.
    if (prev) text += para ? '\n\n' : unclosed(text.slice(text.lastIndexOf('\n') + 1)) ? ' ' : '\n'
    text += l.text
  })
  return text
}

// Lee el PDF en el navegador con pdf.js (versión "legacy": anda en Safari de iPhones no tan nuevos).
// Se descarga solo al importar un PDF.
export async function readPdf(data: ArrayBuffer): Promise<PdfPage[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  if (typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise
  const pages: PdfPage[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const { width, height } = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    // Agrupar los pedazos de texto en renglones por su altura (y), de izquierda a derecha.
    const rows = new Map<number, { x: number; w: number; s: string }[]>()
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue
      const y = Math.round(it.transform[5])
      const key = [...rows.keys()].find(k => Math.abs(k - y) <= 2) ?? y
      rows.get(key)?.push({ x: it.transform[4], w: it.width, s: it.str }) ?? rows.set(key, [{ x: it.transform[4], w: it.width, s: it.str }])
    }
    const lines: PdfLine[] = [...rows].sort((a, b) => b[0] - a[0]).map(([y, parts]) => {
      parts.sort((a, b) => a.x - b.x)
      let text = '', end = parts[0].x
      for (const p of parts) {
        const gap = p.x - end
        // Un hueco grande entre pedazos (número de escena al costado) se marca con doble espacio.
        text += text && gap > 18 ? '  ' : text && gap > 1.5 && !text.endsWith(' ') && !p.s.startsWith(' ') ? ' ' : ''
        text += p.s
        end = p.x + p.w
      }
      // El renglón empieza donde empieza su texto, sin contar un número de escena a la izquierda.
      const first = parts.find((p, i) => !(i === 0 && parts.length > 1 && SCENE_NUM.test(p.s.trim()))) ?? parts[0]
      const last = [...parts].reverse().find((p, i) => !(i === 0 && parts.length > 1 && SCENE_NUM.test(p.s.trim()))) ?? parts.at(-1)!
      return { page: n - 1, x: first.x, right: last.x + last.w, y, text: text.trim() }
    })
    pages.push({ width, height, lines })
  }
  return pages
}
