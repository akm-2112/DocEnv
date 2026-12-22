import { useState } from 'react'

const cards = [
  ['Checkout API', 'Request fields and response examples'],
  ['Payment flow', 'From cart to confirmed order'],
  ['Agent guide', 'Finding the order ID with MCP'],
  ['Release notes', 'Syncing changes from Git'],
  ['Project overview', 'How checkout works'],
]

export default function CanvasDemo() {
  const [pattern, setPattern] = useState('grid')
  return <div className="workspace-demo">
    <div className="demo-bar">
      <span className="workspace-name">Workspace &nbsp; /</span><strong>Checkout</strong>
      <div className="texture" role="group" aria-label="Canvas background">
        {['grid', 'dots', 'none'].map(value =>
          <button key={value} aria-pressed={pattern === value} data-pattern={value}
            onClick={() => setPattern(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}
      </div>
    </div>
    <div className={'demo-map ' + pattern}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {['18 25', '82 25', '18 75', '82 75'].map(point =>
          <path key={point} vectorEffect="non-scaling-stroke" d={'M50 50L' + point} pathLength="1"/>)}
      </svg>
      {cards.map(([title, description], index) =>
        <button key={title} className={index === 4 ? 'sample hub' : 'sample'}
          onClick={() => document.dispatchEvent(new CustomEvent('docenv:sample', {detail:index}))}>
          <strong>{title}</strong><small>{description}</small>
        </button>)}
    </div>
  </div>
}
