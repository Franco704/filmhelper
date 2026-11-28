import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, liveScenes } from './db'
import { useShots } from './Shots'
import { FRAME_H, FRAME_W, fmtTime, orderShots, SIZES, type Ordered } from './shots'
import { download } from './xlsx'

const dur = (o: Ordered) => Math.max(0.5, o.item.data.duration || 0)

// Dibuja un plano en el lienzo de exportación: el cuadro (o una tarjeta con el texto) y la etiqueta abajo.
function paint(g: CanvasRenderingContext2D, o: Ordered, img?: HTMLImageElement) {
  g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, FRAME_W, FRAME_H)
  if (img) g.drawImage(img, 0, 0, FRAME_W, FRAME_H)
  else {
    g.fillStyle = '#1b1b1b'; g.font = '600 64px Inter, system-ui, sans-serif'; g.textAlign = 'center'
    g.fillText(o.label, FRAME_W / 2, FRAME_H / 2)
  }
  const d = o.item.data
  const text = `${o.label}  ${SIZES[d.size]}${d.desc ? `: ${d.desc}` : ''}`
  g.font = '500 22px Inter, system-ui, sans-serif'; g.textAlign = 'left'
  g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(0, FRAME_H - 48, FRAME_W, 48)
  g.fillStyle = '#fff'; g.fillText(text.length > 80 ? text.slice(0, 79) + '…' : text, 20, FRAME_H - 17)
}

export function Animatic({ projectId }: { projectId: string }) {
  const project = useLiveQuery(() => db.projects.get(projectId), [projectId])
  const scenes = useLiveQuery(() => liveScenes(projectId), [projectId])
  const shots = useShots(projectId)
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [exporting, setExporting] = useState<number | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const last = useRef<number | null>(null)

  const list = scenes && shots ? orderShots(scenes.map(s => s.id), shots) : []
  const total = list.reduce((n, o) => n + dur(o), 0)
  const cur = list.findLast(o => o.start <= t) ?? list[0]

  useEffect(() => {
    if (!playing) { last.current = null; return }
    let raf = 0
    const tick = (now: number) => {
      const dt = last.current == null ? 0 : (now - last.current) / 1000
      last.current = now
      setT(v => {
        const nv = v + dt
        if (nv >= total) { setPlaying(false); return total }
        return nv
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, total])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, button')) return
      if (e.key === ' ') { e.preventDefault(); toggle() }
      if (e.key === 'ArrowRight') jump(1)
      if (e.key === 'ArrowLeft') jump(-1)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })

  if (!project || !scenes || !shots) return null
  const back = <a className="button" href={`#/p/${projectId}/planos`}>Volver a planos</a>
  if (!list.length) return <section className="page"><div className="actions">{back}</div><p className="muted">Todavía no hay planos. Creá planos en cada escena y el animatic los encadena.</p></section>

  function toggle() { if (t >= total) setT(0); setPlaying(p => !p) }
  function jump(dir: number) {
    const i = list.indexOf(cur!) + dir
    setT(list[Math.max(0, Math.min(list.length - 1, i))].start)
  }

  // Exporta a video en tiempo real (lo que dura el animatic) con MediaRecorder: sin servidor ni librerías.
  async function exportVideo() {
    if (typeof MediaRecorder === 'undefined') return setMsg('Este navegador no puede grabar video. Probá con Chrome o Firefox en la computadora.')
    setPlaying(false); setMsg(null)
    const imgs = await Promise.all(list.map(o => new Promise<HTMLImageElement | undefined>(ok => {
      if (!o.item.data.frame) return ok(undefined)
      const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(undefined); i.src = o.item.data.frame
    })))
    const c = Object.assign(document.createElement('canvas'), { width: FRAME_W, height: FRAME_H })
    const g = c.getContext('2d')!
    const type = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find(x => MediaRecorder.isTypeSupported(x)) ?? ''
    const rec = new MediaRecorder(c.captureStream(30), type ? { mimeType: type } : undefined)
    const chunks: Blob[] = []
    rec.ondataavailable = e => e.data.size && chunks.push(e.data)
    const done = new Promise(ok => { rec.onstop = ok })
    paint(g, list[0], imgs[0])
    rec.start(250)
    const t0 = performance.now()
    setExporting(0)
    await new Promise<void>(ok => {
      const step = () => {
        const s = (performance.now() - t0) / 1000
        if (s >= total) return ok()
        const i = list.findLastIndex(o => o.start <= s)
        paint(g, list[i], imgs[i])
        setExporting(s / total)
        requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
    rec.stop()
    await done
    setExporting(null)
    const ext = rec.mimeType.includes('mp4') ? 'mp4' : 'webm'
    download(`${project!.name} - animatic.${ext}`, new Blob(chunks, { type: rec.mimeType }), rec.mimeType)
  }

  const d = cur!.item.data
  return (
    <section className="page animatic">
      <div className="actions">
        {back}
        <button onClick={exportVideo} disabled={exporting !== null}>
          {exporting === null ? 'Exportar video' : `Grabando… ${Math.round(exporting * 100)}%`}
        </button>
      </div>
      {msg && <p className="muted" role="status">{msg}</p>}
      {exporting !== null && <p className="muted" role="status">El video se graba en tiempo real: dejá esta pestaña abierta {fmtTime(total)}.</p>}

      <figure className="stage">
        {d.frame ? <img src={d.frame} alt={`Plano ${cur!.label}`} /> : <div className="stage-empty"><strong>{cur!.label}</strong><span>Sin cuadro todavía</span></div>}
        <figcaption><strong>{cur!.label}</strong> {SIZES[d.size]}, {d.move.toLowerCase()}{d.desc && <span>{d.desc}</span>}</figcaption>
      </figure>

      <div className="transport">
        <button onClick={() => jump(-1)} aria-label="Plano anterior">⏮</button>
        <button className="primary play" onClick={toggle} aria-label={playing ? 'Pausa' : 'Reproducir'}>{playing ? '❚❚' : '▶'}</button>
        <button onClick={() => jump(1)} aria-label="Plano siguiente">⏭</button>
        <span className="clock">{fmtTime(t)} / {fmtTime(total)}</span>
        <a className="button" href={`#/p/${projectId}/plano/${cur!.item.id}`}>Editar plano</a>
      </div>

      <div className="timeline-wrap">
      <ol className="timeline" aria-label="Línea de tiempo">
        {list.map(o => (
          <li key={o.item.id} style={{ flexGrow: dur(o) }} className={o === cur ? 'on' : ''}>
            <button onClick={() => setT(o.start)} aria-label={`Ir al plano ${o.label}`} aria-current={o === cur ? 'true' : undefined}>
              {o.item.data.frame && <img src={o.item.data.frame} alt="" />}
              <span>{o.label}</span>
            </button>
          </li>
        ))}
      </ol>
      <span className="playhead" style={{ left: `${(t / total) * 100}%` }} aria-hidden />
      </div>
    </section>
  )
}
