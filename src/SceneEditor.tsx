import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { addScene, db, deleteScene, liveScenes, saveSceneBlocks } from './db'
import { lockScene, unlockScene } from './sync'
import {
  NEXT_TYPE, TAB_ORDER, TYPE_LABEL, looksLikeHeading, looksLikeTransition, splitScenes,
  type Block, type BlockType,
} from './screenplay'

const TYPES = Object.keys(TYPE_LABEL) as BlockType[]
const UPPER: BlockType[] = ['heading', 'character', 'transition']
// En pantalla las mayúsculas las pone el CSS (así el cursor no salta); se guardan ya en mayúsculas.
const normalize = (bs: Block[]) => bs.map(b => UPPER.includes(b.type) ? { ...b, text: b.text.toUpperCase() } : b)
const PLACEHOLDER: Partial<Record<BlockType, string>> = { heading: 'INT. LUGAR - DÍA', character: 'PERSONAJE' }

// Si al editar quedaron varios encabezados, cada uno pasa a ser su propia escena.
async function splitOff(projectId: string, sceneId: string, blocks: Block[]) {
  const [first, ...rest] = splitScenes(blocks)
  if (!rest.length) return
  await saveSceneBlocks(sceneId, normalize(first))
  let pos = (await db.scenes.get(sceneId))!.pos
  for (const bs of rest) {
    const id = await addScene(projectId, normalize(bs), pos)
    pos = (await db.scenes.get(id))!.pos
  }
}

// Bloqueo: se pide al entrar y se renueva cada 2 min (vence a los 5 en el servidor).
// Lo usan el editor y el desglose: los dos guardan la escena entera, así que no pueden pisarse.
// shortcut: si el dispositivo duerme más de 5 min otro puede tomar la escena y gana el último que guarde; si molesta, avisar al recuperar el bloqueo.
export function useSceneLock(sceneId: string, enabled: boolean, setLock: (ok: boolean) => void) {
  useEffect(() => {
    if (!enabled) return
    let alive = true
    const take = () => lockScene(sceneId).then(ok => { if (alive) setLock(ok) })
    take()
    const t = setInterval(take, 2 * 60_000)
    return () => { alive = false; clearInterval(t); unlockScene(sceneId) }
  }, [sceneId, enabled])
}

