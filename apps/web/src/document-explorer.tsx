import './document-explorer.css'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { CanvasAction } from './canvas-action'
import { phoneEditorQuery } from './document-motion'
import { exploreDocuments, sorts, type ExplorerDocument, type ExplorerFrame, type Sort } from './explorer'

type Preferences = { open: boolean; width: number; grouped: boolean; sort: Sort; collapsed: string[] }
const initial: Preferences = { open: false, width: 260, grouped: true, sort: 'name', collapsed: [] }
const limitWidth = (width: number) => Math.round(Math.max(200, Math.min(420, width)))

// Personal choices for one project. Both copies of the list share them.
export function useExplorer(key: string) {
  const [filter, setFilter] = useState('')
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [phone, setPhone] = useState(() => matchMedia(phoneEditorQuery).matches)
  const [preferences, setPreferences] = useState<Preferences>(() => {
    try {
      const saved: Partial<Preferences> = JSON.parse(localStorage.getItem(key) ?? '{}')
      return {
        open: saved.open === true, width: limitWidth(Number(saved.width) || initial.width), grouped: saved.grouped !== false,
        sort: saved.sort && saved.sort in sorts ? saved.sort : 'name',
        collapsed: Array.isArray(saved.collapsed) ? saved.collapsed.filter(id => typeof id === 'string') : [],
      }
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(preferences)) } catch { /* Keep the in-memory choice. */ }
  }, [key, preferences])
  useEffect(() => {
    const query = matchMedia(phoneEditorQuery)
    const update = () => setPhone(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  const set = (patch: Partial<Preferences>) => setPreferences(current => ({ ...current, ...patch }))
  return { ...preferences, set, filter, setFilter, phone, open: phone ? phoneOpen : preferences.open,
    setOpen: (open: boolean) => phone ? setPhoneOpen(open) : set({ open }) }
}
export type Explorer = ReturnType<typeof useExplorer>

export function DocumentExplorer({ explorer, documents, frames, activeId, hoveredId, onHover, onOpen, onLocate }: {
  explorer: Explorer
  documents: ExplorerDocument[]
  frames: ExplorerFrame[]
  activeId: string | null
  hoveredId: string | null
  onHover: (id: string | null) => void
  onOpen: (id: string) => void
  onLocate: (id: string) => void
}) {
  const { filter, setFilter, grouped, sort, collapsed, set } = explorer
  const found = exploreDocuments(documents, frames, { filter, sort, grouped })
  const total = found.documents.length + found.groups.length

  function entries(items: ExplorerDocument[]) {
    return items.map(({ id, title }) => <li key={id} className="explorer-entry" data-active={id === activeId || undefined}
      data-hovered={id === hoveredId || undefined} onPointerEnter={() => onHover(id)} onPointerLeave={() => onHover(null)}>
      <button type="button" className="explorer-name" aria-current={id === activeId || undefined} title={title} onClick={() => onOpen(id)}>{title}</button>
      <CanvasAction icon="locate" label={`Show ${title} on canvas`} onClick={() => onLocate(id)} />
    </li>)
  }

  return <section className="document-explorer" aria-label="Project documents">
    <div className="explorer-controls">
      <input type="search" aria-label="Filter documents and frames" placeholder="Filter" value={filter} onChange={event => setFilter(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Escape' || !filter) return
          event.stopPropagation()
          setFilter('')
        }} />
      <CanvasAction icon="frame" label="Group by frame" aria-pressed={grouped} onClick={() => set({ grouped: !grouped })} />
      <select aria-label="Sort documents" value={sort} onChange={event => set({ sort: event.target.value as Sort })}>
        {Object.entries(sorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
    {!total && <p role="status">{documents.length ? 'No matching documents.' : 'No documents yet.'}</p>}
    <ul className="explorer-list">
      {found.groups.map(group => {
        const open = !!filter.trim() || !collapsed.includes(group.id)
        return <li key={group.id}>
          <div className="explorer-group" data-hovered={group.id === hoveredId || undefined}
            onPointerEnter={() => onHover(group.id)} onPointerLeave={() => onHover(null)}>
            <CanvasAction icon="chevron" label={`${open ? 'Collapse' : 'Expand'} ${group.label}`} aria-expanded={open}
              onClick={() => set({ collapsed: open ? [...collapsed, group.id] : collapsed.filter(id => id !== group.id) })} />
            <button type="button" className="explorer-name" title={`Show ${group.label} on canvas`} onClick={() => onLocate(group.id)}>{group.label}</button>
            <small>{group.documents.length}</small>
          </div>
          {open && <ul>{entries(group.documents)}</ul>}
        </li>
      })}
      {entries(found.documents)}
    </ul>
  </section>
}

export function ExplorerPanel({ explorer, children }: { explorer: Explorer; children: ReactNode }) {
  const { open, width, set, setOpen } = explorer
  const drag = useRef<{ x: number; width: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  function toggle(next: boolean) {
    setOpen(next)
    requestAnimationFrame(() => (next ? panel.current?.querySelector<HTMLElement>('header button') : trigger.current)?.focus({ preventScroll: true }))
  }

  return <>
    <aside ref={panel} className="explorer-panel" data-open={open} data-dragging={dragging || undefined} inert={!open}
      style={{ '--explorer-width': width + 'px' } as CSSProperties}>
      <header>
        <CanvasAction icon="outline" label="Hide documents" aria-expanded={open} onClick={() => toggle(false)} />
        <h2>Documents</h2>
      </header>
      {children}
      <div className="explorer-divider" role="separator" tabIndex={0} aria-label="Resize documents" aria-orientation="vertical"
        aria-valuemin={200} aria-valuemax={420} aria-valuenow={width}
        onPointerDown={event => {
          if (event.button !== 0) return
          drag.current = { x: event.clientX, width }
          setDragging(true)
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          if (drag.current) set({ width: limitWidth(drag.current.width + event.clientX - drag.current.x) })
        }}
        onLostPointerCapture={() => { drag.current = null; setDragging(false) }}
        onDoubleClick={() => set({ width: initial.width })}
        onKeyDown={event => {
          const next = { ArrowLeft: width - 10, ArrowRight: width + 10, Home: 200, End: 420 }[event.key]
          if (next === undefined) return
          event.preventDefault()
          set({ width: limitWidth(next) })
        }} />
    </aside>
    {!open && <div className="explorer-toggle">
      <CanvasAction ref={trigger} icon="outline" label="Show documents" aria-expanded={false} onClick={() => toggle(true)} />
    </div>}
  </>
}
