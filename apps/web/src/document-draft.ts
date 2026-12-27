import { createContext } from 'react'
import type { DrawingDiagram, MermaidDiagram } from './document-diagram-links'

export type TitleDraft = { value: string; previousTitle: string }
export type MermaidDraft = MermaidDiagram & { id?: string; original?: MermaidDiagram }
export type DrawingDraft = { id?: string; original?: DrawingDiagram; imported?: boolean; resume?: DrawingDiagram }
export type BodyDraft = { generation: string; snapshot: Uint8Array; update?: Uint8Array; local: boolean }

type Recovery = {
  body: BodyDraft
  title?: TitleDraft
  mermaid?: MermaidDraft
  drawing?: DrawingDraft
}

export type DraftScope = { userId: string; url: string; visualsOnly: boolean }

// Only materialize a full Yjs snapshot when the session actually expires.
export class DraftCapture {
  readonly scope: DraftScope
  recovery?: Recovery
  constructor(scope: DraftScope, recovery?: Recovery) {
    this.scope = scope
    this.recovery = recovery
  }
  title?: TitleDraft
  mermaid?: MermaidDraft
  drawing?: DrawingDraft
  readDrawing?: () => DrawingDiagram | undefined
  hasPendingBody?: () => boolean
  readBody?: (includeClean: boolean) => BodyDraft | undefined

  capture(): Recovery | undefined {
    const resume = this.readDrawing?.()
    const drawing = this.drawing && (resume || this.drawing.imported || this.drawing.resume)
      ? { ...this.drawing, resume: resume ?? this.drawing.resume } : undefined
    const body = this.readBody?.(Boolean(this.title || this.mermaid || drawing))
    if (!body) return this.recovery
    return { body, title: this.title, mermaid: this.mermaid, drawing }
  }
}

// One tab, one open document. No browser storage, credentials or application-wide singleton.
export class TabDrafts {
  active?: DraftCapture
  private saved?: { scope: DraftScope; draft: Recovery }

  expire() {
    if (!this.active) return
    const draft = this.active.capture()
    this.saved = draft && { scope: this.active.scope, draft }
    this.active = undefined
  }

  pendingFor(userId: string, url: string) {
    return this.saved?.scope.userId === userId && this.saved.scope.url === url
  }

  find(scope: DraftScope, canEdit: boolean) {
    const saved = this.saved
    if (canEdit && saved && saved.scope.userId === scope.userId && saved.scope.url === scope.url &&
        saved.scope.visualsOnly === scope.visualsOnly) return saved.draft
  }

  clear() {
    this.active = undefined
    this.saved = undefined
  }

  get pending() { return Boolean(this.saved) }
}

export const Drafts = createContext<TabDrafts | null>(null)
export const ActiveDraft = createContext<DraftCapture | null>(null)
