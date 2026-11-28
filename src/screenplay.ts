// Modelo de guion: un guion es una lista de escenas, cada escena una lista de bloques.
export type BlockType = 'heading' | 'action' | 'character' | 'parenthetical' | 'dialogue' | 'transition'
export interface Block { type: BlockType; text: string }

export const TYPE_LABEL: Record<BlockType, string> = {
  heading: 'Escena', action: 'Acción', character: 'Personaje',
  parenthetical: 'Acotación', dialogue: 'Diálogo', transition: 'Transición',
}

// Tipo del bloque que se crea al apretar Enter (como en Final Draft).
export const NEXT_TYPE: Record<BlockType, BlockType> = {
  heading: 'action', action: 'action', character: 'dialogue',
  parenthetical: 'dialogue', dialogue: 'action', transition: 'heading',
}

// Orden con el que Tab rota el tipo de un bloque.
export const TAB_ORDER: BlockType[] = ['action', 'character', 'parenthetical', 'dialogue', 'transition']

const HEADING_RE = /^(INT\.?\/EXT|EXT\.?\/INT|I\/E|INT|EXT|EST)[.\s]/i
const LOWER_RE = /[a-záéíóúñü]/
const UPPER_RE = /[A-ZÁÉÍÓÚÑÜ]/
const isUpper = (s: string) => UPPER_RE.test(s) && !LOWER_RE.test(s)

export const looksLikeHeading = (s: string) => HEADING_RE.test(s.trim())
export const looksLikeTransition = (s: string) => {
  const t = s.trim()
  return isUpper(t) && /(TO|A|CORTE|FUNDIDO.*):$/.test(t)
}

export interface Heading { intExt: string; location: string; time: string }

// "INT. CASA DE JUAN - NOCHE" -> { intExt: 'INT', location: 'CASA DE JUAN', time: 'NOCHE' }
export function parseHeading(text: string): Heading {
  let t = text.trim().toUpperCase().replace(/^\./, '')
  const m = t.match(HEADING_RE)
  let intExt = ''
  if (m) {
    intExt = /\/|I\/E/.test(m[1]) ? 'INT/EXT' : m[1].replace('.', '')
    t = t.slice(m[0].length).replace(/^[.\s]+/, '')
  }
  const dash = t.lastIndexOf(' - ')
  const location = (dash >= 0 ? t.slice(0, dash) : t).trim()
  const time = dash >= 0 ? t.slice(dash + 3).trim() : ''
  return { intExt, location, time }
}

// Día / noche para colorear el stripboard y la lista de escenas.
export function dayNight(time: string): 'day' | 'night' | '' {
  if (/NOCHE|NIGHT|ANOCHECER|DUSK/.test(time)) return 'night'
  if (/D[IÍ]A|DAY|MAÑANA|TARDE|AMANECER|MORNING|DAWN/.test(time)) return 'day'
  return ''
}

// Corta una lista plana de bloques en escenas (cada encabezado abre una).
export function splitScenes(blocks: Block[]): Block[][] {
  const scenes: Block[][] = []
  for (const b of blocks) {
    if (b.type === 'heading' || scenes.length === 0) scenes.push([])
    scenes[scenes.length - 1].push(b)
  }
  return scenes
}

