import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { FRAME_H, FRAME_W, type Layer, type Shot } from './shots'
import { newId } from './id'

const COLORS = ['#1b1b1b', '#e5484d', '#3e8ef0', '#46a758', '#f2b84b', '#ffffff']
const COLOR_NAMES = ['Negro', 'Rojo', 'Azul', 'Verde', 'Amarillo', 'Blanco']
const SIZES = [3, 8, 22]
const MAX_UNDO = 20

const blank = () => Object.assign(document.createElement('canvas'), { width: FRAME_W, height: FRAME_H })

// Dibujo del cuadro: capas transparentes encima del armado 3D (o de papel en blanco).
export function DrawLayers({ shot, readOnly, onChange }: { shot: Shot; readOnly: boolean; onChange: (p: Partial<Shot>) => void }) {
  const [layers, setLayers] = useState<Layer[]>(shot.layers.length ? shot.layers : [{ id: newId(), name: 'Capa 1', visible: true, opacity: 1 }])
  const [active, setActive] = useState(layers.at(-1)!.id)
  const [base3d, setBase3d] = useState(shot.base3d !== false)
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen')
  const [color, setColor] = useState(COLORS[0])
  const [size, setSize] = useState(SIZES[1])
  const [ready, setReady] = useState(false)
  const [undoCount, setUndoCount] = useState(0)
  const view = useRef<HTMLCanvasElement>(null)
  const canvases = useRef(new Map<string, HTMLCanvasElement>())
  const baseImg = useRef<HTMLImageElement | null>(null)
  const undo = useRef<{ id: string; data: ImageData }[]>([])
  const stroke = useRef<{ x: number; y: number } | null>(null)
  const layersRef = useRef(layers)
  layersRef.current = layers

  // Carga las capas guardadas (PNG) y la base 3D en lienzos fuera de pantalla.
  useEffect(() => {
    let alive = true
    const load = (src: string) => new Promise<HTMLImageElement>(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(i); i.src = src })
    ;(async () => {
      for (const l of layers) {
        const c = blank()
        if (l.png) c.getContext('2d')!.drawImage(await load(l.png), 0, 0)
        canvases.current.set(l.id, c)
      }
      if (shot.render) baseImg.current = await load(shot.render)
      if (alive) setReady(true)
    })()
    return () => { alive = false }
  }, [])

  function redraw(ls = layersRef.current, withBase = base3d) {
    const g = view.current?.getContext('2d')
    if (!g) return
    g.globalAlpha = 1
    g.fillStyle = '#fbfaf6'
    g.fillRect(0, 0, FRAME_W, FRAME_H)
    if (withBase && baseImg.current?.naturalWidth) g.drawImage(baseImg.current, 0, 0, FRAME_W, FRAME_H)
    for (const l of ls) {
      const c = canvases.current.get(l.id)
      if (l.visible && c) { g.globalAlpha = l.opacity; g.drawImage(c, 0, 0) }
    }
    g.globalAlpha = 1
  }
  useEffect(() => { if (ready) redraw() }, [ready, layers, base3d])

  const commit = (ls: Layer[], patch: Partial<Shot> = {}) => { setLayers(ls); onChange({ layers: ls, ...patch }) }
  const savePng = (id: string) => layersRef.current.map(l => l.id === id ? { ...l, png: canvases.current.get(id)!.toDataURL('image/png') } : l)

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * FRAME_W, y: ((e.clientY - r.top) / r.height) * FRAME_H }
  }

  function down(e: PointerEvent<HTMLCanvasElement>) {
    if (readOnly || !ready) return
    const layer = layers.find(l => l.id === active)
    if (!layer?.visible) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const c = canvases.current.get(active)!
    undo.current.push({ id: active, data: c.getContext('2d')!.getImageData(0, 0, FRAME_W, FRAME_H) })
    if (undo.current.length > MAX_UNDO) undo.current.shift()
    setUndoCount(undo.current.length)
    stroke.current = point(e)
    move(e) // un toque sin mover deja un punto
  }

  function move(e: PointerEvent<HTMLCanvasElement>) {
    const from = stroke.current
    if (!from) return
    const to = point(e)
    const g = canvases.current.get(active)!.getContext('2d')!
    g.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'
    g.strokeStyle = color
    g.lineCap = g.lineJoin = 'round'
    // Con lápiz óptico el trazo sigue la presión.
    g.lineWidth = (tool === 'eraser' ? size * 2.5 : size) * (e.pointerType === 'pen' ? Math.max(0.2, e.pressure * 1.6) : 1)
    g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x + 0.01, to.y); g.stroke()
    stroke.current = to
    redraw()
  }

  function up() {
    if (!stroke.current) return
    stroke.current = null
    commit(savePng(active))
  }

  function undoLast() {
    const u = undo.current.pop()
    setUndoCount(undo.current.length)
    if (!u || !canvases.current.has(u.id)) return
    canvases.current.get(u.id)!.getContext('2d')!.putImageData(u.data, 0, 0)
    commit(savePng(u.id))
  }

  function addLayer() {
    const l: Layer = { id: newId(), name: `Capa ${layers.length + 1}`, visible: true, opacity: 1 }
    canvases.current.set(l.id, blank())
    commit([...layers, l])
    setActive(l.id)
  }

  function removeLayer(id: string) {
    if (layers.length === 1) return
    if (!confirm('¿Borrar esta capa y su dibujo?')) return
    const ls = layers.filter(l => l.id !== id)
    canvases.current.delete(id)
    undo.current = undo.current.filter(u => u.id !== id)
    setUndoCount(undo.current.length)
    if (active === id) setActive(ls.at(-1)!.id)
    commit(ls)
  }

  const patchLayer = (id: string, p: Partial<Layer>) => commit(layers.map(l => l.id === id ? { ...l, ...p } : l))
  const activeLayer = layers.find(l => l.id === active)

  return (
    <div className="draw">
      <canvas ref={view} width={FRAME_W} height={FRAME_H} className={`draw-canvas${readOnly ? '' : ' live'}`}
        aria-label="Cuadro del plano" role="img"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      {!readOnly && activeLayer && !activeLayer.visible && <p className="muted" role="status">La capa activa está oculta: mostrala para dibujar.</p>}

      {!readOnly && (
        <div className="draw-tools" role="toolbar" aria-label="Herramientas de dibujo">
          <span className="seg small">
            <button aria-pressed={tool === 'pen'} onClick={() => setTool('pen')}>Lápiz</button>
            <button aria-pressed={tool === 'eraser'} onClick={() => setTool('eraser')}>Goma</button>
          </span>
          <span className="swatches">
            {COLORS.map((c, i) => <button key={c} className="swatch-btn" style={{ background: c }} aria-label={COLOR_NAMES[i]}
              aria-pressed={color === c && tool === 'pen'} onClick={() => { setColor(c); setTool('pen') }} />)}
          </span>
          <span className="seg small">
            {SIZES.map((s, i) => <button key={s} aria-pressed={size === s} aria-label={['Fino', 'Medio', 'Grueso'][i]} onClick={() => setSize(s)}>
              <i className="dot" style={{ width: 4 + i * 5, height: 4 + i * 5 }} /></button>)}
          </span>
          <button onClick={undoLast} disabled={!undoCount}>Deshacer</button>
        </div>
      )}

      <div className="layers">
        <div className="layers-head">
          <h3>Capas</h3>
          {!readOnly && <button onClick={addLayer}>Nueva capa</button>}
        </div>
        <ol>
          {[...layers].reverse().map(l => (
            <li key={l.id} className={l.id === active ? 'on' : ''}>
              <button className="eye" aria-pressed={l.visible} aria-label={`${l.visible ? 'Ocultar' : 'Mostrar'} ${l.name}`}
                onClick={() => patchLayer(l.id, { visible: !l.visible })}>{l.visible ? '◉' : '○'}</button>
              <button className="layer-name" onClick={() => setActive(l.id)} aria-current={l.id === active ? 'true' : undefined}>{l.name}</button>
              <input type="range" min={0.1} max={1} step={0.05} value={l.opacity} aria-label={`Opacidad de ${l.name}`}
                disabled={readOnly} onChange={e => patchLayer(l.id, { opacity: +e.target.value })} />
              {!readOnly && layers.length > 1 && <button className="danger" aria-label={`Borrar ${l.name}`} onClick={() => removeLayer(l.id)}>×</button>}
            </li>
          ))}
          {shot.render && (
            <li className="base">
              <button className="eye" aria-pressed={base3d} aria-label={base3d ? 'Ocultar el 3D de fondo' : 'Mostrar el 3D de fondo'} disabled={readOnly}
                onClick={() => { const v = !base3d; setBase3d(v); onChange({ base3d: v }) }}>{base3d ? '◉' : '○'}</button>
              <span className="layer-name">Armado 3D (fondo)</span>
            </li>
          )}
        </ol>
      </div>
    </div>
  )
}
