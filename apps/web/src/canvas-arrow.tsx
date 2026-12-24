import './canvas-arrow.css'
import { CanvasAction } from './canvas-action'
import { ColorOptions, StrokeIcon, StrokeOptions, useFormatBar } from './canvas-drawing'
import { directions, headPath, linePath, routes, type ArrowStyle, type Connection } from './canvas-arrows'
import type { Point } from './canvas-layout'
import type { Box } from './canvas-transform'

export function ArrowLine({ points, line, scale }: {
  points: Point[]
  line: Pick<Connection, 'direction' | 'style'>
  scale: number
}) {
  const { stroke, weight } = line.style
  const path = linePath(points)
  // Keep thin lines visible when zoomed out.
  const width = Math.max(weight, 1 / scale)
  return <>
    <path d={path} className="canvas-connection-halo" />
    <path d={path} className="canvas-connection-line" strokeWidth={width}
      strokeDasharray={stroke === 'dashed' ? '9 7' : stroke === 'dotted' ? `0.1 ${width * 3}` : undefined} />
    <path d={headPath(points, line.direction, weight)} className="canvas-connection-line" strokeWidth={width} />
  </>
}

const directionNames = { none: 'No arrowhead', forward: 'Forward', reverse: 'Reverse', both: 'Both ways' }
const routeNames = { straight: 'Straight', elbow: 'Elbow' }
export type ArrowPatch = Partial<Pick<Connection, 'direction' | 'route'>> & { style?: Partial<ArrowStyle> }

export function ArrowFormat({ line, anchor, busy, apply, editLabel, remove }: {
  line: Connection
  anchor: Box
  busy: boolean
  apply: (patch: ArrowPatch) => void
  editLabel: () => void
  remove: () => void
}) {
  const { bar, menu, setMenu, toggle } = useFormatBar(anchor)
  const { style } = line
  function update(patch: ArrowPatch) {
    setMenu(null)
    apply(patch)
  }
  return <div ref={bar} className="drawing-format arrow-format" role="group" aria-label="Connection formatting">
    <fieldset disabled={busy}>
      <button type="button" {...toggle('Color')}><i data-color={style.color} /></button>
      <CanvasAction icon={`arrow-${line.direction}`} label="Direction" {...toggle('Direction')} />
      <CanvasAction icon={line.route} label="Route" {...toggle('Route')} />
      <button type="button" {...toggle('Stroke')}><StrokeIcon {...style} /></button>
      <CanvasAction icon="tag" label={line.label ? 'Edit label' : 'Add label'} onClick={editLabel} />
      <CanvasAction icon="trash" label="Remove connection" onClick={remove} />
    </fieldset>
    {menu && <fieldset className="drawing-options" disabled={busy} aria-label={menu + ' options'}>
      {menu === 'Color' && <ColorOptions value={style.color} pick={color => update({ style: { color } })} />}
      {menu === 'Stroke' && <StrokeOptions {...style} pick={style => update({ style })} />}
      {menu === 'Direction' && directions.map(direction => <CanvasAction key={direction} icon={`arrow-${direction}`}
        label={directionNames[direction]} aria-pressed={line.direction === direction} onClick={() => update({ direction })} />)}
      {menu === 'Route' && routes.map(route => <CanvasAction key={route} icon={route}
        label={routeNames[route]} aria-pressed={line.route === route} onClick={() => update({ route })} />)}
    </fieldset>}
  </div>
}
