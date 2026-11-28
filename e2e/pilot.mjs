// Prueba piloto de punta a punta, como una persona, en Safari (WebKit) o Chrome (Chromium).
// Uso: node pilot.mjs <webkit|chromium> <url> <carpeta de salida>
import { webkit, chromium, devices } from "playwright-core"
import { statSync } from 'node:fs'

const [kind, U, OUT] = process.argv.slice(2)
const browser = await (kind === 'webkit' ? webkit : chromium).launch()
const device = kind === 'webkit' ? devices['iPhone 13'] : devices['Pixel 7']
const ctx = await browser.newContext({ ...device, acceptDownloads: true, locale: 'es-AR', permissions: [] })
const p = await ctx.newPage()
const errs = [], results = []
p.on('pageerror', e => errs.push(`pageerror: ${e.message}`))
p.on('console', m => m.type() === 'error' && !/tile\.openstreetmap|Failed to load resource/.test(m.text()) && errs.push(`console: ${m.text()}`))

async function step(name, fn) {
  try { const r = await fn(); results.push(['OK', name, r ?? '']) }
  catch (e) { results.push(['FALLA', name, String(e.message).split('\n')[0]]); await p.screenshot({ path: `${OUT}/falla-${results.length}.png` }).catch(() => {}) }
}
const shot = (name, full = false) => p.screenshot({ path: `${OUT}/${name}.png`, fullPage: full })
const wait = ms => p.waitForTimeout(ms)
const photo = async () => ({ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from((await p.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 600; c.height = 800; const g = c.getContext('2d')
  const gr = g.createLinearGradient(0, 0, 600, 800); gr.addColorStop(0, '#c9a27a'); gr.addColorStop(1, '#3d2b1f')
  g.fillStyle = gr; g.fillRect(0, 0, 600, 800); return c.toDataURL('image/png')
})).split(',')[1], 'base64') })
let pid = ''

await step('Abrir la app', async () => { await p.goto(U); await p.waitForSelector('h1:has-text("Proyectos")'); return `secureContext=${await p.evaluate(() => isSecureContext)}` })

await step('Crear proyecto', async () => {
  await p.fill('input[aria-label="Nombre del proyecto nuevo"]', 'Piloto')
  await p.click('button:has-text("Crear")')
  await p.waitForURL(/#\/p\//); pid = p.url().split('#/p/')[1].split('/')[0]
})

await step('Escribir una escena con el teclado (Enter, Tab)', async () => {
  await p.click('text=Nueva escena'); await p.waitForURL(/\/s\//); await wait(400)
  await p.keyboard.type('int. cine abandonado - noche')
  await p.keyboard.press('Enter'); await p.keyboard.type('Lucía entra con una linterna. Afuera cae la lluvia.')
  await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); await p.keyboard.type('Lucía')
  await p.keyboard.press('Enter'); await p.keyboard.type('¿Quién dejó esto prendido?')
  await p.keyboard.press('Enter'); await p.keyboard.type('Tomás aparece detrás, con el saco roto.')
  await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); await p.keyboard.type('Tomás')
  await p.keyboard.press('Enter'); await p.keyboard.type('Yo. Hace veinte años.')
  await wait(400); await shot('01-editor')
  const types = await p.$$eval('.script .block', els => els.map(e => e.className.replace('block b-', '')))
  if (types.join() !== 'heading,action,character,dialogue,action,character,dialogue') throw new Error(`tipos: ${types}`)
  return types.length + ' bloques'
})

await step('Segunda escena desde el editor (encabezado nuevo la separa)', async () => {
  const last = p.locator('.script .block').last()
  await last.click(); await p.keyboard.press('End')
  await p.keyboard.press('Enter'); await p.keyboard.type('ext. calle del cine - día')
  await p.keyboard.press('Enter'); await p.keyboard.type('Lucía corre bajo la lluvia.')
  await wait(300); await p.click('.scene-nav a:has-text("Escenas")'); await wait(700)
  const n = await p.locator('.scenes li').count()
  if (n !== 2) throw new Error(`escenas: ${n}`)
  return `${n} escenas`
})

await step('Desglose: seleccionar «linterna» y marcar Utilería', async () => {
  await p.click('.tabs a:has-text("Desglose")'); await p.click('.scenes li >> nth=0 >> a'); await wait(800)
  await p.evaluate(() => {
    const el = [...document.querySelectorAll('.rayado p')].find(x => x.textContent.includes('linterna'))
    const n = [...el.childNodes].find(c => c.nodeType === 3 && c.textContent.includes('linterna'))
    const i = n.textContent.indexOf('linterna'); const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 8)
    getSelection().removeAllRanges(); getSelection().addRange(r)
  })
  await wait(150); await p.click('.toolbar button:has-text("Utilería")'); await wait(400)
  const marks = await p.locator('.rayado mark').allInnerTexts()
  await shot('02-rayado', true)
  if (!marks.includes('linterna')) throw new Error(`marcas: ${marks}`)
  return marks.join(', ')
})

