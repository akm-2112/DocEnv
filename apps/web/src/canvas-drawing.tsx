import './canvas-drawing.css'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { CanvasAction } from './canvas-action'
import type { ArrangeStep } from './canvas-stack'
import { colors, type Drawing, type DrawingStyle } from './canvas-drawings'
import type { Box } from './canvas-transform'

export function DrawingFace({ drawing }: { drawing: Drawing }) {
  const { style, kind, width, height } = drawing
  if (kind === 'frame') return <div className="canvas-frame-face" data-color={style.color} />
  const pad = style.weight / 2
  const dash = style.stroke === 'dashed' ? '9 7' : style.stroke === 'dotted' ? '0.1 6' : undefined
  return (
    <div className="drawing-face" data-color={style.color} data-kind={kind} data-fill={style.fill}
      style={{ fontSize: style.size, fontWeight: style.bold ? 700 : 400, textAlign: style.align }}>
      {kind !== 'text' && <svg width={width} height={height} aria-hidden="true"
        strokeWidth={style.weight} strokeLinecap="round" strokeDasharray={dash}>
        {kind === 'rectangle'
          ? <rect x={pad} y={pad} width={width - 2 * pad} height={height - 2 * pad} rx={16} />
          : <ellipse cx={width / 2} cy={height / 2} rx={width / 2 - pad} ry={height / 2 - pad} />}
      </svg>}
      <span>{drawing.label}</span>
    </div>
  )
}

export function positionOf(box: Box): CSSProperties {
  return { left: box.x, top: box.y, width: box.width, height: box.height }
}

export type LabelResult = 'saved' | 'changed' | 'removed' | 'failed'
const problems = {
  changed: 'A teammate changed this text. Your version is still here.',
  removed: 'A teammate removed this drawing. Your text is still here.',
  failed: 'Couldn’t save. Your text is still here.',
}

export function DrawingEditor({ drawing, save, close }: {
  drawing: Drawing
  save: (label: string, height: number, replace: boolean, keyboard: boolean) => Promise<LabelResult>
  close: () => void
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const [height, setHeight] = useState(drawing.height)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<keyof typeof problems | null>(null)
  const pending = useRef(false)
  const frame = drawing.kind === 'frame'
  const text = drawing.kind === 'text' || frame
  const { style } = drawing
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true })
    input.current?.select()
  }, [])
  async function finish(keyboard: boolean) {
    if (pending.current) return
    const label = frame ? input.current!.value.replace(/\s+/g, ' ').trim() : input.current!.value.trim()
    if ((text && !label) || (!problem && label === drawing.label && height === drawing.height)) return close()
    pending.current = true
    setSaving(true)
    const result = await save(label, height, problem === 'changed' || problem === 'removed', keyboard)
    if (result === 'saved') return close()
    pending.current = false
    setSaving(false)
    setProblem(result)
  }
  return <>
    <textarea ref={input} className="drawing-editor" data-frame={frame || undefined} aria-label={frame ? 'Frame name' : text ? 'Canvas text' : 'Shape label'}
      placeholder={frame ? 'Name this frame' : text ? 'Type here' : 'Add a label'} maxLength={frame ? 120 : 4000} rows={frame ? 1 : undefined} defaultValue={drawing.label} readOnly={saving}
      style={frame ? { left: drawing.x - drawing.width / 2, top: drawing.y - drawing.height / 2 - 44, width: 240, height: 38, fontSize: 16, fontWeight: 600 } : { ...positionOf(drawing), height, top: drawing.y + (height - drawing.height) / 2,
        fontSize: style.size, fontWeight: style.bold ? 700 : 400, textAlign: style.align }}
      onInput={event => {
        const node = event.currentTarget
        if (!frame && node.scrollHeight > node.clientHeight) setHeight(Math.min(4096, node.scrollHeight + 4))
      }}
      // After a problem, wait for an explicit choice instead of saving on blur.
      onBlur={() => { if (!problem) void finish(false) }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Escape' || (event.key === 'Enter' && (frame || event.metaKey || event.ctrlKey))) {
          event.preventDefault()
          if (!problem || event.key === 'Enter') void finish(true)
        }
      }} />
    {problem && <div className="drawing-problem" role="alert" onPointerDown={event => event.stopPropagation()}
      style={{ left: drawing.x, top: drawing.y - drawing.height / 2 + (frame ? 4 : height + 8) }}>
      <span>{problems[problem]}</span>
      <button type="button" disabled={saving} onClick={() => void finish(true)}>
        {problem === 'failed' ? 'Try again' : 'Save mine'}</button>
      <button type="button" disabled={saving} onClick={close}>Discard mine</button>
    </div>}
  </>
}

