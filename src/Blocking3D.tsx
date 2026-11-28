import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import * as THREE from 'three'
import { FRAME_H, FRAME_W, hfov, vfov, type Cam, type Obj, type ObjKind, type Shot } from './shots'
import { newId } from './id'

type Set3d = NonNullable<Shot['set3d']>
const HALF = 10 // la planta mide 20 x 20 m
const LENSES = [14, 18, 24, 35, 50, 85, 135]
const OBJ_COLORS = ['#e5675c', '#3e8ef0', '#46a758', '#f2b84b', '#8e5cf0', '#6b6b6b']
const KINDS: [ObjKind, string][] = [['person', 'Persona'], ['box', 'Caja'], ['wall', 'Pared'], ['car', 'Auto']]
const rad = (d: number) => (d * Math.PI) / 180
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const snap = (v: number) => Math.round(v * 10) / 10

function mesh(o: Obj): THREE.Object3D {
  const mat = new THREE.MeshLambertMaterial({ color: o.color })
  const g = new THREE.Group()
  const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, m: THREE.Material = mat) => {
    const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); g.add(me)
  }
  if (o.kind === 'person') {
    add(new THREE.CylinderGeometry(0.2, 0.24, 1.42, 20), 0, 0.71, 0)
    add(new THREE.SphereGeometry(0.13, 20, 14), 0, 1.6, 0, new THREE.MeshLambertMaterial({ color: '#e7c9a9' }))
    add(new THREE.BoxGeometry(0.1, 0.05, 0.08), 0, 1.6, -0.13, new THREE.MeshLambertMaterial({ color: '#3a2a20' })) // nariz: hacia dónde mira
  } else if (o.kind === 'box') add(new THREE.BoxGeometry(1, 1, 1), 0, 0.5, 0)
  else if (o.kind === 'wall') add(new THREE.BoxGeometry(4, 2.6, 0.12), 0, 1.3, 0)
  else {
    add(new THREE.BoxGeometry(1.8, 0.8, 4.3), 0, 0.6, 0)
    add(new THREE.BoxGeometry(1.6, 0.6, 2.2), 0, 1.3, 0.2, new THREE.MeshLambertMaterial({ color: '#9fb4c8' }))
  }
  g.position.set(o.x, 0, o.z)
  g.rotation.y = rad(o.rot)
  return g
}

