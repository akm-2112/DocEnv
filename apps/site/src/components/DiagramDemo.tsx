import { useState } from 'react'

const passages = [
  'Submit the cart for payment. When payment succeeds, the API creates an order and returns its ID.',
  'If payment fails, keep the cart so the customer can retry with another payment method.',
]

export default function DiagramDemo() {
  const [selected, select] = useState(0)
  return <div className="guide-body">
    <div className="guide-text">
      <h3>Create an order</h3>
      <code>POST /checkout</code>
      {passages.map((text, i) =>
        <button key={text} aria-pressed={selected === i} onClick={() => select(i)}>{text}</button>)}
    </div>
    <figure>
      <figcaption className="mono">Payment flow</figcaption>
      <div className="flow" key={selected}>
        <span>Cart</span><span>Payment</span><span id="outcome">{selected ? 'Retry' : 'Order'}</span>
      </div>
      <code id="response" aria-live="polite">{selected ? 'Payment declined' : '201 Created'}</code>
    </figure>
  </div>
}
