import { objectEdgeToward } from './canvas-arrows'
import { cardPosition, connectionKey, defaultCardSize, type CanvasPosition, type ConnectionEndpoints } from './canvas-layout'
import { fitCards } from './canvas-view'

export type ProjectPreviewLayout = {
  cards: (CanvasPosition & { id: string })[]
  connections: ConnectionEndpoints[]
}

const previewSize = { width: 940, height: 500 }

export function ProjectPreview({ layout }: { layout?: ProjectPreviewLayout }) {
  const cards = new Map(layout?.cards.map((card, index) => [
    card.id, { point: cardPosition(card, index), size: defaultCardSize },
  ]))
  const view = fitCards(cards.values(), previewSize)
  return (
    <svg className="project-preview" viewBox={`0 0 ${previewSize.width} ${previewSize.height}`}
      aria-hidden="true" focusable="false">
      <g transform={`translate(${previewSize.width / 2 + view.x} ${previewSize.height / 2 + view.y}) scale(${view.scale})`}>
        {layout?.connections.map((connection) => {
          const from = cards.get(connection.firstId)
          const to = cards.get(connection.secondId)
          if (!from || !to) return null
          const start = objectEdgeToward(from, to.point)
          const end = objectEdgeToward(to, from.point)
          return <line key={connectionKey(connection)} x1={start.x} y1={start.y} x2={end.x} y2={end.y}
            vectorEffect="non-scaling-stroke" />
        })}
        {[...cards].map(([id, { point, size }]) => (
          <rect key={id} x={point.x - size.width / 2} y={point.y - size.height / 2}
            width={size.width} height={size.height} rx="13" vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    </svg>
  )
}
