// Prueba de importación de PDF con PDFs reales: genera guiones como los arma Final Draft
// (portada, números de escena y de página, MORE/CONT'D) y uno sin sangrías (tipo Word),
// los importa en Chrome y Safari y compara bloque por bloque. También ida y vuelta: imprimir desde la app e importar.
// Uso: node e2e/pdf.mjs <url> <carpeta de salida>
import { chromium, webkit, devices } from 'playwright-core'

const [U, OUT] = process.argv.slice(2)

const SCRIPT = [
  ['heading', 'INT. CINE ABANDONADO - NOCHE'],
  ['action', 'Lucía entra con una linterna. El haz recorre butacas rotas, un telón comido por la humedad y, al fondo, la cabina de proyección con la puerta entreabierta.'],
  ['character', 'LUCÍA'],
  ['parenthetical', '(en voz baja, sin mirar atrás)'],
  ['dialogue', '¿Hay alguien? Vi la luz desde la calle y pensé que era mi hermano. Él tenía las llaves de este lugar desde que cerró, hace veinte años.'],
  ['action', 'Silencio. El proyector se enciende solo.'],
  ['character', 'TOMÁS (V.O.)'],
  ['dialogue', 'No era tu hermano.'],
  ['transition', 'CORTE A:'],
  ['heading', 'EXT. CALLE DEL CINE - DÍA'],
  ['action', 'Llueve. Lucía corre por la vereda con la linterna todavía prendida.'],
  ['character', 'LUCÍA'],
  ['dialogue', 'Tenía que estar loca para volver.'],
  ['heading', 'INT. CASA DE LUCÍA - NOCHE'],
  ['action', 'La cocina. Una pava silba. Lucía, empapada, mira el teléfono sin atender.'],
].map(([type, text]) => ({ type, text }))

const WIDTH = { heading: 58, action: 58, character: 30, parenthetical: 25, dialogue: 35, transition: 58 }
const INDENT = { heading: 1.5, action: 1.5, character: 3.7, parenthetical: 3.1, dialogue: 2.5 } // pulgadas
const wrap = (text, w) => text.split(' ').reduce((ls, word) => {
  const last = ls.at(-1)
  if (last !== undefined && (last + ' ' + word).length <= w) ls[ls.length - 1] = last + ' ' + word
  else ls.push(word)
  return ls
}, [])

// Maquetador al estilo Final Draft: 50 renglones por página, el diálogo partido lleva (MORE) y (CONT'D).
function finalDraftPages(script, { plain = false, sceneNumbers = true, linesPerPage = 22 } = {}) {
  const pages = [[]]
  let n = 0, speaker = ''
  const put = (row) => { if (pages.at(-1).length >= linesPerPage) newPage(); pages.at(-1).push(row) }
  const newPage = () => {
    const inDialogue = !plain && pages.at(-1).at(-1)?.type === 'dialogue'
    if (inDialogue) pages.at(-1).push({ type: 'character', text: '(MORE)' })
    pages.push([])
    if (!plain) pages.at(-1).push({ type: 'action', text: 'CONTINUED:' })
    if (inDialogue) pages.at(-1).push({ type: 'character', text: `${speaker} (CONT'D)` })
  }
  for (const b of script) {
    if (b.type === 'character') speaker = b.text
    const blankBefore = ['heading', 'action', 'character', 'transition'].includes(b.type) && pages.at(-1).length
    if (blankBefore) put({ blank: true })
    if (b.type === 'heading') n++
    wrap(b.text, WIDTH[b.type]).forEach((line, i) => put({ type: b.type, text: line, scene: b.type === 'heading' && i === 0 && sceneNumbers ? n : null }))
  }
  return pages
}

