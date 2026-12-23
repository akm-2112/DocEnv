import { useEffect, useRef } from 'react'
import { CanvasAction } from './canvas-action'

const navigation = [
  ['Select / Hand', 'V / H'],
  ['Pan temporarily', 'Space + drag'],
  ['Toggle selection', 'Shift + click'],
  ['Select all cards', 'Ctrl + A'],
  ['Open focused card', 'Enter'],
  ['Cancel or deselect', 'Esc'],
  ['Zoom in / out', '+ / −'],
  ['Reset / fit all / fit selection', '0 / 1 / 2'],
]
const editing = [
  ['Move / resize', 'Arrows / Alt + arrows'],
  ['Increase step to 10', 'Shift + arrows'],
  ['Constrain movement or proportions', 'Shift + drag'],
  ['Remove selected connection', 'Delete'],
  ['Undo / redo', 'Ctrl + Z / Ctrl + Shift + Z'],
]

export function CanvasShortcuts({ canEdit, onClose }: { canEdit: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const mac = /Mac|iPhone|iPad/.test(navigator.platform)
  return (
    <dialog className="canvas-shortcuts" aria-label="Canvas shortcuts" ref={dialog}
      onClose={onClose} onClick={event => { if (event.target === dialog.current) onClose() }}>
      <section>
        <header>
          <strong>Canvas shortcuts</strong>
          <CanvasAction icon="close" label="Close shortcuts" onClick={onClose} />
        </header>
        <dl>
          {[...navigation, ...(canEdit ? editing : [])].map(([label, keys]) =>
            <div key={label}><dt>{label}</dt><dd>{mac ? keys.replaceAll('Ctrl', '⌘').replace('Alt', 'Option') : keys}</dd></div>)}
        </dl>
      </section>
    </dialog>
  )
}