// Parser de Fountain (https://fountain.io). Cubre lo que usa un guion real;
// shortcut: ignora notas [[ ]], boneyard /* */, énfasis *...* y doble diálogo ^; si un guion los usa mucho, ampliar.
export function parseFountain(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\[\[[\s\S]*?\]\]/g, '').split('\n')
  let i = 0
  // Portada: "Title: ..." hasta la primera línea en blanco.
  if (/^\w[\w ]*:/.test(lines[0] ?? '')) while (i < lines.length && lines[i].trim() !== '') i++

  const out: Block[] = []
  let inDialogue = false
  for (; i < lines.length; i++) {
    const raw = lines[i]
    const line = raw.trim()
    const prevBlank = i === 0 || lines[i - 1].trim() === ''
    const nextBlank = i + 1 >= lines.length || lines[i + 1].trim() === ''
    if (line === '') { inDialogue = false; continue }
    if (/^(#|=)/.test(line)) continue // secciones, sinopsis y saltos de página

    if (inDialogue) {
      if (line.startsWith('(')) out.push({ type: 'parenthetical', text: line })
      else {
        const last = out[out.length - 1]
        if (last.type === 'dialogue') last.text += '\n' + line
        else out.push({ type: 'dialogue', text: line })
      }
      continue
    }
    if (line.startsWith('!')) { out.push({ type: 'action', text: line.slice(1) }); continue }
    if (prevBlank && nextBlank && (/^\.[^.]/.test(line) || looksLikeHeading(line))) {
      out.push({ type: 'heading', text: line.replace(/^\./, '').toUpperCase() })
      continue
    }
    if (prevBlank && nextBlank && (/^>(?!.*<$)/.test(line) || looksLikeTransition(line))) {
      out.push({ type: 'transition', text: line.replace(/^>\s*/, '') })
      continue
    }
    if (prevBlank && !nextBlank && (line.startsWith('@') || isUpper(line.replace(/\(.*?\)/g, '')))) {
      out.push({ type: 'character', text: line.replace(/^@/, '').replace(/\s*\^$/, '') })
      inDialogue = true
      continue
    }
    const last = out[out.length - 1]
    if (!prevBlank && last?.type === 'action') last.text += '\n' + line.replace(/^>\s*|\s*<$/g, '')
    else out.push({ type: 'action', text: line.replace(/^>\s*|\s*<$/g, '') })
  }
  return out
}

const FDX_TYPES: Record<string, BlockType> = {
  'Scene Heading': 'heading', Action: 'action', General: 'action', Shot: 'action',
  Character: 'character', Parenthetical: 'parenthetical', Dialogue: 'dialogue', Transition: 'transition',
}

// Final Draft (.fdx) es XML: <Paragraph Type="..."><Text>...</Text></Paragraph>.
export function parseFdx(xml: string): Block[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('El archivo .fdx no es XML válido')
  const out: Block[] = []
  doc.querySelectorAll('Content > Paragraph').forEach(p => {
    const text = Array.from(p.querySelectorAll(':scope > Text')).map(t => t.textContent ?? '').join('').trim()
    if (text) out.push({ type: FDX_TYPES[p.getAttribute('Type') ?? ''] ?? 'action', text })
  })
  return out
}

// Exporta a Fountain (para respaldos o para abrir en otros programas).
export function toFountain(scenes: Block[][]): string {
  return scenes.flat().map((b, i, all) => {
    const glued = (b.type === 'dialogue' || b.type === 'parenthetical') && i > 0
    const text = b.type === 'heading' && !looksLikeHeading(b.text) ? '.' + b.text
      : b.type === 'transition' && !looksLikeTransition(b.text) ? '> ' + b.text
      : b.type === 'character' && !isUpper(b.text) ? '@' + b.text
      : b.type === 'action' && (looksLikeHeading(b.text) || isUpper(b.text)) ? '!' + b.text
      : b.text
    return (glued && all[i - 1].type !== 'action' ? '\n' : '\n\n') + text
  }).join('').trim() + '\n'
}

// Guion a dos columnas (formato audiovisual): a la izquierda lo que se ve, a la derecha lo que se oye.
// Cada diálogo queda en la misma fila que la acción que lo precede.
export interface AvRow { video: Block[]; audio: Block[] }
export function twoColumns(blocks: Block[]): AvRow[] {
  const rows: AvRow[] = []
  for (const b of blocks) {
    const isAudio = b.type === 'character' || b.type === 'parenthetical' || b.type === 'dialogue'
    const last = rows.at(-1)
    if (isAudio) {
      if (last && (b.type !== 'character' || !last.audio.length || last.audio.at(-1)!.type !== 'character')) last.audio.push(b)
      else rows.push({ video: [], audio: [b] })
    } else if (last && !last.audio.length && b.type !== 'heading') last.video.push(b)
    else rows.push({ video: [b], audio: [] })
  }
  return rows
}
