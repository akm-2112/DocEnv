// Match only a marker at the beginning of a Markdown quote. The remaining
// paragraphs, links and inline formatting come from Astro's Markdown renderer.
// Keep paragraph attributes because search results link to those IDs.
const icons = {
  note: 'M12 8h.01M12 12v4M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  tip: 'M9 18h6M10 21h4M9 15c0-3-4-3-4-7a7 7 0 0 1 14 0c0 4-4 4-4 7z',
  important: 'M12 3l10 9-10 9L2 12zM12 8v5m0 3h.01',
  warning: 'M12 3l10 18H2zM12 10v4m0 3h.01',
  danger: 'M8 2h8l6 6v8l-6 6H8l-6-6V8zM9 9l6 6m0-6l-6 6',
}

export function renderCallouts(html: string) {
  return html.replace(/<blockquote>\s*<p([^>]*)>\[!(NOTE|TIP|IMPORTANT|WARNING|DANGER)\](?:\r?\n| +)/g,
    (_, attributes: string, marker: string) => {
      const kind = marker.toLowerCase() as keyof typeof icons
      const title = marker[0] + kind.slice(1)
      return `<blockquote class="callout ${kind}"><strong><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[kind]}"/></svg>${title}</strong><p${attributes}>`
    })
}
