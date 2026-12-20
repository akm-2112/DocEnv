import { useEffect, useRef, useState } from 'react'
import { CanvasAction } from './canvas-action'
import { filters, time, timeline, type Filter, type Revision } from './revision-timeline'

const descriptions = { manual: 'Checkpoint', automatic: 'Human edit', ai: 'AI update', sync: 'Repository sync', restore: 'Restore' }
const clock = (entry: Revision) => time.format(new Date(entry.createdAt))
function authors(entries: Revision[]) {
  return [...new Set(entries.flatMap(entry => entry.source === 'automatic' ? entry.contributorNames : [entry.authorName]).filter(Boolean))].join(', ')
}

export function RevisionSidebar({ url, canEdit, selected, choose, onSessionExpired, closeSheet }: {
  url: string
  canEdit: boolean
  selected: Revision | null
  choose: (entry: Revision | null) => void
  onSessionExpired: () => void
  closeSheet: () => void
}) {
  const [entries, setEntries] = useState<Revision[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  const [cursor, setCursor] = useState('')
  const [more, setMore] = useState(false)
  const [retry, setRetry] = useState(0)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [name, setName] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const sentinel = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const request = new AbortController()
    setLoading(true)
    setFailed(false)
    setMore(false)
    async function load() {
      const response = await fetch(url + (cursor ? '?before=' + cursor : ''), { signal: request.signal })
      if (response.status === 401) return onSessionExpired()
      if (!response.ok) throw new Error()
      const page = await response.json()
      if (request.signal.aborted) return
      setEntries(previous => cursor ? previous.concat(page.revisions) : page.revisions)
      setMore(page.hasMore)
    }
    load().catch(() => { if (!request.signal.aborted) setFailed(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [url, cursor, retry, onSessionExpired])

  const next = entries.at(-1)?.revisionNumber
  useEffect(() => {
    if (!more || !next || !sentinel.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setCursor(next)
    }, { root: list.current })
    observer.observe(sentinel.current)
    return () => { observer.takeRecords(); observer.disconnect() }
  }, [more, next])

  async function save() {
    if (!name?.trim() || saving) return
    setSaving(true)
    setError('')
    try {
      const response = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim() }),
      })
      if (response.status === 401) return onSessionExpired()
      if (!response.ok) throw new Error()
      setName(null)
      setLoading(true)
      setFilter('all')
      setCursor('')
      setEntries([])
      setMore(false)
      setRetry(value => value + 1)
      list.current?.scrollTo(0, 0)
    } catch {
      setError('Couldn’t save checkpoint. Try again.')
    } finally {
      setSaving(false)
    }
  }

  function row(entry: Revision) {
    return <button type="button" className="revision-row" key={entry.id} aria-current={selected?.id === entry.id || undefined}
      onClick={() => choose(entry)}>
      {entry.source === 'manual' && <svg aria-label="Named checkpoint" role="img" width="14" height="16" viewBox="0 0 14 16">
        <path fill="currentColor" d="M2 2Q2 1 3 1H11Q12 1 12 2V15L7 11L2 15Z" />
      </svg>}
      {entry.name || descriptions[entry.source]}
      <small>{['#' + entry.revisionNumber, clock(entry), authors([entry])].filter(Boolean).join(' · ')}</small>
    </button>
  }

  const days = timeline(entries, filter)
  return <aside className="revision-sidebar" aria-label="Revision history">
    <header>
      <strong>History</strong>
      {canEdit && <CanvasAction icon="add" label="Name checkpoint" aria-expanded={name !== null}
        disabled={saving} onClick={() => { setError(''); setName(name === null ? '' : null) }} />}
      <span className="revision-mobile"><CanvasAction icon="close" label="Close timeline" onClick={closeSheet} /></span>
    </header>
    {canEdit && name !== null && <form onSubmit={event => { event.preventDefault(); void save() }}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); if (!saving) setName(null) } }}>
      <input required autoFocus aria-label="Checkpoint name" placeholder="Checkpoint name" maxLength={120}
        disabled={saving} value={name} onChange={event => setName(event.target.value)} />
      <button disabled={!name.trim() || saving}>{saving ? 'Saving…' : 'Save current version'}</button>
      {error && <small role="alert">{error}</small>}
    </form>}
    <select aria-label="Filter revisions" value={filter} onChange={event => {
      setFilter(event.target.value as Filter)
      list.current?.scrollTo(0, 0)
    }}>
      {Object.entries(filters).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <button type="button" className="revision-row" aria-current={!selected || undefined} onClick={() => choose(null)}>Current version</button>
    <div ref={list} className="revision-list">
      {days.map(({ date, runs }) => <details key={date} open={date === 'Today'}>
        <summary>{date}</summary>
        {runs.map(run => run.length === 1 ? row(run[0]) : <details key={run[0].id}>
          <summary>{clock(run.at(-1)!)} – {clock(run[0])}
            <small>{run.length} revisions {authors(run)}</small>
          </summary>
          {run.map(row)}
        </details>)}
      </details>)}
      {failed ? <button onClick={() => setRetry(value => value + 1)}>Couldn’t load history. Retry</button>
        : more && next ? <button ref={sentinel} onClick={() => setCursor(next)}>Load older revisions</button>
        : (loading || !days.length) && <p role="status">{loading ? 'Loading history…' : entries.length ? 'No matching revisions' : 'No revisions yet'}</p>}
    </div>
  </aside>
}
