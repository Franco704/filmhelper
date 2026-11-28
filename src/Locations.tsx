import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { deleteItem, saveItem, type Item, type Scene } from './db'
import { placeBySet, scriptSets, usePlaces, type Place } from './places'
import { photoToDataUrl } from './images'

const BUENOS_AIRES: L.LatLngTuple = [-34.6037, -58.3816]

export default function LocationsTab({ projectId, scenes, canEdit }: { projectId: string; scenes: Scene[]; canEdit: boolean }) {
  const places = usePlaces(projectId)
  const [selected, setSelected] = useState<string | null>(null)
  const [placing, setPlacing] = useState<string | null>(null) // locación esperando un toque en el mapa
  const [name, setName] = useState('')
  if (!places) return null

  const sets = scriptSets(scenes)
  const assigned = placeBySet(places)
  const missing = [...sets.keys()].filter(s => !assigned.has(s)).length

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const id = await saveItem<Place>(projectId, 'location', { name: name.trim(), sets: [] })
    setName(''); setSelected(id)
  }

  return (
    <>
      <PlacesMap places={places} selected={selected} onSelect={setSelected} placing={placing}
        onPlace={(id, lat, lng) => {
          const p = places.find(x => x.id === id)
          if (p) saveItem(projectId, 'location', { ...p.data, lat, lng }, id)
          setPlacing(null)
        }} />
      {placing && <p className="map-hint" role="status">Tocá el mapa donde está «{places.find(p => p.id === placing)?.data.name}». <button onClick={() => setPlacing(null)}>Cancelar</button></p>}

      <h2>Decorados del guion</h2>
      {sets.size === 0 ? <p className="muted">Los decorados salen de los encabezados de escena (INT. LUGAR - DÍA).</p> : <>
        <p className="muted">{missing === 0 ? 'Todos los decorados tienen locación.' : `${missing} de ${sets.size} sin locación.`}</p>
        <ul className="sets">
          {[...sets].map(([set, nums]) => (
            <li key={set}>
              <span className="grow"><strong>{set}</strong><small className="muted">{nums.length === 1 ? 'Escena' : 'Escenas'} {nums.join(', ')}</small></span>
              {canEdit ? (
                <select value={places.find(p => p.data.sets?.includes(set))?.id ?? ''} aria-label={`Locación de ${set}`}
                  onChange={e => {
                    // Un decorado va en una sola locación: se saca de las demás.
                    for (const p of places) {
                      const has = p.data.sets?.includes(set), wants = p.id === e.target.value
                      if (has !== wants) saveItem(projectId, 'location', { ...p.data, sets: wants ? [...(p.data.sets ?? []), set] : p.data.sets!.filter(s => s !== set) }, p.id)
                    }
                  }}>
                  <option value="">Falta locación</option>
                  {places.map(p => <option key={p.id} value={p.id}>{p.data.name}</option>)}
                </select>
              ) : <span className={assigned.has(set) ? '' : 'muted'}>{assigned.get(set)?.name ?? 'Falta locación'}</span>}
            </li>
          ))}
        </ul>
      </>}

      <h2>Locaciones</h2>
      {canEdit && (
        <form className="inline" onSubmit={create}>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Nombre, ej. Cine Gaumont" aria-label="Nombre de la locación" />
          <button className="primary" disabled={!name.trim()}>Nueva locación</button>
        </form>
      )}
      {places.length === 0 && <p className="muted">Todavía no hay locaciones. Sumá las que vayan scouteando, con fotos y dirección.</p>}
      <div className="places">
        {places.map(p => <PlaceCard key={p.id} projectId={projectId} item={p} canEdit={canEdit}
          open={selected === p.id} onToggle={o => setSelected(o ? p.id : null)}
          onPlace={() => { setPlacing(p.id); document.querySelector('.map')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }} />)}
      </div>
    </>
  )
}

function PlacesMap({ places, selected, onSelect, placing, onPlace }: {
  places: Item<Place>[]; selected: string | null; onSelect: (id: string) => void
  placing: string | null; onPlace: (id: string, lat: number, lng: number) => void
}) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const placingRef = useRef(placing)
  placingRef.current = placing
  const onPlaceRef = useRef(onPlace)
  onPlaceRef.current = onPlace

  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: true, attributionControl: true }).setView(BUENOS_AIRES, 11)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m)
    m.on('click', e => { if (placingRef.current) onPlaceRef.current(placingRef.current, e.latlng.lat, e.latlng.lng) })
    layer.current = L.layerGroup().addTo(m)
    map.current = m
    return () => { m.remove(); map.current = null }
  }, [])

  const pinned = places.filter(p => p.data.lat != null && p.data.lng != null)
  const key = pinned.map(p => `${p.id}:${p.data.lat}:${p.data.lng}:${p.data.name}`).join('|') + selected
  useEffect(() => {
    const g = layer.current!
    g.clearLayers()
    for (const p of pinned) {
      const on = p.id === selected
      L.circleMarker([p.data.lat!, p.data.lng!], { radius: on ? 11 : 8, weight: 3, color: '#14161a', fillColor: on ? '#f2b84b' : '#e5675c', fillOpacity: 1 })
        .bindTooltip(p.data.name, { direction: 'top', offset: [0, -8] })
        .on('click', () => onSelect(p.id)).addTo(g)
    }
  }, [key])

  // Encuadre: todas las locaciones al principio; la elegida cuando cambia.
  const framed = useRef(false)
  useEffect(() => {
    const m = map.current!
    const sel = pinned.find(p => p.id === selected)
    if (sel) m.setView([sel.data.lat!, sel.data.lng!], Math.max(m.getZoom(), 14))
    else if (!framed.current && pinned.length) m.fitBounds(L.latLngBounds(pinned.map(p => [p.data.lat!, p.data.lng!])), { padding: [40, 40], maxZoom: 15 })
    if (pinned.length) framed.current = true
  }, [selected, pinned.length])

  return <div ref={el} className={`map${placing ? ' placing' : ''}`} role="application" aria-label="Mapa de locaciones" />
}

