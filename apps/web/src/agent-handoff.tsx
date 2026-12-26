import type { Editor } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'
import { CanvasAction } from './canvas-action'
import './agent-handoff.css'
import { handoff, selectedText, type Passage, type Selection } from './handoff'

export function AgentHandoff({ editor, title, url, saved }: {
  editor: Editor; title: string; url: string; saved: boolean
}) {
  const [selection, setSelection] = useState<Selection>()
  return <>
    <CanvasAction icon="send" label="Send to Agent" aria-haspopup="dialog" disabled={!saved}
      onMouseDown={event => event.preventDefault()} onClick={() => setSelection(selectedText(editor))} />
    {selection && <HandoffDialog selection={selection} title={title} url={url} onClose={() => setSelection(undefined)} />}
  </>
}

function HandoffDialog({ selection, title, url, onClose }: {
  selection: Selection; title: string; url: string; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [passage, setPassage] = useState<Passage>()
  const [task, setTask] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const storageKey = 'docenv.codex.path.' + url.split('/documents/')[0]
  const [path, setPath] = useState(() => {
    try { return localStorage.getItem(storageKey) ?? '' } catch { return '' }
  })
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.querySelector('textarea')?.focus()
    return () => el.close()
  }, [])

  useEffect(() => {
    const { from, to, text } = selection
    if (!text.trim()) return setError('Select some text or place the cursor in a paragraph first.')
    if (to - from > 16000) return setError('Select a shorter passage of up to 16,000 characters.')
    const controller = new AbortController()
    async function load() {
      const response = await fetch(url + '/passage?from=' + from + '&to=' + to, { signal: controller.signal })
      if (response.status === 403) return setError('Agent handoff is unavailable. Check the project AI policy and your access.')
      if (!response.ok) throw new Error()
      const data: Passage = await response.json()
      if (data.text !== text || data.from !== from || data.to !== to) throw new Error()
      setPassage(data)
    }
    load().catch(() => {
      if (!controller.signal.aborted) setError('Couldn’t verify the saved passage. Check your access and select the text again.')
    })
    return () => controller.abort()
  }, [selection, url])

  const folder = path.trim()
  const validPath = !folder || /^(\/|[a-z]:[\\/])/i.test(folder)
  const secret = /docenv_pat_[A-Za-z0-9_-]{43}/.test(task)
  const ready = !!passage && !!task.trim() && !secret
  const draft = ready ? handoff(location.origin, passage, task, folder) : null

  function open() {
    if (!draft || !validPath) return
    try { localStorage.setItem(storageKey, folder) } catch { /* Optional browser preference. */ }
    window.location.href = draft.link
    setFeedback('Review and send in Codex. If it didn’t open, use Copy handoff.')
  }

  return <dialog className="workspace-dialog agent-handoff" ref={dialog} aria-labelledby="handoff-title"
    onKeyDown={event => event.stopPropagation()} onCancel={onClose}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div>
      <header className="workspace-dialog-heading">
        <h2 id="handoff-title">Send to Agent</h2>
        <CanvasAction icon="close" label="Close handoff" onClick={onClose} />
      </header>
      <div className="handoff-source">
        <strong>{title}</strong>
        {selection.text.trim() && <blockquote>{selection.text}</blockquote>}
      </div>
      {error ? <p role="alert">{error}</p> : <>
        <label>Task for Codex
          <textarea rows={3} maxLength={2000} placeholder="What should Codex do with this passage?"
            value={task} onChange={event => { setTask(event.target.value); setFeedback('') }} />
        </label>
        <details>
          <summary>Local repository {folder ? '· ' + folder : '(optional)'}</summary>
          <label>Absolute folder path
            <input value={path} placeholder="/Users/me/projects/booking"
              onChange={event => { setPath(event.target.value); setFeedback('') }} />
          </label>
          <small>Remembered in this browser for this project when you open Codex.</small>
        </details>
        <p role="status">{feedback || (!passage ? 'Checking saved passage…' :
          'Review before sending in Codex. The draft includes your task and a reference. DocEnv MCP retrieves the selected text.')}</p>
        {secret && <p role="alert">Remove the DocEnv token from your task.</p>}
        {!validPath && <p role="alert">Enter an absolute path or leave the folder empty.</p>}
        <footer>
          <button type="button" disabled={!ready} onClick={async () => {
            if (!draft) return
            try { await navigator.clipboard.writeText(draft.prompt); setFeedback('Copied. Paste into Codex in the matching repository.') }
            catch { setFeedback('Clipboard unavailable. Allow clipboard access or open Codex.') }
          }}>Copy handoff</button>
          <button className="primary-action" type="button" disabled={!ready || !validPath} onClick={open}>Open in Codex</button>
        </footer>
      </>}
    </div>
  </dialog>
}