await step('Plan de rodaje: jornada y escenas', async () => {
  await p.goto(`${U}#/p/${pid}/plan`); await wait(600)
  await p.click('text=Agregar jornada'); await wait(300)
  await p.selectOption('select[aria-label="Jornada de la escena 1"]', { label: 'Jornada 1' }); await wait(200)
  await p.selectOption('select[aria-label="Jornada de la escena 2"]', { label: 'Jornada 1' }); await wait(300)
  await p.fill('input[aria-label="Fecha de la jornada 1"]', '2026-12-07').catch(async () => {
    // Safari en iPhone abre su selector: se escribe el valor directo como lo dejaría el selector.
    await p.$eval('input[aria-label="Fecha de la jornada 1"]', el => { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, '2026-12-07'); el.dispatchEvent(new Event('input', { bubbles: true })) })
  })
  await wait(300); await shot('03-plan', true)
  return await p.locator('.daybreak span').first().innerText()
})

await step('Hoja de llamado: horario y lugar', async () => {
  await p.click('.daybreak a'); await wait(700)
  await p.fill('.cs-time input', '07:30').catch(async () => {
    await p.$eval('.cs-time input', el => { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, '07:30'); el.dispatchEvent(new Event('input', { bubbles: true })) })
  })
  await p.fill('.cs-where input', 'Av. Rivadavia 1635'); await wait(500)
  await p.reload(); await wait(900)
  const v = await p.inputValue('.cs-time input'), w = await p.inputValue('.cs-where input')
  await shot('04-llamado', true)
  if (v !== '07:30' || !w) throw new Error(`guardado: ${v} / ${w}`)
  return `${v}, ${w}`
})

await step('Casting: candidato con foto, elegido', async () => {
  await p.goto(`${U}#/p/${pid}/casting`); await wait(600)
  await p.click('.role >> nth=0 >> summary')
  const f = p.locator('.role >> nth=0 >> form')
  await f.locator('input[aria-label="Nombre"]').fill('Valeria Ruiz')
  await f.locator('input[type=file]').setInputFiles(await photo())
  await f.locator('button.primary').click(); await wait(800)
  await p.selectOption('select[aria-label="Estado de Valeria Ruiz"]', 'chosen'); await wait(300)
  await shot('05-casting')
  if (!(await p.locator('.hs-photo img').count())) throw new Error('sin foto')
})

await step('Mood board: foto, color y nota', async () => {
  await p.goto(`${U}#/p/${pid}/arte`); await wait(500)
  await p.locator('.actions input[type=file]').setInputFiles(await photo()); await wait(900)
  await p.click('text=Sumar color')
  await p.click('.actions button:has-text("Nota")'); await p.fill('input[aria-label="Nota"]', 'Luz de tungsteno.'); await p.click('form button.primary')
  await wait(400); await shot('06-mood')
  const n = await p.locator('.wall > li').count()
  if (n !== 3) throw new Error(`elementos: ${n}`)
})

await step('Locaciones: mapa, nueva locación y pin', async () => {
  await p.goto(`${U}#/p/${pid}/locaciones`); await p.waitForSelector('.leaflet-container', { timeout: 15000 }); await wait(1500)
  await p.fill('input[aria-label="Nombre de la locación"]', 'Cine Gaumont'); await p.click('text=Nueva locación'); await wait(500)
  await p.selectOption('select[aria-label="Locación de CINE ABANDONADO"]', { label: 'Cine Gaumont' })
  await p.click('text=Ubicar tocando el mapa'); await wait(1000)
  const mb = await p.locator('.map').boundingBox(); await p.mouse.click(mb.x + mb.width / 2, mb.y + mb.height / 2); await wait(600)
  const tiles = await p.locator('.leaflet-tile-loaded').count(), pins = await p.locator('.map .leaflet-interactive').count()
  await p.evaluate(() => scrollTo(0, 0)); await shot('07-locaciones')
  if (!pins) throw new Error(`pins: ${pins}, mosaicos: ${tiles}`)
  return `mosaicos=${tiles} pins=${pins}`
})