export default function Blocking3D({ value, isNew, readOnly, characters, onChange }: {
  value: Set3d; isNew: boolean; readOnly: boolean; characters: string[]; onChange: (v: Set3d, render: string) => void
}) {
  const [set, setSet] = useState<Set3d>(value)
  const [sel, setSel] = useState<string>('cam')
  const holder = useRef<HTMLDivElement>(null)
  const three = useRef<{ r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; objs: THREE.Group } | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<string | null>(null)
  const first = useRef(true)

  useEffect(() => {
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }) // preserve: para sacar la foto del cuadro
    r.setSize(FRAME_W, FRAME_H, false)
    holder.current!.appendChild(r.domElement)
    r.domElement.className = 'viewer'
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#e4e8ec')
    scene.add(new THREE.HemisphereLight('#ffffff', '#8d877b', 2.2))
    const sun = new THREE.DirectionalLight('#ffffff', 2.4); sun.position.set(6, 12, 8); scene.add(sun)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshLambertMaterial({ color: '#cfcac0' }))
    floor.rotation.x = -Math.PI / 2; scene.add(floor)
    const grid = new THREE.GridHelper(20, 20, '#9c968a', '#b9b3a7'); grid.position.y = 0.002; scene.add(grid)
    const objs = new THREE.Group(); scene.add(objs)
    three.current = { r, scene, cam: new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 200), objs }
    return () => { r.dispose(); r.domElement.remove(); three.current = null }
  }, [])

  // Redibuja el visor con cada cambio y avisa (con la foto del cuadro) para guardar.
  useEffect(() => {
    const t = three.current!
    t.objs.clear()
    set.objs.forEach(o => t.objs.add(mesh(o)))
    const c = set.cam
    t.cam.fov = vfov(c.lens); t.cam.updateProjectionMatrix()
    t.cam.position.set(c.x, c.h, c.z)
    t.cam.rotation.set(rad(c.pitch), rad(c.yaw), 0, 'YXZ')
    t.r.render(t.scene, t.cam)
    // Abrir no es editar; salvo un plano nuevo, que guarda su vista inicial para tener cuadro.
    if (first.current) { first.current = false; if (!isNew || readOnly) return }
    onChange(set, t.r.domElement.toDataURL('image/jpeg', 0.8))
  }, [set])

  const patchCam = (p: Partial<Cam>) => setSet(s => ({ ...s, cam: { ...s.cam, ...p } }))
  const patchObj = (id: string, p: Partial<Obj>) => setSet(s => ({ ...s, objs: s.objs.map(o => o.id === id ? { ...o, ...p } : o) }))

  function addObj(kind: ObjKind) {
    // 4 m delante de la cámara, corrido a un costado para no tapar el cuadro.
    const side = (set.objs.length % 2 ? 1 : -1) * 1.2, y = rad(set.cam.yaw)
    const o: Obj = { id: newId(), kind, x: snap(set.cam.x - Math.sin(y) * 4 + Math.cos(y) * side), z: snap(set.cam.z - Math.cos(y) * 4 - Math.sin(y) * side),
      rot: kind === 'person' ? set.cam.yaw + 180 : set.cam.yaw, color: OBJ_COLORS[set.objs.length % OBJ_COLORS.length],
      label: kind === 'person' ? characters[set.objs.filter(x => x.kind === 'person').length] ?? undefined : undefined }
    setSet(s => ({ ...s, objs: [...s.objs, o] }))
    setSel(o.id)
  }

  // Arrastre en la planta: punto de la pantalla -> metros.
  const toPlan = (e: PointerEvent) => {
    const p = svg.current!.createSVGPoint(); p.x = e.clientX; p.y = e.clientY
    const q = p.matrixTransform(svg.current!.getScreenCTM()!.inverse())
    return { x: snap(clamp(q.x, -HALF, HALF)), z: snap(clamp(q.y, -HALF, HALF)) }
  }
  const startDrag = (id: string) => (e: PointerEvent) => {
    setSel(id)
    if (readOnly) return
    e.stopPropagation()
    drag.current = id
    svg.current!.setPointerCapture(e.pointerId)
  }
  function onMove(e: PointerEvent) {
    const id = drag.current
    if (!id) return
    const p = toPlan(e)
    if (id === 'cam') patchCam(p)
    else patchObj(id, p)
  }

  const c = set.cam, half = hfov(c.lens) / 2, reach = 7
  const ray = (a: number) => `${c.x - Math.sin(rad(c.yaw + a)) * reach},${c.z - Math.cos(rad(c.yaw + a)) * reach}`
  const selObj = set.objs.find(o => o.id === sel)

  return (
    <div className="blocking">
      <div ref={holder} className="viewer-wrap">
        <span className="viewer-tag">{c.lens} mm, cámara a {c.h.toFixed(1)} m</span>
      </div>

      <svg ref={svg} className="plan" viewBox={`${-HALF} ${-HALF} ${HALF * 2} ${HALF * 2}`} role="application"
        aria-label="Planta: arrastrá la cámara y los objetos"
        onPointerMove={onMove} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        {Array.from({ length: 21 }, (_, i) => i - HALF).map(v => (
          <g key={v} className={v % 5 === 0 ? 'major' : 'minor'}>
            <line x1={v} y1={-HALF} x2={v} y2={HALF} /><line x1={-HALF} y1={v} x2={HALF} y2={v} />
          </g>
        ))}
        <polygon className="frustum" points={`${c.x},${c.z} ${ray(half)} ${ray(-half)}`} />
        {set.objs.map(o => (
          <g key={o.id} transform={`translate(${o.x} ${o.z}) rotate(${-o.rot})`} className={`obj${o.id === sel ? ' sel' : ''}`}
            onPointerDown={startDrag(o.id)} style={{ '--c': o.color } as CSSProperties}>
            {o.kind === 'person' ? <><circle r={0.32} /><line x1={0} y1={0} x2={0} y2={-0.55} className="face" /></>
              : o.kind === 'box' ? <rect x={-0.5} y={-0.5} width={1} height={1} />
              : o.kind === 'wall' ? <rect x={-2} y={-0.1} width={4} height={0.2} />
              : <rect x={-0.9} y={-2.15} width={1.8} height={4.3} rx={0.3} />}
            <circle r={0.9} className="hit" />
          </g>
        ))}
        {set.objs.filter(o => o.label).map(o => <text key={o.id} x={o.x} y={o.z + 0.95} className="plan-label">{o.label}</text>)}
        <g transform={`translate(${c.x} ${c.z}) rotate(${-c.yaw})`} className={`camera${sel === 'cam' ? ' sel' : ''}`} onPointerDown={startDrag('cam')}>
          <rect x={-0.35} y={-0.25} width={0.7} height={0.5} rx={0.08} />
          <polygon points="-0.2,-0.25 0.2,-0.25 0.3,-0.55 -0.3,-0.55" />
          <circle r={0.9} className="hit" />
        </g>
      </svg>

      {!readOnly && (
        <div className="block-panel">
          <div className="actions tight">
            {KINDS.map(([k, label]) => <button key={k} onClick={() => addObj(k)}>{label}</button>)}
            <button aria-pressed={sel === 'cam'} onClick={() => setSel('cam')}>Cámara</button>
          </div>
          {sel === 'cam' || !selObj ? (
            <div className="sliders">
              <label>Lente
                <select value={c.lens} onChange={e => patchCam({ lens: +e.target.value })}>
                  {LENSES.map(l => <option key={l} value={l}>{l} mm</option>)}
                </select>
              </label>
              <Range label="Altura" unit="m" min={0.2} max={6} step={0.1} value={c.h} onChange={h => patchCam({ h })} />
              <Range label="Paneo" unit="°" min={-180} max={180} step={1} value={c.yaw} onChange={yaw => patchCam({ yaw })} />
              <Range label="Tilt" unit="°" min={-70} max={40} step={1} value={c.pitch} onChange={pitch => patchCam({ pitch })} />
            </div>
          ) : (
            <div className="sliders">
              <label>Nombre
                <input list="block-chars" value={selObj.label ?? ''} onChange={e => patchObj(selObj.id, { label: e.target.value || undefined })} />
                <datalist id="block-chars">{characters.map(n => <option key={n} value={n} />)}</datalist>
              </label>
              <Range label="Giro" unit="°" min={-180} max={180} step={5} value={((selObj.rot + 540) % 360) - 180} onChange={rot => patchObj(selObj.id, { rot })} />
              <span className="swatches">
                {OBJ_COLORS.map(col => <button key={col} className="swatch-btn" style={{ background: col }} aria-label={`Color ${col}`}
                  aria-pressed={selObj.color === col} onClick={() => patchObj(selObj.id, { color: col })} />)}
              </span>
              <button className="danger" onClick={() => { setSet(s => ({ ...s, objs: s.objs.filter(o => o.id !== selObj.id) })); setSel('cam') }}>Quitar</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Range({ label, unit, min, max, step, value, onChange }: {
  label: string; unit: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void
}) {
  return (
    <label className="range">
      <span>{label} <output>{step < 1 ? value.toFixed(1) : Math.round(value)} {unit}</output></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(+e.target.value)} />
    </label>
  )
}
