export const filters = {
  all: 'All revisions', manual: 'Named checkpoints', automatic: 'Human edits',
  ai: 'AI updates', sync: 'Repository syncs', restore: 'Restores',
}
export type Filter = keyof typeof filters
export type Revision = {
  id: string
  revisionNumber: string
  title: string
  source: Exclude<Filter, 'all'>
  name: string | null
  createdAt: string
  authorName: string | null
  contributorNames: (string | null)[]
}

export const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const calendar = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

export function timeline(entries: Revision[], filter: Filter, now = new Date()) {
  const days: { date: string; runs: Revision[][] }[] = []
  let previousHour = ''
  // Check adjacency before filtering so hidden checkpoints still break a run.
  for (const entry of entries) {
    const stamp = new Date(entry.createdAt)
    const hour = entry.source === 'automatic' ? [stamp.getHours(), stamp.getTimezoneOffset()].join('/') : ''
    const continues = hour && hour === previousHour
    previousHour = hour
    if (filter !== 'all' && filter !== entry.source) continue
    const date = stamp.toDateString() === now.toDateString() ? 'Today' : calendar.format(stamp)
    if (days.at(-1)?.date !== date) days.push({ date, runs: [] })
    const runs = days.at(-1)!.runs
    if (continues && runs.length) runs.at(-1)!.push(entry)
    else runs.push([entry])
  }
  return days
}
