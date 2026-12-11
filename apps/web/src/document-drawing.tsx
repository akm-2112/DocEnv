import { Excalidraw, exportToBlob, getSceneVersion, MainMenu } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import '@excalidraw/excalidraw/index.css'
import { useEffect, useRef, useState } from 'react'
import type { DrawingDiagram } from './document-diagram-links'

const drawingTypes = new Set(['rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'freedraw', 'text', 'frame'])

function sceneElements(scene: string): readonly ExcalidrawElement[] {
  return JSON.parse(scene)
}

export function DrawingEditor({ original, onSave, onCancel, onDirtyChange }: {
  original?: DrawingDiagram
  onSave: (diagram: DrawingDiagram) => string | undefined
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
}) {
  const [title, setTitle] = useState(original?.title ?? '')
  const [initial] = useState(() => original ? sceneElements(original.scene) : [])
  const version = getSceneVersion(initial)
  const [changed, setChanged] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const api = useRef<ExcalidrawImperativeAPI>(null)
  const appearance = document.documentElement.dataset.appearance
  const dark = appearance === 'dark' || (appearance !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)

  useEffect(() => {
    onDirtyChange(changed || title !== (original?.title ?? ''))
  }, [changed, title, original, onDirtyChange])

  function save() {
    if (!api.current) return
    const name = title.trim()
    const elements = api.current.getSceneElements()
    if (!name || !elements.length) {
      setError('Enter a title and draw something before saving.')
      return
    }
    if (/[\u0000\uD800-\uDFFF]/u.test(name)) {
      setError('The title contains unsupported characters.')
      return
    }
    if (elements.some(element => !drawingTypes.has(element.type))) {
      setError('Remove images or embeds before saving this drawing.')
      return
    }
    if (elements.some(element => Math.abs(element.x) > 100_000 || Math.abs(element.y) > 100_000 ||
      element.width > 100_000 || element.height > 100_000)) {
      setError('Move distant shapes closer together or reduce their size.')
      return
    }
    const scene = JSON.stringify(elements.map(element => ({ ...element, link: null, customData: undefined })))
    if (elements.length > 250 || scene.length > 128_000) {
      setError('This drawing is too large. Remove a few shapes or strokes and try again.')
      return
    }
    const message = onSave({ type: 'excalidraw', title: name, scene })
    if (message) setError(message)
  }

  return (
    <section className="document-drawing-editor" aria-label="Drawing editor" onKeyDown={event => {
      if (event.key === 'Escape') event.stopPropagation()
    }}>
      <div className="document-drawing-actions">
        <input aria-label="Drawing title" placeholder="Drawing title" value={title} maxLength={120}
          onChange={event => setTitle(event.target.value)} />
        <button type="button" disabled={!ready} onClick={save}>Save drawing</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
      {error && <p className="document-diagram-error" role="alert">{error}</p>}
      <div className="document-drawing-surface">
        <Excalidraw theme={dark ? 'dark' : 'light'} initialData={() => ({ elements: initial, scrollToContent: true })}
          excalidrawAPI={(value) => { api.current = value; setReady(true) }}
          onChange={(elements, appState) => {
            if (!appState.isLoading) setChanged(getSceneVersion(elements) !== version)
          }}
          UIOptions={{ tools: { image: false }, canvasActions: { export: false, loadScene: false, saveToActiveFile: false,
            saveAsImage: false, toggleTheme: false, changeViewBackgroundColor: false } }}
          onLinkOpen={(_, event) => event.preventDefault()} validateEmbeddable={false}>
          <MainMenu />
        </Excalidraw>
      </div>
    </section>
  )
}

export function DrawingPreview({ scene, title }: { scene: string; title: string }) {
  const [result, setResult] = useState<{ scene: string; url?: string }>()
  useEffect(() => {
    let active = true
    let url: string | undefined
    async function render() {
      try {
        const blob = await exportToBlob({
          elements: sceneElements(scene),
          files: {},
          appState: { exportBackground: true, viewBackgroundColor: '#ffffff' },
          maxWidthOrHeight: 900,
        })
        if (!active) return
        url = URL.createObjectURL(blob)
        setResult({ scene, url })
      } catch {
        if (active) setResult({ scene })
      }
    }
    void render()
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [scene])
  if (result?.scene !== scene) return <p role="status">Rendering drawing…</p>
  if (!result.url) return <p role="status">Couldn’t display this drawing.</p>
  return <img src={result.url} alt={title} className="document-mermaid-preview" />
}