function html(pages, { plain = false, title = true } = {}) {
  const pageHtml = (rows, p) => `<section class="pg">${p > 0 && !plain ? `<div class="pn">${p + 1}.</div>` : ''}${rows.map((r, i) => {
    if (r.blank) return ''
    const top = 1 + i * (12 / 72)
    const style = r.type === 'transition' && !plain ? `right:1in;text-align:right` : `left:${plain ? 1 : INDENT[r.type]}in`
    const nums = r.scene ? `<div class="ln" style="top:${top}in;left:0.9in">${r.scene}</div><div class="ln" style="top:${top}in;left:7.3in">${r.scene}</div>` : ''
    return `${nums}<div class="ln" style="top:${top}in;${style}">${r.text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`
  }).join('')}</section>`
  const titlePage = title ? `<section class="pg"><div class="ln" style="top:3.5in;left:0;right:0;text-align:center">LA ÚLTIMA FUNCIÓN</div><div class="ln" style="top:4in;left:0;right:0;text-align:center">Escrito por Ana Gómez</div></section>` : ''
  return `<!doctype html><meta charset="utf-8"><style>@page{size:8.5in 11in;margin:0}body{margin:0;font:12pt/1 'Courier New',Courier,monospace}
  .pg{position:relative;width:8.5in;height:11in;break-after:page;overflow:hidden}.ln{position:absolute;white-space:pre}.pn{position:absolute;top:0.5in;left:7in}</style>${titlePage}${pages.map(pageHtml).join('')}`
}

const results = []
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
function diff(got, want) {
  for (let i = 0; i < Math.max(got.length, want.length); i++) {
    if (!same(got[i], want[i])) return `bloque ${i + 1}: esperaba ${JSON.stringify(want[i])}, salió ${JSON.stringify(got[i])}`
  }
}

// 1. Generar los PDFs con Chromium.
const gen = await chromium.launch()
const gp = await gen.newPage()
const fixtures = {
  // Largo de página elegido para que un diálogo quede partido entre dos páginas (MORE / CONT'D).
  'final-draft.pdf': html(finalDraftPages(SCRIPT, { linesPerPage: [...Array(20)].map((_, i) => 8 + i).find(n => finalDraftPages(SCRIPT, { linesPerPage: n }).flat().some(r => r.text === '(MORE)')) })),
  'word-sin-sangrias.pdf': html(finalDraftPages(SCRIPT, { plain: true, sceneNumbers: false, linesPerPage: 60 }), { plain: true, title: false }),
}
for (const [name, h] of Object.entries(fixtures)) {
  await gp.setContent(h); await gp.pdf({ path: `${OUT}/${name}`, preferCSSPageSize: true, printBackground: true })
}
// Un PDF "escaneado": solo una imagen, sin texto.
await gp.setContent(`<!doctype html><style>@page{size:8.5in 11in;margin:0}</style><canvas id=c width=600 height=800></canvas><script>const g=c.getContext('2d');g.fillStyle='#ddd';g.fillRect(0,0,600,800);g.fillStyle='#333';for(let i=0;i<30;i++)g.fillRect(80,60+i*22,300+Math.sin(i)*120,8)</script>`)
await gp.pdf({ path: `${OUT}/escaneado.pdf`, preferCSSPageSize: true })
await gen.close()

async function importInto(p, file, project) {
  await p.goto(U); await p.fill('input[aria-label="Nombre del proyecto nuevo"]', project); await p.click('button:has-text("Crear")')
  await p.waitForURL(/#\/p\//); const pid = p.url().split('#/p/')[1].split('/')[0]
  await p.setInputFiles('input[type=file][accept*=pdf]', file)
  const msg = await p.waitForSelector('p[role=status]:not(:text("Leyendo el PDF…"))', { timeout: 30000 }).then(e => e.innerText())
  const blocks = await p.evaluate(async id => {
    const r = indexedDB.open('filmhelper'); await new Promise(x => r.onsuccess = x)
    const t = r.result.transaction('scenes').objectStore('scenes').getAll(); await new Promise(x => t.onsuccess = x)
    return t.result.filter(s => s.projectId === id && !s.deleted).sort((a, b) => a.pos - b.pos).flatMap(s => s.blocks)
  }, pid)
  return { pid, msg, blocks }
}

const want = SCRIPT.map(b => ({ ...b }))
for (const [kind, type, device] of [['Chrome', chromium, 'Pixel 7'], ['Safari', webkit, 'iPhone 13']]) {
  const browser = await type.launch()
  const p = await (await browser.newContext({ ...devices[device], locale: 'es-AR' })).newPage()
  const errs = []; p.on('pageerror', e => errs.push(e.message))
  for (const f of ['final-draft.pdf', 'word-sin-sangrias.pdf']) {
    try {
      const { msg, blocks } = await importInto(p, `${OUT}/${f}`, f)
      const d = diff(blocks, want)
      results.push([d ? 'FALLA' : 'OK', `${kind}: ${f}`, d ?? msg])
    } catch (e) { results.push(['FALLA', `${kind}: ${f}`, String(e.message).split('\n')[0]]) }
  }
  try {
    const { msg, blocks } = await importInto(p, `${OUT}/escaneado.pdf`, 'escaneado')
    results.push([/escaneado/.test(msg) && !blocks.length ? 'OK' : 'FALLA', `${kind}: PDF escaneado avisa`, msg])
  } catch (e) { results.push(['FALLA', `${kind}: PDF escaneado avisa`, String(e.message).split('\n')[0]]) }
  // Ida y vuelta: imprimir el guion importado desde la app (formato propio) y volver a importarlo.
  if (kind === 'Chrome') {
    try {
      const { pid } = await importInto(p, `${OUT}/final-draft.pdf`, 'ida')
      await p.goto(`${U}#/p/${pid}/imprimir`); await p.waitForTimeout(800); await p.emulateMedia({ media: 'print' })
      await p.pdf({ path: `${OUT}/impreso-por-la-app.pdf`, format: 'Letter' }); await p.emulateMedia({ media: 'screen' })
      const { blocks } = await importInto(p, `${OUT}/impreso-por-la-app.pdf`, 'vuelta')
      const d = diff(blocks, want)
      results.push([d ? 'FALLA' : 'OK', 'Chrome: imprimir desde la app y volver a importar', d ?? `${blocks.length} bloques iguales`])
    } catch (e) { results.push(['FALLA', 'Chrome: ida y vuelta', String(e.message).split('\n')[0]]) }
  }
  if (errs.length) results.push(['FALLA', `${kind}: errores de la página`, [...new Set(errs)].join(' | ')])
  await browser.close()
}

console.log('\n=== Importar guiones en PDF ===')
for (const [s, n, r] of results) console.log(`${s.padEnd(5)} ${n}${r ? `  →  ${r}` : ''}`)