function PlaceCard({ projectId, item, canEdit, open, onToggle, onPlace }: {
  projectId: string; item: Item<Place>; canEdit: boolean; open: boolean; onToggle: (open: boolean) => void; onPlace: () => void
}) {
  const p = item.data
  const save = (patch: Partial<Place>) => saveItem(projectId, 'location', { ...p, ...patch }, item.id)
  const [found, setFound] = useState<{ display_name: string; lat: string; lon: string }[] | null>(null)
  const [searchMsg, setSearchMsg] = useState<string | null>(null)

  // Buscador gratuito de OpenStreetMap (Nominatim): un pedido por toque, como pide su política de uso.
  async function search() {
    if (!p.address?.trim()) return setSearchMsg('Escribí una dirección primero.')
    setSearchMsg('Buscando…')
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=es&q=${encodeURIComponent(p.address)}`)
      const list = await r.json()
      setFound(list); setSearchMsg(list.length ? null : 'No se encontró. Probá con calle, número y ciudad, o ubicala tocando el mapa.')
    } catch { setSearchMsg('Sin conexión: ubicala tocando el mapa cuando vuelva internet.') }
  }

  async function addPhotos(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    const shots = []
    for (const f of files) shots.push(await photoToDataUrl(f))
    save({ photos: [...(p.photos ?? []), ...shots] })
  }

  const hasPin = p.lat != null && p.lng != null
  return (
    <details className="place" open={open} onToggle={e => { const o = (e.target as HTMLDetailsElement).open; if (o !== open) onToggle(o) }}>
      <summary>
        {p.photos?.[0] ? <img src={p.photos[0]} alt="" className="place-thumb" /> : <span className="place-thumb" aria-hidden />}
        <span className="grow"><strong>{p.name}</strong><small className="muted">{p.address || 'Sin dirección'}</small></span>
        <span className={`pin-state${hasPin ? ' on' : ''}`} title={hasPin ? 'Está en el mapa' : 'Falta ubicarla en el mapa'} />
      </summary>
      <div className="place-body">
        {(p.photos?.length ?? 0) > 0 && (
          <ul className="place-photos">
            {p.photos!.map((src, i) => (
              <li key={i}><img src={src} alt={`${p.name}, foto ${i + 1}`} loading="lazy" />
                {canEdit && <button className="wall-x" aria-label={`Quitar foto ${i + 1}`} onClick={() => save({ photos: p.photos!.filter((_, j) => j !== i) })}>×</button>}
              </li>
            ))}
          </ul>
        )}
        {canEdit ? (
          <div className="stack">
            <label>Nombre<input defaultValue={p.name} onChange={e => e.target.value.trim() && save({ name: e.target.value.trim() })} /></label>
            <label>Dirección<input defaultValue={p.address ?? ''} onChange={e => save({ address: e.target.value || undefined })} /></label>
            <div className="actions tight">
              <button onClick={search}>Buscar dirección</button>
              <button onClick={onPlace}>{hasPin ? 'Mover en el mapa' : 'Ubicar tocando el mapa'}</button>
              {hasPin && <a className="button" href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}`} target="_blank" rel="noopener noreferrer">Cómo llegar</a>}
            </div>
            {searchMsg && <p className="muted" role="status">{searchMsg}</p>}
            {found && found.length > 0 && (
              <ul className="found">
                {found.map((f, i) => <li key={i}><button onClick={() => { save({ lat: +f.lat, lng: +f.lon }); setFound(null) }}>{f.display_name}</button></li>)}
              </ul>
            )}
            <label>Contacto<input defaultValue={p.contact ?? ''} placeholder="Dueño, encargado, teléfono" onChange={e => save({ contact: e.target.value || undefined })} /></label>
            <label>Notas<textarea className="notes" defaultValue={p.notes ?? ''} rows={3} placeholder="Horarios, permisos, enchufes, baño, estacionamiento…" onChange={e => save({ notes: e.target.value || undefined })} /></label>
            <div className="actions tight">
              <label className="button">Sumar fotos<input type="file" accept="image/*" multiple hidden onChange={addPhotos} /></label>
              <button className="danger" onClick={() => confirm(`¿Borrar la locación «${p.name}»?`) && deleteItem(item.id)}>Borrar locación</button>
            </div>
          </div>
        ) : (
          <dl className="place-info">
            {p.contact && <><dt>Contacto</dt><dd>{p.contact}</dd></>}
            {p.notes && <><dt>Notas</dt><dd>{p.notes}</dd></>}
          </dl>
        )}
      </div>
    </details>
  )
}
