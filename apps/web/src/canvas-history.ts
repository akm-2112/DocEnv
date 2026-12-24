import type { Drawing } from './canvas-drawings'
import type { CanvasCard, ConnectionEndpoints } from './canvas-layout'

export type Layout = Pick<CanvasCard, 'id' | 'version' | 'x' | 'y' | 'width' | 'height'>
export type Line = { version: string; label?: string | null }
export type Change =
  | { kind: 'drawing'; before: Drawing[]; after: Drawing[] }
  | { kind: 'layout'; before: Layout[]; after: Layout[] }
  | { kind: 'line'; endpoints: ConnectionEndpoints; before: Line | null; after: Line | null }
export type HistoryDirection = 'undo' | 'redo'
export type Receipt = { versions: { id: string; version: string }[] } | { version: string }

export function layoutOf({ id, version, x, y, width, height }: Layout): Layout {
  return { id, version, x, y, width, height }
}

export function lineChange(endpoints: ConnectionEndpoints, before: Line | null, label?: string | null): Change {
  return {
    kind: 'line', endpoints: { firstId: endpoints.firstId, secondId: endpoints.secondId },
    before: before && { version: before.version, label: before.label },
    after: label === undefined ? null : { version: '', label },
  }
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
    let inverse: Change
    if (change.kind !== 'line') {
      if (!('versions' in receipt)) throw new Error('Missing object versions')
      const versions = new Map(receipt.versions.map(v => [v.id, v.version]))
      if (change.after.some(item => !versions.has(item.id))) throw new Error('Incomplete object versions')
      const stamp = <T extends Layout>(item: T) => ({ ...item, version: restored(item.version, versions.get(item.id)!) })
      inverse = change.kind === 'layout'
        ? { kind: 'layout', after: change.before, before: change.after.map(stamp) }
        : { kind: 'drawing', after: change.before, before: change.after.map(stamp) }
    } else {
      if (!('version' in receipt)) throw new Error('Missing connection version')
      const { version } = receipt
      inverse = { kind: 'line', endpoints: change.endpoints, after: change.before,
        before: change.after && { ...change.after, version: restored(change.after.version, version) } }
    }
    if (direction) this[direction].pop()
    else this.redo.length = 0
    // An intervening action can involve only a subset of an earlier group.
    if (replacements.size) {
      for (const action of [...this.undo, ...this.redo]) {
        const states = action.kind !== 'line' ? [...action.before, ...action.after] : [action.before, action.after]
        for (const state of states) {
          if (state) state.version = replacements.get(state.version) ?? state.version
        }
      }
    }
    const target = direction === 'undo' ? this.redo : this.undo
    target.push(inverse)
    if (target.length > 100) target.shift()
  }
}
