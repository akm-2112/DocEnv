export type Paragraph = { start: number; text: string; heading: string }
type Candidate = { start: number; end: number; score: number }
const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' })
const normalize = (value: string) => value.normalize('NFC').toLowerCase().trim().replace(/\s+/gu, ' ')

// Character trigrams tolerate small word edits without requiring a dictionary.
function grams(text: string) {
  const result = new Map<string, number>()
  for (let i = 2; i < text.length; i++) {
    const key = text.slice(i - 2, i + 1)
    result.set(key, (result.get(key) ?? 0) + 1)
  }
  return result
}

function sensitiveTerms(text: string) {
  return text.match(/\p{N}+|\b(?:no|not|never|without|cannot|must|may|only|allow|deny|enable|disable|before|after|delete|get|post|put|patch)\b|n['’]t\b/gu)?.join(' ')
}

export function passageMatcher(paragraphs: Paragraph[]) {
  const spans: Paragraph[] = []
  const normalized = new Map<Paragraph, string>()
  const counts = new Map<Paragraph, Map<string, number>>()
  // Sentence boundaries and offsets are shared by every link in this sync.
  function candidates() {
    if (spans.length) return spans
    for (const p of paragraphs) {
      spans.push(p)
      if (p.text.length > 8192) continue
      for (const { segment, index } of sentences.segment(p.text)) {
        const text = segment.trim()
        if (text && text !== p.text.trim()) {
          spans.push({ text, start: p.start + index + segment.indexOf(text), heading: p.heading })
        }
      }
    }
    return spans
  }

  return (text: string, heading: string, left: string, right: string) => {
    const top: Candidate[] = []
    function rank(start: number, length: number, score: number) {
      if (top.length === 3 && score <= top[2].score) return
      top.push({ start, end: start + length, score })
      top.sort((a, b) => b.score - a.score)
      if (top.length > 3) top.pop()
    }
    for (const p of paragraphs) {
      for (let i = p.text.indexOf(text); i >= 0; i = p.text.indexOf(text, i + 1)) {
        let score = p.heading && p.heading === heading ? 1 : 0
        if (left && i >= left.length && p.text.startsWith(left, i - left.length)) score++
        if (right && p.text.startsWith(right, i + text.length)) score++
        rank(p.start + i, text.length, score)
      }
    }
    if (top.length) return { top, confident: top[0].score !== top[1]?.score }

    const original = normalize(text)
    if (original.length < 12 || original.length > 4096) return { top, confident: false }
    const source = grams(original)
    for (const p of candidates()) {
      const target = normalized.get(p) ?? normalize(p.text)
      normalized.set(p, target)
      if (target.length < original.length * 0.5 || target.length > original.length * 2) continue
      let shared = 0
      const frequencies = counts.get(p) ?? grams(target)
      counts.set(p, frequencies)
      for (const [key, count] of frequencies) shared += Math.min(count, source.get(key) ?? 0)
      const score = 2 * shared / (original.length + target.length - 4)
      if (score >= 0.52) rank(p.start, p.text.length, score)
    }
    const best = top[0]
    if (!best || best.score < 0.86 || best.score - (top[1]?.score ?? 0) < 0.1 ||
        original.length < 32 || source.size < 20) return { top, confident: false }
    const match = candidates().find(p => p.start === best.start && p.start + p.text.length === best.end)!
    const target = normalize(match.text)
    const confident = sensitiveTerms(original) === sensitiveTerms(target) &&
      // Do not widen a partial phrase into a whole paragraph.
      (!left || original.slice(0, 8) === target.slice(0, 8)) &&
      (!right || original.slice(-8) === target.slice(-8))
    return { top, confident }
  }
}
