import type { Drawing } from './canvas-drawings'
import type { Connection } from './canvas-arrows'
import type { CanvasCard } from './canvas-layout'

export type Layout = Pick<CanvasCard, 'id' | 'version' | 'x' | 'y' | 'width' | 'height' | 'frameId'> & { zIndex?: number }
export type Change =
  | { kind: 'drawing'; before: Drawing[]; after: Drawing[]; lines?: { before: Connection[]; after: Connection[] }
    moves?: { before: Layout[]; after: Layout[] } }
  | { kind: 'layout'; before: Layout[]; after: Layout[] }
export type HistoryDirection = 'undo' | 'redo'
export type Receipt = { versions: { id: string; version: string }[] }

// Pair every new position with the version it replaces.
export function layoutPayload(before: Layout[], after: Layout[]) {
  return after.map((item, i) => ({ ...item, version: before[i].version }))
}

// Only order changes include zIndex. Leaving it out keeps the current layer.
export function layoutOf({ id, version, x, y, width, height, frameId }: Layout): Layout {
  return { id, version, x, y, width, height, frameId }
}

// One step can remove or restore drawings together with their attached arrows.
export function lineChange(before: Connection[], after: Connection[]): Change {
  return { kind: 'drawing', before: [], after: [], lines: { before, after } }
}

// The stacks contain instructions ready to execute. Only rebase a version if
// this tab just restored that exact state. Never rebase from a project refresh.
export class CanvasHistory {
  undo: Change[] = []
  redo: Change[] = []

  commit(change: Change, receipt: Receipt, direction?: HistoryDirection) {
    const replacements = new Map<string, string>()
    function restored(old: string, version: string) {
      if (direction && old) replacements.set(old, version)
      return version
    }
    const versions = new Map(receipt.versions.map(v => [v.id, v.version]))
    const stamp = <T extends { id: string; version: string }>(item: T) => {
      const version = versions.get(item.id)
      if (!version) throw new Error('Incomplete object versions')
      return { ...item, version: restored(item.version, version) }
    }
    const inverse: Change = change.kind === 'layout'
      ? { kind: 'layout', after: change.before, before: change.after.map(stamp) }
      : { kind: 'drawing', after: change.before, before: change.after.map(stamp),
        ...(change.lines && { lines: { after: change.lines.before, before: change.lines.after.map(stamp) } }),
        ...(change.moves && { moves: { after: change.moves.before, before: change.moves.after.map(stamp) } }) }
    if (direction) this[direction].pop()
    else this.redo.length = 0
    // An intervening action can involve only a subset of an earlier group.
    if (replacements.size) {
      for (const action of [...this.undo, ...this.redo]) {
        const lines = action.kind === 'drawing' ? [action.lines, action.moves].flatMap(part => part ? [...part.before, ...part.after] : []) : []
        for (const state of [...action.before, ...action.after, ...lines]) {
          state.version = replacements.get(state.version) ?? state.version
        }
      }
    }
    const target = direction === 'undo' ? this.redo : this.undo
    target.push(inverse)
    if (target.length > 100) target.shift()
  }
}
