import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'

type Line = { id: string; x: number; gutter: number; y: number; endX: number; endY: number }

// Keep bends in the gutter so lines never cut across adjacent paragraphs.
export function DiagramConnections({ card, links }: { card: HTMLElement | undefined; links: { id: string }[] }) {
  const body = card?.closest<HTMLElement>('.canvas-document-body')
  const [lines, setLines] = useState<Line[]>([])

  useLayoutEffect(() => {
    if (!card) return
    const list = card.closest('.document-diagram-list')
    const page = body?.querySelector('.canvas-document-page')
    const text = page?.querySelector('.rich-document')
    if (!body || !page || !text || !list) return

    const measure = () => {
      const origin = body.getBoundingClientRect()
      const bounds = list.getBoundingClientRect()
      const rect = card.getBoundingClientRect()
      const top = Math.max(bounds.top, rect.top)
      const bottom = Math.min(bounds.bottom, rect.bottom)
      if (!page.clientWidth || top >= bottom) return setLines([])
      const gutter = text.getBoundingClientRect().right - origin.left - 6
      const endX = rect.left - origin.left
      const endY = (top + bottom) / 2 - origin.top
      const toolbar = page.querySelector('.document-toolbar')?.getBoundingClientRect()
      const visibleTop = (toolbar?.bottom ?? origin.top) + 4
      const next = new Map<string, Line>()
      for (const span of text.querySelectorAll<HTMLElement>('.diagram-related')) {
        const id = span.dataset.linkId
        if (!id || next.has(id)) continue
        const fragment = [...span.getClientRects()].find(r => r.top >= visibleTop && r.bottom <= origin.bottom)
        if (!fragment) continue
        let x = gutter
        let y = fragment.top + fragment.height / 2 - origin.top
        // A paragraph-ending marker has clear space to its right. Mid-sentence links
        // and table cells use the page margin instead.
        const marker = span.nextElementSibling
        if (marker?.matches('.document-diagram-marker') && (!marker.nextSibling || marker.nextSibling instanceof HTMLBRElement) && !marker.closest('table')) {
          const box = marker.getBoundingClientRect()
          if (box.top >= visibleTop && box.bottom <= origin.bottom) {
            x = Math.min(gutter, box.right - origin.left + 8)
            y = box.top + box.height / 2 - origin.top
          }
        }
        next.set(id, { id, x, gutter, y, endX, endY })
      }
      setLines([...next.values()])
    }

    measure()
    const resize = new ResizeObserver(measure)
    for (const element of [card, list, page, text]) resize.observe(element)
    body.addEventListener('scroll', measure, true)
    return () => {
      resize.disconnect()
      body.removeEventListener('scroll', measure, true)
    }
  }, [body, card, links])

  if (!body || !lines.length) return null
  return createPortal(
    <svg className="diagram-connections" aria-hidden="true">
      {lines.map(({ id, x, gutter, y, endX, endY }) => {
        const middle = (gutter + endX) / 2
        return <g key={id}>
          <path d={`M${x} ${y} H${gutter} C${middle} ${y}, ${middle} ${endY}, ${endX} ${endY}`} />
          <circle cx={x} cy={y} r="3" />
          <circle cx={endX} cy={endY} r="3" />
        </g>
      })}
    </svg>, body)
}
