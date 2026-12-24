import type { ComponentPropsWithRef } from 'react'

export const diagramLinkIcon = 'M8 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM22 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 6h1q3 0 3 3v6q0 3 3 3h1'

const panel = 'M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3Z'

const icons = {
  rectangle: 'M6 4h12q4 0 4 4v8q0 4-4 4H6q-4 0-4-4V8q0-4 4-4Z',
  ellipse: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',
  text: 'M4 7V4h16v3M12 4v16m-4 0h8',
  document: 'M6 3h8l5 5v11q0 2-2 2H7q-2 0-2-2V5q0-2 1-2ZM14 3v5h5M9 13h6m-6 4h4',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  layers: 'm12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
  front: 'M12 21V9m-5 5 5-5 5 5M4 4h16',
  forward: 'M12 20V5m-6 6 6-6 6 6',
  backward: 'M12 4v15m-6-6 6 6 6-6',
  'to-back': 'M12 3v12m-5-5 5 5 5-5M4 20h16',
  check: 'm5 12 4 4L19 6',
  collapse: 'm6 9 6 6 6-6',
  frame: 'M7 3v18M17 3v18M3 7h18M3 17h18',
  locate: 'M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM12 2v5m0 10v5M2 12h5m10 0h5',
  chevron: 'M9 5l7 7-7 7',
  arrow: 'M5 19 19 5M9 5h10v10',
  'arrow-none': 'M3 12h18',
  'arrow-forward': 'M3 12h18m-6-6 6 6-6 6',
  'arrow-reverse': 'M21 12H3m6-6-6 6 6 6',
  'arrow-both': 'M3 12h18m-5-5 5 5-5 5M8 7l-5 5 5 5',
  straight: 'M4 20 20 4',
  elbow: 'M3 19h6q3 0 3-3V8q0-3 3-3h6',
  bold: 'M7 4h6a4 4 0 0 1 0 8H7zm0 8h7a4 4 0 0 1 0 8H7z',
  left: 'M4 5h16M4 10h10M4 15h16M4 20h10',
  center: 'M4 5h16M7 10h10M4 15h16M7 20h10',
  right: 'M4 5h16M10 10h10M4 15h16M10 20h10',
  pointer: 'M4 3l16 9-7 1-4 7z',
  hand: 'M7 12V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-7a1.5 1.5 0 0 1 3 0v8-5a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-13 4l-4-6q0-3 3-1l2 2z',
  multi: 'M4 7V4h3m4 0h2m4 0h3v3M4 11v2m0 4v3h3M11 11h9v9h-9z',
  undo: 'M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12h-3',
  redo: 'M16 4l5 5-5 5M21 9H10a6 6 0 0 0 0 12h3',
  send: 'M21 3 3 10l7 3 3 8 8-18ZM10 13 21 3',
  key: 'M14 15a6.5 6.5 0 1 0-5-5L2 17v5h5v-3h3v-3l1.5-1.5M16 7h.01',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  history: 'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v5l4 2',
  back: 'M20 12H4m7-7-7 7 7 7',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  copy: 'M10 8h9q2 0 2 2v10q0 2-2 2h-9q-2 0-2-2V10q0-2 2-2ZM15 5V4q0-2-2-2H5Q3 2 3 4v10q0 2 2 2',
  'link-diagram': diagramLinkIcon,
  'visual-health': 'M8 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 6h2q2 0 2 2v8q0 2 2 2h1M15 18l2.5 2.5L22 15',
  minus: 'M4 12h16',
  edit: 'M15 5l4 4M4 20l4-1L21 6l-3-3L5 16z',
  unlink: 'M9 5l2-2m4 16-2 2M4 4l16 16M6 10l-2 2a5 5 0 0 0 7 7l2-2M11 7l2-2a5 5 0 0 1 7 7l-2 2',
  add: 'M12 4v16M4 12h16',
  outline: panel + 'M9 4v16',
  passage: 'M10 5h11M10 10h11M10 15h11M10 20h7M7 9l-4 4 4 4',
  diagram: panel + 'M15 4v16',
  close: 'm6 6 12 12M18 6 6 18',
  'full-screen': 'M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5',
  'exit-full-screen': 'M4 9h5V4m11 5h-5V4m0 16v-5h5m-16 0h5v5',
  more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
  tag: 'M3 4h8l10 10-7 7L3 10V4Zm4 4h.1',
  trash: 'M4 7h16m-10 4v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3',
}

type Props = Omit<ComponentPropsWithRef<'button'>, 'children' | 'className' | 'type'> & {
  icon: keyof typeof icons
  label: string
  caption?: string
}

export function CanvasAction({ icon, label, caption, ...props }: Props) {
  return (
    <span className="canvas-action">
      <button {...props} type="button" className={caption ? 'canvas-label-text' : 'canvas-action-icon'}
        aria-label={label} data-destructive={icon === 'trash' || undefined}>
        {caption || (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth={icon === 'more' ? 3 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={icons[icon]} />
          </svg>
        )}
      </button>
      <span className="document-tooltip" aria-hidden="true">{label}</span>
    </span>
  )
}
