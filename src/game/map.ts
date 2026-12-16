import { BALANCE } from './balance'
import { pick, type Rng } from './rng'
import type { MapNode, NodeType } from './types'

// One floor: rowsPerFloor choice rows (2-3 nodes each) then a boss.
// Edges connect each node to 1-2 nodes in the next row; every node in the
// next row is reachable from at least one node below.
export function generateFloor(rng: Rng, floor: number, nemesisDue: boolean): MapNode[] {
  const nodes: MapNode[] = []
  const rows: MapNode[][] = []
  for (let row = 0; row < BALANCE.rowsPerFloor; row++) {
    const count = row === 0 ? 2 : 2 + Math.floor(rng.next() * 2) // 2-3
    const rowNodes: MapNode[] = []
    for (let col = 0; col < count; col++) {
      rowNodes.push({ id: `f${floor}r${row}c${col}`, type: nodeType(rng, row), row, col, next: [] })
    }
    rows.push(rowNodes)
    nodes.push(...rowNodes)
  }
  // At most one Nemesis node per floor, only if one is due.
  if (nemesisDue) {
    const candidates = rows.flat().filter((n) => n.row > 0)
    if (candidates.length) pick(rng, candidates).type = 'nemesis'
  }
  const boss: MapNode = {
    id: `f${floor}boss`,
    type: 'boss',
    row: BALANCE.rowsPerFloor,
    col: 0,
    next: [],
  }
  nodes.push(boss)
  const allRows = [...rows, [boss]]
  for (let r = 0; r < allRows.length - 1; r++) {
    const cur = allRows[r]
    const nxt = allRows[r + 1]
    for (const n of cur) {
      const targets = new Set<string>()
      // connect to the nearest column(s) so paths look sane
      const sorted = [...nxt].sort(
        (a, b) => Math.abs(a.col / Math.max(1, nxt.length - 1) - n.col / Math.max(1, cur.length - 1)) -
          Math.abs(b.col / Math.max(1, nxt.length - 1) - n.col / Math.max(1, cur.length - 1)),
      )
      targets.add(sorted[0].id)
      if (sorted[1] && rng.next() < 0.6) targets.add(sorted[1].id)
      n.next = [...targets]
    }
    // guarantee reachability of every next-row node
    for (const m of nxt) {
      if (!cur.some((n) => n.next.includes(m.id))) {
        pick(rng, cur).next.push(m.id)
      }
    }
  }
  return nodes
}

function nodeType(rng: Rng, row: number): NodeType {
  const roll = rng.next()
  if (row === 0) return roll < 0.8 ? 'fight' : 'treasure'
  if (roll < 0.45) return 'fight'
  if (roll < 0.65) return 'elite'
  if (roll < 0.8) return 'treasure'
  return 'rest'
}

export function reachableFrom(nodes: MapNode[], currentId: string | null): Set<string> {
  if (!currentId) return new Set(nodes.filter((n) => n.row === 0).map((n) => n.id))
  const cur = nodes.find((n) => n.id === currentId)
  return new Set(cur?.next ?? [])
}