await step('Planos: armado 3D', async () => {
  await p.goto(`${U}#/p/${pid}/planos`); await wait(500)
  await p.click('.shot-scene >> nth=0 >> .add-shot'); await p.waitForSelector('canvas.viewer', { timeout: 15000 }); await wait(1200)
  const plan = await p.locator('svg.plan').boundingBox(), cam = await p.locator('svg.plan .camera').boundingBox()
  await p.mouse.move(cam.x + cam.width / 2, cam.y + cam.height / 2); await p.mouse.down()
  await p.mouse.move(plan.x + plan.width * 0.6, plan.y + plan.height * 0.75, { steps: 6 }); await p.mouse.up()
  await p.click('.block-panel button:has-text("Caja")'); await wait(900)
  const webgl = await p.evaluate(() => { const c = document.querySelector('canvas.viewer'); const g = c.getContext('webgl2') || c.getContext('webgl'); const px = new Uint8Array(4); g.readPixels(c.width / 2, c.height / 2, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return [...px].join(',') })
  await shot('08-3d', true)
  return `pixel centro=${webgl}`
})

await step('Planos: dibujo con dos capas y deshacer', async () => {
  await p.click('button[role=tab]:has-text("Dibujo")'); await wait(900)
  const cv = await p.locator('canvas.draw-canvas').boundingBox()
  await p.click('button[aria-label="Rojo"]')
  await p.mouse.move(cv.x + 30, cv.y + 30); await p.mouse.down(); for (let i = 0; i < 10; i++) await p.mouse.move(cv.x + 30 + i * 25, cv.y + 30 + (i % 2) * 30); await p.mouse.up()
  await p.click('text=Nueva capa'); await p.click('button[aria-label="Azul"]')
  await p.mouse.move(cv.x + 40, cv.y + cv.height - 30); await p.mouse.down(); await p.mouse.move(cv.x + cv.width - 40, cv.y + cv.height - 30, { steps: 6 }); await p.mouse.up()
  await p.click('text=Deshacer'); await wait(900)
  await shot('09-dibujo', true)
  await p.click('.scene-nav a:has-text("Planos")'); await wait(900)
  if (!(await p.locator('.shot-thumb img').count())) throw new Error('el plano quedó sin cuadro')
})

await step('Animatic: reproducir', async () => {
  await p.goto(`${U}#/p/${pid}/animatic`); await wait(600)
  await p.click('button[aria-label="Reproducir"]'); await wait(1300); await p.click('button[aria-label="Pausa"]')
  await shot('10-animatic')
  const clock = await p.locator('.clock').innerText()
  if (clock.startsWith('0:00')) throw new Error(`no avanzó: ${clock}`)
  return clock
})

await step('Animatic: exportar video', async () => {
  const dl = p.waitForEvent('download', { timeout: 15000 })
  await p.click('text=Exportar video')
  const msg = p.locator('p[role=status]').first()
  const r = await Promise.race([dl.then(d => ['video', d]), msg.waitFor({ timeout: 15000 }).then(async () => ['msg', await msg.innerText()])])
  if (r[0] === 'msg' && !/Grabando|tiempo real/.test(r[1])) return `aviso: ${r[1]}`
  const d = r[0] === 'video' ? r[1] : await dl
  await d.saveAs(`${OUT}/animatic-${kind}`); return `${d.suggestedFilename()} ${statSync(`${OUT}/animatic-${kind}`).size} bytes`
})

await step('Exportar a Excel', async () => {
  await p.goto(`${U}#/p/${pid}/plan`); await wait(500)
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('text=Exportar a Excel')])
  await d.saveAs(`${OUT}/piloto-${kind}.xlsx`); return `${d.suggestedFilename()} ${statSync(`${OUT}/piloto-${kind}.xlsx`).size} bytes`
})

await step('Guion a dos columnas e impresión', async () => {
  await p.goto(`${U}#/p/${pid}/dos-columnas`); await wait(600); await shot('11-dos-columnas')
  const rows = await p.locator('.av-row').count()
  await p.goto(`${U}#/p/${pid}/imprimir`); await wait(600); await p.emulateMedia({ media: 'print' }); await shot('12-imprimir'); await p.emulateMedia({ media: 'screen' })
  return `${rows} filas a dos columnas`
})

await step('Sin scroll horizontal en ninguna pestaña', async () => {
  const bad = []
  for (const t of ['escenas', 'desglose', 'casting', 'locaciones', 'arte', 'planos', 'plan', 'ajustes']) {
    await p.goto(`${U}#/p/${pid}/${t}`); await wait(500)
    const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (w > 1) bad.push(`${t}(+${w}px)`)
  }
  if (bad.length) throw new Error(bad.join(', '))
})

console.log(`\n=== ${kind} (${device.userAgent.match(/(iPhone|Pixel \d)/)?.[0]}) en ${U} ===`)
for (const [s, n, r] of results) console.log(`${s.padEnd(5)} ${n}${r ? `  →  ${r}` : ''}`)
console.log(errs.length ? `\nErrores de la página:\n${[...new Set(errs)].join('\n')}` : '\nSin errores en la consola.')
await browser.close()
