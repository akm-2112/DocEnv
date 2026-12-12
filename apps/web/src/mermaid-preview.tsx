import { DiagramPreview } from './diagram-preview'
import { useEffect, useState } from 'react'

let nextRender = 0
const renderer = () => import('mermaid').then(({ default: mermaid }) => {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    htmlLabels: false,
    maxTextSize: 16_000,
    maxEdges: 300,
    suppressErrorRendering: true,
  })
  return mermaid
})
let loaded: ReturnType<typeof renderer> | undefined

export function MermaidPreview({ source, title }: { source: string; title: string }) {
  const [result, setResult] = useState<{ source: string; url?: string; error?: string }>()
  useEffect(() => {
    let current = true
    let url: string | undefined
    async function render() {
      try {
        // Keep renderer configuration under app control and display the result as an inert image.
        if (/^\s*---(?:\s|$)|%%\s*\{/u.test(source)) {
          throw new Error('Remove Mermaid frontmatter or directives to preview this diagram.')
        }
        const mermaid = await (loaded ??= renderer())
        if (!current) return
        const { svg } = await mermaid.render(`docenv-mermaid-${++nextRender}`, source)
        if (!current) return
        url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
        setResult({ source, url })
      } catch (error) {
        if (current) setResult({ source, error: error instanceof Error && error.message.startsWith('Remove Mermaid')
          ? error.message : 'Couldn’t render this Mermaid diagram. Check the source.' })
      }
    }
    void render()
    return () => {
      current = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [source])
  if (result?.source !== source) return <p role="status">Rendering diagram…</p>
  if (result.error) return <p role="status">{result.error}</p>
  return <DiagramPreview url={result.url!} title={title} />
}
