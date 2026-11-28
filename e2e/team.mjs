// Prueba con dos personas contra Supabase real: Ana en Chrome (Pixel 7) y Bruno en Safari (iPhone 13).
// Cubre cuentas, invitación, sincronización, bloqueo de escena y trabajo sin conexión.
// Uso: node e2e/team.mjs <url> <carpeta de salida>. Los usuarios de prueba usan el dominio filmhelper.test.
import { webkit, chromium, devices } from 'playwright-core'

const [U, OUT] = process.argv.slice(2)
const stamp = Date.now()
const results = [], errs = []

async function person(name, type, device) {
  const browser = await type.launch()
  const ctx = await browser.newContext({ ...devices[device], locale: 'es-AR' })
  const p = await ctx.newPage()
  p.on('pageerror', e => errs.push(`${name}: ${e.message}`))
  p.on('console', m => m.type() === 'error' && !/tile\.openstreetmap|Failed to load resource/.test(m.text()) && errs.push(`${name}: ${m.text()}`))
  return { name, browser, ctx, p, email: `piloto-${name.toLowerCase()}-${stamp}@filmhelper.test` }
}
const ana = await person('Ana', chromium, 'Pixel 7')
const bruno = await person('Bruno', webkit, 'iPhone 13')

async function step(name, fn) {
  const t0 = Date.now()
  try { const r = await fn(); results.push(['OK', name, `${r ?? ''} (${((Date.now() - t0) / 1000).toFixed(1)} s)`]) }
  catch (e) {
    results.push(['FALLA', name, String(e.message).split('\n')[0]])
    for (const x of [ana, bruno]) await x.p.screenshot({ path: `${OUT}/falla-${results.length}-${x.name}.png` }).catch(() => {})
  }
}
// Espera a que la barra diga "Sincronizado" (sube lo pendiente y baja lo nuevo).
const synced = (x, timeout = 40000) => x.p.waitForSelector('.status:text-is("Sincronizado")', { timeout })
// Fuerza un ciclo de sync como lo haría volver a la app: recargar.
const refresh = async x => { await x.p.reload(); await synced(x) }
const until = async (fn, what, timeout = 45000) => {
  const end = Date.now() + timeout
  while (Date.now() < end) { if (await fn()) return; await new Promise(r => setTimeout(r, 1500)) }
  throw new Error(`no pasó: ${what}`)
}
let pid = '', sid = '', link = ''

for (const x of [ana, bruno]) await step(`${x.name} crea su cuenta`, async () => {
  await x.p.goto(`${U}#/cuenta`)
  await x.p.fill('input[type=email]', x.email)
  await x.p.fill('input[type=password]', 'piloto-123456')
  await x.p.click('button:has-text("Crear cuenta")')
  await x.p.waitForSelector('text=Sesión iniciada', { timeout: 20000 })
})

