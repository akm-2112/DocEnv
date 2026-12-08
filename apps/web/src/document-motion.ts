export const phoneEditorQuery = '(max-width: 640px)'

const easing = 'cubic-bezier(.22, 1, .36, 1)'
const identity = 'none'

function transformTo(layout: DOMRect, visual: DOMRect) {
  const x = visual.left + (visual.width - layout.width) / 2 - layout.left
  const y = visual.top + (visual.height - layout.height) / 2 - layout.top
  return `translate(${x}px, ${y}px) scale(${visual.width / layout.width}, ${visual.height / layout.height})`
}

export function animateDocument(element: Element, motion: 'open' | 'close' | 'resize', cardOrPrevious?: DOMRect) {
  const visual = element.getBoundingClientRect()
  const opacity = getComputedStyle(element).opacity
  for (const animation of element.getAnimations()) animation.cancel()
  const layout = element.getBoundingClientRect()

  if (!cardOrPrevious || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return element.animate(motion === 'close' ? [{ opacity }, { opacity: 0 }] : [{ opacity: 0.35 }, { opacity: 1 }],
      { duration: 110, fill: motion === 'close' ? 'forwards' : 'none' })
  }

  if (motion === 'close') {
    return element.animate([
      { transform: transformTo(layout, visual), opacity },
      { transform: transformTo(layout, cardOrPrevious), opacity: 0 },
    ], { duration: 350, easing: 'cubic-bezier(.4, 0, .65, 1)', fill: 'forwards' })
  }

  return element.animate([
    { transform: transformTo(layout, cardOrPrevious), opacity: motion === 'open' ? 0.25 : 1 },
    { transform: identity, opacity: 1 },
  ], { duration: motion === 'open' ? 800 : 250, easing })
}