export function SceneEditor({ projectId, sceneId }: { projectId: string; sceneId: string; userId?: string }) {
  const scene = useLiveQuery(() => db.scenes.get(sceneId).then(s => s ?? null), [sceneId])
  const scenes = useLiveQuery(() => liveScenes(projectId), [projectId])
  const role = useLiveQuery(() => db.projects.get(projectId).then(p => p?.role ?? null), [projectId])
  const [lock, setLock] = useState<boolean | null>(null)
  const [draft, setDraft] = useState<Block[] | null>(null)
  const [focus, setFocus] = useState(0)
  const refs = useRef<(HTMLTextAreaElement | null)[]>([])
  const caret = useRef<{ i: number; pos: number } | null>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const discarded = useRef(false)

  const canEditRole = role === 'owner' || role === 'editor'
  const editing = canEditRole && lock === true && !!scene && !scene.deleted
  const stored = scene?.blocks.length ? scene.blocks : [{ type: 'heading', text: '' } as Block]
  // Mientras tenemos el bloqueo nadie más cambia la escena, así que el borrador local manda.
  const blocks = (editing && draft) || stored

  useSceneLock(sceneId, canEditRole, setLock)

  useEffect(() => () => {
    if (!discarded.current && draftRef.current) splitOff(projectId, sceneId, draftRef.current)
  }, [projectId, sceneId])

  // Escena nueva: cursor directo en el encabezado.
  useEffect(() => {
    if (editing && blocks.length === 1 && !blocks[0].text) refs.current[0]?.focus()
  }, [editing])

  useLayoutEffect(() => {
    // Alto automático: primero todos en auto y después se lee, para no forzar un layout por bloque.
    const els = refs.current.filter((el): el is HTMLTextAreaElement => !!el)
    els.forEach(el => { el.style.height = 'auto' })
    els.map(el => el.scrollHeight).forEach((h, i) => { els[i].style.height = h + 'px' })
    const c = caret.current
    if (c) {
      caret.current = null
      const el = refs.current[c.i]
      el?.focus()
      el?.setSelectionRange(c.pos, c.pos)
    }
  })

  if (scene === undefined || scenes === undefined || role === undefined) return null
  if (!scene || scene.deleted) return (
    <section className="page"><p>Esta escena fue borrada. <a href={`#/p/${projectId}/escenas`}>Volver a las escenas</a></p></section>
  )

  function commit(next: Block[], caretAt?: { i: number; pos: number }) {
    if (caretAt) caret.current = caretAt
    setDraft(next)
    saveSceneBlocks(sceneId, normalize(next)) // se guarda en cada tecla: no hay nada que perder si se cierra la app
  }

  function change(i: number, text: string) {
    const b = blocks[i]
    let type = b.type
    if (type === 'action' && looksLikeHeading(text)) type = 'heading'
    else if (type === 'action' && looksLikeTransition(text)) type = 'transition'
    else if (type === 'dialogue' && b.text === '' && text.startsWith('(')) type = 'parenthetical'
    commit(blocks.map((x, j) => j === i ? { type, text } : x))
  }

  function setType(i: number, type: BlockType) {
    commit(blocks.map((x, j) => j === i ? { ...x, type } : x), { i, pos: refs.current[i]?.selectionStart ?? 0 })
  }

  function keyDown(i: number, e: KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget
    const b = blocks[i]
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      const before = b.text.slice(0, el.selectionStart), after = b.text.slice(el.selectionEnd)
      commit([...blocks.slice(0, i), { ...b, text: before }, { type: NEXT_TYPE[b.type], text: after }, ...blocks.slice(i + 1)], { i: i + 1, pos: 0 })
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const n = TAB_ORDER.length
      setType(i, TAB_ORDER[(TAB_ORDER.indexOf(b.type) + (e.shiftKey ? -1 : 1) + n) % n])
    } else if (e.key === 'Backspace' && i > 0 && el.selectionStart === 0 && el.selectionEnd === 0) {
      e.preventDefault()
      const prev = blocks[i - 1]
      commit([...blocks.slice(0, i - 1), { ...prev, text: prev.text + b.text }, ...blocks.slice(i + 1)], { i: i - 1, pos: prev.text.length })
    }
  }

  async function newAfter() {
    const id = await addScene(projectId, [{ type: 'heading', text: '' }], scene!.pos)
    location.hash = `#/p/${projectId}/s/${id}`
  }

  async function remove() {
    if (!confirm('¿Borrar esta escena?')) return
    discarded.current = true
    await deleteScene(sceneId)
    location.hash = `#/p/${projectId}/escenas`
  }

  const idx = scenes.findIndex(s => s.id === sceneId)
  const prev = scenes[idx - 1], next = scenes[idx + 1]
  const notice = !canEditRole ? 'Solo lectura: tu rol en este proyecto no permite editar.'
    : lock === false ? 'Otra persona está editando esta escena. Se habilita sola cuando termine.'
    : lock === null ? 'Abriendo…' : null

  return (
    <section className="page editor">
      <nav className="scene-nav">
        <a href={`#/p/${projectId}/escenas`}>Escenas</a>
        {prev ? <a href={`#/p/${projectId}/s/${prev.id}`} aria-label="Escena anterior">‹</a> : <span />}
        <strong>Escena {idx + 1} de {scenes.length}</strong>
        {next ? <a href={`#/p/${projectId}/s/${next.id}`} aria-label="Escena siguiente">›</a> : <span />}
      </nav>
      {notice && <p className="muted" role="status">{notice}</p>}

      <div className="script">
        {blocks.map((b, i) => (
          <textarea
            key={i}
            ref={el => { refs.current[i] = el }}
            className={`block b-${b.type}`}
            rows={1}
            value={b.text}
            readOnly={!editing}
            placeholder={editing ? PLACEHOLDER[b.type] ?? TYPE_LABEL[b.type] : undefined}
            aria-label={TYPE_LABEL[b.type]}
            onFocus={() => setFocus(i)}
            onChange={e => change(i, e.target.value)}
            onKeyDown={e => editing && keyDown(i, e)}
          />
        ))}
      </div>

      {editing && <>
        <div className="toolbar" role="toolbar" aria-label="Tipo de bloque (en teclado: Tab)">
          {TYPES.map(t => (
            <button key={t} aria-pressed={blocks[focus]?.type === t}
              onMouseDown={e => e.preventDefault() /* que el foco quede en el texto */}
              onClick={() => setType(Math.min(focus, blocks.length - 1), t)}>
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
        <div className="actions">
          <button onClick={newAfter}>Nueva escena después</button>
          <button className="danger" onClick={remove}>Borrar escena</button>
        </div>
      </>}
    </section>
  )
}
