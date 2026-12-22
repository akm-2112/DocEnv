import type { Entry } from '../search-index'

// One insertion, deletion, replacement or adjacent transposition.
function near(a:string,b:string) {
  if (Math.abs(a.length-b.length)>1) return false
  if (a.length>b.length) return near(b,a)
  let i=0
  while (i<a.length && a[i]===b[i]) i++
  if (a.length<b.length) return a.slice(i)===b.slice(i+1)
  return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && b[i]===a[i+1] && a.slice(i+2)===b.slice(i+2))
}

export function rank(entries:Entry[],query:string) {
  const phrase = query.toLowerCase().trim().replace(/\s+/g,' ')
  const terms = phrase.split(' ')
  const priority = {Document:0, Heading:1, Code:2, Passage:3}
  return entries.map(entry => {
    const text = entry.text.toLowerCase()
    const context = entry.context.toLowerCase()
    const words = text.split(/[^\p{L}\p{N}]+/u)
    let score = priority[entry.kind]
    if (text===phrase) score -= 1
    else if (!text.includes(phrase)) {
      score += 4
      let direct = false
      for (const term of terms) {
        if (text.includes(term)) direct = true
        else if (context.includes(term)) score += 2
        else if (term.length >= 4 && words.some(word => near(word,term))) {
          direct = true
          score += 10
        } else return null
      }
      if (!direct) return null
    } else if (terms.length===1 && !words.includes(phrase) && /^\w+$/.test(phrase)) score += 4
    return {entry, score}
  }).filter(item => item !== null).sort((a,b)=>a.score-b.score).slice(0,30).map(item=>item.entry)
}