export function ColorOptions({ value, pick }: { value: string; pick: (color: DrawingStyle['color']) => void }) {
  return colors.map(color =>
    <button type="button" key={color} title={color} aria-label={color} aria-pressed={value === color}
      onClick={() => pick(color)}><i data-color={color} /></button>)
}

type Stroke = Pick<DrawingStyle, 'stroke' | 'weight'>
export function StrokeIcon({ stroke, weight }: Stroke) {
  return <svg width="20" height="16" aria-hidden="true"><path d="M2 8h16" stroke="currentColor"
    strokeLinecap="round" strokeWidth={weight} strokeDasharray={stroke === 'solid' ? undefined : stroke === 'dashed' ? '5 4' : '0.1 5'} /></svg>
}
export function StrokeOptions({ stroke: current, weight: thickness, pick }: Stroke & { pick: (patch: Partial<Stroke>) => void }) {
  return <>
    {(['solid','dashed','dotted'] as const).map(stroke =>
      <button type="button" key={stroke} title={stroke} aria-label={stroke} aria-pressed={current === stroke}
        onClick={() => pick({ stroke })}><span style={{ width: 22, borderTop: '2px ' + stroke }} /></button>)}
    {([1,2,4] as const).map(weight =>
      <button type="button" key={weight} title={weight + ' px'} aria-label={weight + ' px'} aria-pressed={thickness === weight}
        onClick={() => pick({ weight })}><span style={{ width: 20, borderTop: weight + 'px solid' }} /></button>)}
  </>
}

