import type { MarkdownInstance } from 'astro'

type Metadata = { title: string; description: string; group: string; order: number }
const files = import.meta.glob<MarkdownInstance<Metadata>>('../../../documentation/**/*.md', { eager: true })
export const guides = Object.values(files).map(page => {
  const slug = page.file.split('/').pop()!.slice(0, -3)
  const { title, description, group, order } = page.frontmatter
  if (!title || !description || !group || !Number.isFinite(order)) {
    throw new Error('Incomplete guide metadata in ' + page.file)
  }
  return { slug, title, description, group, order, page,
    href: slug === 'start' ? '/docs/' : '/docs/' + slug + '/' }
}).sort((a,b) => a.order - b.order)

if (!guides.some(g => g.slug === 'start') || new Set(guides.map(g => g.slug)).size !== guides.length) {
  throw new Error('Docs requires start.md and unique guide filenames')
}
