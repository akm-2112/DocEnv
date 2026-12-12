import { useEffect, useRef, useState } from 'react'
import { CanvasAction } from './canvas-action'

type Matches = { results: { id: string; title: string; snippet: string | null }[]; hasMore: boolean }

export function DocumentSearch({ documents, projectUrl, onOpen, onSessionExpired }: {
  documents: { id: string; title: string }[]
  projectUrl: string
  onOpen: (id: string) => void
  onSessionExpired: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<Matches | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  function show() {
    dialog.current?.showModal()
    input.current?.focus()
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || event.isComposing) return
      event.preventDefault()
      show()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])

  useEffect(() => {
    if (!query) return
    const controller = new AbortController()
    async function search() {
      try {
        const response = await fetch(projectUrl + '/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query }),
          signal: controller.signal,
        })
        if (response.status === 401) return onSessionExpired()
        if (!response.ok) throw new Error('Search failed')
        const data: Matches = await response.json()
        if (!controller.signal.aborted) setMatches(data)
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }
    const timer = window.setTimeout(search, 200)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [projectUrl, query, attempt, onSessionExpired])

  function update(value: string) {
    const term = value.trim()
    if (term === query) return
    setQuery(term)
    setMatches(null)
    setError(false)
  }

  function choose(id: string) {
    dialog.current?.close()
    onOpen(id)
  }

  const results = query ? matches?.results ?? [] :
    documents.slice(0, 5).map(({ id, title }) => ({ id, title, snippet: null }))

  return <>
    <CanvasAction icon="search" label="Search documents" aria-keyshortcuts="Meta+K Control+K" onClick={show} />
    <dialog ref={dialog} className="workspace-dialog document-search" aria-label="Search documents"
      onClick={event => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
      onClose={() => {
        if (input.current) input.current.value = ''
        update('')
      }} onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Escape') {
          event.preventDefault()
          event.currentTarget.close()
          return
        }
        if (event.key === 'Enter' && event.target === input.current && results.length) {
          choose(results[0].id)
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        const items = [...event.currentTarget.querySelectorAll<HTMLElement>('input, li button')]
        const index = items.indexOf(event.target as HTMLElement)
        if (index < 0) return
        event.preventDefault()
        items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus()
      }}>
      <header>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <circle cx="10" cy="10" r="7" />
          <path d="m15 15 6 6" />
        </svg>
        <input ref={input} type="search" placeholder="Search this project" maxLength={120}
          aria-label="Search titles and text" onChange={event => update(event.target.value)} />
        <CanvasAction icon="close" label="Close search" onClick={() => dialog.current?.close()} />
      </header>
      <div className="search-results">
        {error ? <p role="alert">Search failed. <button type="button" onClick={() => {
          setError(false)
          setAttempt(current => current + 1)
        }}>Try again</button></p> : <p role="status">
          {!query ? (documents.length ? 'Project documents' : 'No documents yet.') :
            !matches ? 'Searching…' : !matches.results.length ? 'No matching documents.' :
            matches.hasMore ? 'Showing the first 50 matches. Refine your search for more.' :
            matches.results.length === 1 ? '1 document' : matches.results.length + ' documents'}
        </p>}
        {!!results.length && <ul>
          {results.map(result => <li key={result.id}>
            <button type="button" onClick={() => choose(result.id)}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                <path d="M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h4" />
              </svg>
              <strong>{result.title}</strong>
              {result.snippet && <span>{result.snippet}</span>}
            </button>
          </li>)}
        </ul>}
      </div>
    </dialog>
  </>
}