// Position the bar above the selection and manage its open menu.
export function useFormatBar(anchor: Box) {
  const bar = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<string | null>(null)
  useLayoutEffect(() => {
    const node = bar.current!
    const host = node.parentElement!
    function place() {
      const left = (host.clientWidth - node.offsetWidth) / 2 + anchor.x
      const above = host.clientHeight / 2 + anchor.y - anchor.height / 2 - node.offsetHeight - 20
      // Stay off an object at the top edge, so it can still be double-clicked.
      const top = above >= 8 ? above : host.clientHeight / 2 + anchor.y + anchor.height / 2 + 20
      node.style.left = Math.max(8, Math.min(left, host.clientWidth - node.offsetWidth - 8)) + 'px'
      node.style.top = Math.max(8, Math.min(top, host.clientHeight - node.offsetHeight - 90)) + 'px'
      node.dataset.above = String(top > 98)
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(host)
    observer.observe(node)
    return () => observer.disconnect()
  }, [anchor.x, anchor.y, anchor.height])
  useEffect(() => {
    function close(event: Event) {
      if (!bar.current?.contains(event.target as Node)) setMenu(null)
    }
    function escape(event: KeyboardEvent) {
      if (menu && event.key === 'Escape') { event.preventDefault(); setMenu(null) }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])
  function toggle(name: string) {
    return { 'aria-label': name, title: name, 'aria-expanded': menu === name,
      onClick: () => setMenu(menu === name ? null : name) }
  }
  return { bar, menu, setMenu, toggle }
}

const arrangements = [
  ['front', 'front', 'Bring to front (])'],
  ['forward', 'forward', 'Bring forward'],
  ['backward', 'backward', 'Send backward'],
  ['back', 'to-back', 'Send to back ([)'],
] as const

function ArrangeOptions({ pick }: { pick: (step: ArrangeStep) => void }) {
  return arrangements.map(([step, icon, label]) => <CanvasAction key={step} icon={icon} label={label} onClick={() => pick(step)} />)
}

// Actions for a selection that includes documents.
export function SelectionActions({ document, anchor, busy, canEdit, connecting, arrange, connect, frame, open, copyLink, remove }: {
  document: { id: string; title: string } | null
  anchor: Box
  busy: boolean
  canEdit: boolean
  connecting: boolean
  arrange: (step: ArrangeStep) => void
  connect: () => void
  frame: (() => void) | null
  open: () => void
  copyLink: () => Promise<boolean>
  remove: () => void
}) {
  const { bar, menu, toggle } = useFormatBar(anchor)
  const [copied, setCopied] = useState(false)
  return <div ref={bar} className="drawing-format" role="group" aria-label="Selection actions">
    <fieldset disabled={busy}>
      {document && <>
        <CanvasAction icon="full-screen" label="Open document" onClick={open} />
        <CanvasAction icon={copied ? 'check' : 'link'} label={copied ? 'Link copied' : 'Copy link'} onClick={() => void copyLink().then(setCopied)} />
      </>}
      {canEdit && <>
        {document && <CanvasAction icon="arrow" label={connecting ? 'Choose the other item, or cancel' : 'Connect to another item'} aria-pressed={connecting} onClick={connect} />}
        {frame && <CanvasAction icon="frame" label="Frame selection (F)" onClick={frame} />}
        <CanvasAction icon="layers" label="Arrange" {...toggle('Arrange')} />
        <CanvasAction icon="trash" label={document ? 'Move to Trash' : 'Delete selection'} onClick={remove} />
      </>}
    </fieldset>
    {menu && <fieldset className="drawing-options" disabled={busy} aria-label="Arrange options"><ArrangeOptions pick={arrange} /></fieldset>}
  </div>
}

export function DrawingFormat({ drawings, anchor, busy, apply, edit, remove, arrange }: {
  arrange: (step: ArrangeStep) => void
  drawings: Drawing[]
  anchor: Box
  busy: boolean
  apply: (patch: Partial<DrawingStyle>) => void
  edit: () => void
  remove: () => void
}) {
  const { bar, menu, setMenu, toggle } = useFormatBar(anchor)
  const frames = drawings.some(item => item.kind === 'frame')
  const shape = !frames && drawings.some(item => item.kind !== 'text')
  const style = drawings[0].style
  function update(patch: Partial<DrawingStyle>) {
    setMenu(null)
    apply(patch)
  }
  return <div ref={bar} className="drawing-format" role="group" aria-label="Drawing formatting">
    <fieldset disabled={busy}>
      <button type="button" {...toggle('Color')}><i data-color={style.color} /></button>
      {shape && <>
        <button type="button" {...toggle('Fill')}><i data-color={style.color} data-fill={style.fill} /></button>
        <button type="button" {...toggle('Stroke')}>
          <StrokeIcon {...style} />
        </button>
      </>}
      {!frames && <>
      <button type="button" {...toggle('Font size')}>{style.size}</button>
      <CanvasAction icon="bold" label="Bold" aria-pressed={style.bold} onClick={() => update({ bold: !style.bold })} />
      <CanvasAction icon={style.align} label="Alignment" {...toggle('Alignment')} />
      </>}
      <CanvasAction icon="layers" label="Arrange" {...toggle('Arrange')} />
      {drawings.length === 1 && <CanvasAction icon="edit" label={frames ? 'Rename frame' : 'Edit text'} onClick={edit} />}
      <CanvasAction icon="trash" label={frames && drawings.length === 1 ? 'Remove frame, keep contents' : 'Delete drawing'} onClick={remove} />
    </fieldset>
    {menu && <fieldset className="drawing-options" disabled={busy} aria-label={menu + ' options'}>
      {menu === 'Color' && <ColorOptions value={style.color} pick={color => update({ color })} />}
      {menu === 'Arrange' && <ArrangeOptions pick={arrange} />}
      {menu === 'Fill' && (['transparent','soft','solid'] as const).map(fill =>
        <button type="button" key={fill} title={fill} aria-label={fill} aria-pressed={style.fill === fill}
          onClick={() => update({ fill })}><i data-color={style.color} data-fill={fill} /></button>)}
      {menu === 'Stroke' && <StrokeOptions {...style} pick={update} />}
      {menu === 'Font size' && ([14,18,24,36] as const).map(size =>
        <button type="button" key={size} aria-pressed={style.size === size} onClick={() => update({ size })}>{size}</button>)}
      {menu === 'Alignment' && (['left','center','right'] as const).map(align =>
        <CanvasAction key={align} icon={align} label={align} aria-pressed={style.align === align} onClick={() => update({ align })} />)}
    </fieldset>}
  </div>
}
