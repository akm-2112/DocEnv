import { useEffect, useRef } from 'react'
import { CanvasAction } from './canvas-action'

const navigation = [
  ['Select / Hand', 'V / H'],
  ['Pan temporarily', 'Space + drag'],
  ['Toggle selection', 'Shift + click'],
  ['Select all objects', 'Ctrl + A'],
  ['Show or hide documents', 'Ctrl + B'],
  ['Open focused card', 'Enter'],
  ['Cancel or deselect', 'Esc'],
  ['Zoom in / out', '+ / −'],
  ['Reset / fit all / fit selection', '0 / 1 / 2'],
]
const editing = [
  ['Document / rectangle / ellipse / text / arrow', 'D / R / O / T / A'],
  ['Place with the active tool', 'Enter'],
  ['Frame, or frame the selection', 'F'],
  ['Square or circle', 'Shift + draw'],
  ['Keep a drawing tool active', 'Double-click tool'],
  ['Move / resize', 'Arrows / Alt + arrows'],
  ['Increase step to 10', 'Shift + arrows'],
  ['Constrain movement or proportions', 'Shift + drag'],
  ['Move without snapping, or place an arrow end freely', 'Alt + drag'],
  ['Forward / backward', 'Ctrl + ] / Ctrl + ['],
  ['Bring to front / send to back', '] / ['],
  ['Remove drawing or connection', 'Delete'],
  ['Copy / cut / paste drawings', 'Ctrl + C / X / V'],
  ['Duplicate drawings', 'Ctrl + D'],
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
