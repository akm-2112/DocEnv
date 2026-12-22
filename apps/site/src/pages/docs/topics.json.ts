import { guides } from '../../guides'
import { indexGuide } from '../../search-index'

export async function GET() {
  const pages = await Promise.all(guides.map(indexGuide))
  return Response.json(pages.flatMap(page => page.entries))
}