await step('Ana crea el proyecto y escribe una escena', async () => {
  const p = ana.p
  await p.goto(`${U}#/`); await p.fill('input[aria-label="Nombre del proyecto nuevo"]', 'Piloto en equipo'); await p.click('button:has-text("Crear")')
  await p.waitForURL(/#\/p\//); pid = p.url().split('#/p/')[1].split('/')[0]
  await p.click('text=Nueva escena'); await p.waitForURL(/\/s\//); sid = p.url().split('/s/')[1]
  await p.waitForTimeout(500)
  await p.keyboard.type('int. cine abandonado - noche'); await p.keyboard.press('Enter')
  await p.keyboard.type('Lucía entra con una linterna.'); await p.keyboard.press('Enter'); await p.keyboard.press('Tab')
  await p.keyboard.type('Lucía'); await p.keyboard.press('Enter'); await p.keyboard.type('¿Hay alguien?')
  await p.click('.scene-nav a:has-text("Escenas")'); await synced(ana)
})

await step('Ana obtiene el enlace de invitación', async () => {
  await until(async () => {
    await ana.p.goto(`${U}#/p/${pid}/ajustes`); await ana.p.waitForTimeout(800)
    link = await ana.p.inputValue('input[aria-label="Enlace de invitación"]').catch(() => '')
    if (!link) await refresh(ana)
    return !!link
  }, 'aparece el enlace')
  return link.replace(/[0-9a-f]{32}$/, '…')
})

await step('Bruno se une con el enlace y ve la escena de Ana', async () => {
  const p = bruno.p
  await p.goto(link.replace(/^https?:\/\/[^/]+\/(?:[^#]*)/, U)); await p.click('button:has-text("Unirme al proyecto")')
  await p.waitForURL(/#\/$/, { timeout: 20000 })
  await p.click('text=Piloto en equipo'); await p.waitForTimeout(800)
  const chip = await p.locator('h1 .chip').innerText()
  const loc = await p.locator('.scenes li').first().innerText()
  if (!/CINE ABANDONADO/.test(loc)) throw new Error(`escena: ${loc}`)
  return `rol ${chip}`
})

await step('Bloqueo: Ana edita la escena y Bruno la ve bloqueada', async () => {
  await ana.p.goto(`${U}#/p/${pid}/s/${sid}`); await ana.p.waitForTimeout(2500)
  await bruno.p.goto(`${U}#/p/${pid}/s/${sid}`)
  await bruno.p.waitForSelector('text=Otra persona está editando esta escena', { timeout: 15000 })
  const ro = await bruno.p.locator('.script .block').first().getAttribute('readonly')
  if (ro === null) throw new Error('Bruno puede escribir')
})

await step('Ana suma texto, sale, y Bruno lo recibe y puede editar', async () => {
  const last = ana.p.locator('.script .block').last()
  await last.click(); await ana.p.keyboard.press('End'); await ana.p.keyboard.press('Enter')
  await ana.p.keyboard.type('Afuera cae la lluvia.')
  await ana.p.click('.scene-nav a:has-text("Escenas")'); await synced(ana) // al salir se libera el bloqueo
  await until(async () => {
    await bruno.p.goto(`${U}#/p/${pid}/escenas`); await refresh(bruno)
    await bruno.p.goto(`${U}#/p/${pid}/s/${sid}`); await bruno.p.waitForTimeout(2500)
    const txt = (await bruno.p.$$eval('.script .block', els => els.map(e => e.value))).join(' | ')
    const free = !(await bruno.p.locator('text=Otra persona está editando').count())
    return txt.includes('Afuera cae la lluvia.') && free
  }, 'Bruno ve el texto nuevo y la escena libre')
})

await step('Bruno suma un candidato de casting y Ana lo ve', async () => {
  await bruno.p.goto(`${U}#/p/${pid}/casting`); await bruno.p.waitForTimeout(600)
  await bruno.p.click('.role >> nth=0 >> summary')
  await bruno.p.locator('.role >> nth=0 >> input[aria-label="Nombre"]').fill('Valeria Ruiz')
  await bruno.p.locator('.role >> nth=0 >> button.primary').click(); await synced(bruno)
  await until(async () => {
    await ana.p.goto(`${U}#/p/${pid}/casting`); await refresh(ana)
    return (await ana.p.locator('.role >> nth=0 >> summary').innerText()).includes('1 candidato')
  }, 'Ana ve el candidato')
})

await step('Ana arma una jornada del plan y Bruno la ve', async () => {
  await ana.p.goto(`${U}#/p/${pid}/plan`); await ana.p.waitForTimeout(600)
  await ana.p.click('text=Agregar jornada'); await ana.p.selectOption('select[aria-label="Jornada de la escena 1"]', { label: 'Jornada 1' })
  await synced(ana)
  await until(async () => {
    await bruno.p.goto(`${U}#/p/${pid}/plan`); await refresh(bruno)
    return (await bruno.p.locator('.daybreak').count()) === 1 && (await bruno.p.locator('.board > .day:not(.bank) .strip').count()) === 1
  }, 'Bruno ve la jornada con la escena')
})

await step('Sin conexión: Ana escribe offline y se sube al volver internet', async () => {
  await ana.ctx.setOffline(true)
  await ana.p.goto(`${U}#/p/${pid}/s/${sid}`).catch(() => {}) // la app ya está en caché
  await ana.p.waitForSelector('.status:has-text("Sin conexión")', { timeout: 10000 })
  await ana.p.waitForTimeout(800)
  const last = ana.p.locator('.script .block').last()
  await last.click(); await ana.p.keyboard.press('End'); await ana.p.keyboard.press('Enter')
  await ana.p.keyboard.type('Escrito sin conexión.')
  await ana.p.click('.scene-nav a:has-text("Escenas")'); await ana.p.waitForTimeout(500)
  await ana.ctx.setOffline(false); await ana.p.evaluate(() => dispatchEvent(new Event('online')))
  await synced(ana)
  await until(async () => {
    await bruno.p.goto(`${U}#/p/${pid}/escenas`); await refresh(bruno)
    await bruno.p.goto(`${U}#/p/${pid}/s/${sid}`); await bruno.p.waitForTimeout(1500)
    return (await bruno.p.$$eval('.script .block', els => els.map(e => e.value))).includes('Escrito sin conexión.')
  }, 'Bruno recibe lo escrito sin conexión')
})

console.log('\n=== Prueba en equipo: Ana (Chrome) y Bruno (Safari) contra Supabase ===')
for (const [s, n, r] of results) console.log(`${s.padEnd(5)} ${n}${r ? `  →  ${r}` : ''}`)
console.log(errs.length ? `\nErrores de la página:\n${[...new Set(errs)].join('\n')}` : '\nSin errores en la consola.')
console.log(`\nUsuarios de prueba: ${ana.email}, ${bruno.email}`)
await ana.browser.close(); await bruno.browser.close()
