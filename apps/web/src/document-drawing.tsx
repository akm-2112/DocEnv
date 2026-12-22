import { ActiveDraft } from './document-draft'
import { DiagramPreview } from './diagram-preview'
import { Excalidraw, exportToSvg, getSceneVersion, MainMenu, restoreElements } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import '@excalidraw/excalidraw/index.css'
import { useContext, useLayoutEffect, useEffect, useRef, useState } from 'react'
import type { DrawingDiagram } from './document-diagram-links'

const drawingTypes = new Set(['rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'freedraw', 'text', 'frame'])

function sceneElements(scene: string): readonly ExcalidrawElement[] {
  return JSON.parse(scene)
}

function serializeDrawing(elements: readonly ExcalidrawElement[]) {
  if (!elements.length) throw new Error('The drawing needs at least one visible shape, stroke, or text element.')
  if (elements.some(element => !drawingTypes.has(element.type))) {
    throw new Error('This drawing contains images, embeds, or other unsupported elements.')
  }
  if (elements.some(({ x, y, width, height }) =>
    ![x, y, width, height].every(Number.isFinite) || Math.abs(x) > 100_000 || Math.abs(y) > 100_000 ||
    width < 0 || height < 0 || width > 100_000 || height > 100_000)) {
    throw new Error('The drawing has invalid or oversized shapes.')
  }
  const scene = JSON.stringify(elements.map(element => ({ ...element, link: null, customData: undefined })))
  if (elements.length > 250 || scene.length > 128_000) {
    throw new Error('This drawing is too large. Remove a few shapes or strokes and try again.')
  }
  return scene
}

export async function importDrawing(file: File): Promise<DrawingDiagram> {
  if (file.size > 1024 * 1024) throw new Error('Choose an .excalidraw file smaller than 1 MB.')
  let elements: readonly ExcalidrawElement[]
  try {
    const scene = JSON.parse(await file.text())
    if (scene?.type !== 'excalidraw' || !Array.isArray(scene.elements) ||
      scene.elements.some((element: unknown) => !element || typeof element !== 'object' ||
        !('id' in element) || typeof element.id !== 'string' || element.id.length < 1 || element.id.length > 120 ||
        !('type' in element) || typeof element.type !== 'string')) {
      throw new Error()
    }
    elements = scene.elements.filter((element: ExcalidrawElement) => !element.isDeleted)
  } catch {
    throw new Error('This file is not a valid Excalidraw drawing.')
  }
  // Check unsupported elements before restore, which can drop shapes it cannot migrate.
  if (elements.some(element => !drawingTypes.has(element.type))) {
    throw new Error('This file contains images, embeds, or other unsupported elements.')
  }
  if (elements.length > 250) throw new Error('Choose a drawing with no more than 250 elements.')
  let restored: readonly ExcalidrawElement[]
  try {
    restored = restoreElements(elements, null, { repairBindings: true })
  } catch {
    throw new Error('Couldn’t restore the elements in this Excalidraw file.')
  }
  const title = file.name.replace(/\.excalidraw$/i, '').replace(/[\u0000\uD800-\uDFFF]/gu, '')
    .trim().slice(0, 120).replace(/[\uD800-\uDBFF]$/, '') || 'Imported drawing'
  return { type: 'excalidraw', title, scene: serializeDrawing(restored) }
}

export function downloadDrawing(title: string, elements: readonly ExcalidrawElement[]) {
  const data = JSON.stringify({ type: 'excalidraw', version: 2, elements, files: {} })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
  link.download = (title.trim().replace(/[^\p{L}\p{N} _-]/gu, '-') || 'Local drawing') + '.excalidraw'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function DrawingEditor({ local, original, imported = false, onSave, onCancel, onDirtyChange }: {
  local?: boolean
  original?: DrawingDiagram
  imported?: boolean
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
  const capture = useContext(ActiveDraft)
  useLayoutEffect(() => {
    if (!capture) return
    capture.readDrawing = () => {
      if (!api.current || !(changed || imported || title !== (original?.title ?? ''))) return
      return { type: 'excalidraw', title, scene: JSON.stringify(api.current.getSceneElements()) }
    }
    return () => { capture.readDrawing = undefined }
  }, [capture, changed, imported, original, title])
  const appearance = document.documentElement.dataset.appearance
  const dark = appearance === 'dark' || (appearance !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)

  useEffect(() => {
    onDirtyChange(imported || changed || title !== (original?.title ?? ''))
  }, [imported, changed, title, original, onDirtyChange])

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
    try {
      const scene = serializeDrawing(elements)
      setError(onSave({ type: 'excalidraw', title: name, scene }) ?? '')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Couldn’t save this drawing.')
    }
  }

  return (
    <section className="document-drawing-editor" aria-label="Drawing editor" onKeyDown={event => {
      if (event.key === 'Escape') event.stopPropagation()
    }}>
      <div className="document-drawing-actions">
        <input aria-label="Drawing title" placeholder="Drawing title" value={title} maxLength={120}
          onChange={event => setTitle(event.target.value)} />
        {local ? <button type="button" disabled={!ready} onClick={() => {
          if (api.current) downloadDrawing(title, api.current.getSceneElements())
        }}>Download drawing</button> : <button type="button" disabled={!ready} onClick={save}>Save drawing</button>}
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
        const svg = await exportToSvg({
          elements: sceneElements(scene),
          files: {},
          appState: { exportBackground: true, viewBackgroundColor: '#ffffff' },
        })
        if (!active) return
        url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }))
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
  return <DiagramPreview url={result.url!} title={title} />
}
