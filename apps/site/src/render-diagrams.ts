import { renderMermaidSVG } from 'beautiful-mermaid'
import { decodeHTML } from 'entities'

// Only render reviewed site Markdown. Isolate each SVG in an image so its
// embedded styles and marker IDs cannot affect the rest of the document.
function image(source: string, dark: boolean) {
  const svg = renderMermaidSVG(source, {
    transparent: true, padding: 12, layerSpacing: 32, font: 'Arial',
    bg: dark ? '#161716' : '#faf9f4', fg: dark ? '#f6f5ee' : '#1d1e1b',
    accent: dark ? '#8fabff' : '#2348d8', line: dark ? '#8fabff' : '#2f5bff',
  }).replace(/@import url\([^)]*\);/g, '')
  return `<img class="${dark ? 'night' : 'day'}" alt="" draggable="false" src="data:image/svg+xml,${encodeURIComponent(svg)}">`
}

export function renderDiagrams(html: string) {
  let count = 0
  const body = html.replace(/<pre\b[^>]*data-language="mermaid"[^>]*>([\s\S]*?)<\/pre>/g, (block, code: string) => {
    const source = decodeHTML(code.replace(/<[^>]*>/g, '')).trim()
    const images = image(source, false) + image(source, true)
    count++
    return `<figure class="diagram-figure">
      <button class="diagram-preview" aria-label="Expand diagram ${count}">${images}</button>
      <details><summary>Mermaid source</summary>${block}</details>
    </figure>`
  })
  return { body, count }
}
