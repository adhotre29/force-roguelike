import type { Rng } from './rng'
import type { Question } from './types'

// Unseen first, then least recently seen. Sealed questions never enter.
// Caller passes a pool already filtered by floor difficulty (and excluding
// pending nemeses), widening difficulty if empty — see drawForFloor.
export function drawQuestion(
  pool: Question[],
  lastSeen: Map<string, number>,
  sealedExamIds: Set<string>,
  rng: Rng,
): Question {
  const open = pool.filter(
    (q) => !sealedExamIds.has(q.examId) && q.accepted.length > 0 && !q.reported && !q.flagged,
  )
  if (open.length === 0) throw new Error('No playable questions. Import a Training exam with answer keys first.')
  const oldest = Math.min(...open.map((q) => lastSeen.get(q.id) ?? 0))
  const best = open.filter((q) => (lastSeen.get(q.id) ?? 0) === oldest)
  return best[Math.floor(rng.next() * best.length)]
}

// Floor N mostly draws difficulty N, with neighbouring difficulty mixed in.
// Widens until something is drawable.
export function drawForFloor(
  pool: Question[],
  floor: number,
  eliteOrBoss: boolean,
  lastSeen: Map<string, number>,
  sealedExamIds: Set<string>,
  rng: Rng,
  excludeIds: Set<string> = new Set(),
): Question {
  const usable = pool.filter((q) => !excludeIds.has(q.id))
  const target = Math.min(3, floor + (eliteOrBoss ? 1 : 0)) as 1 | 2 | 3
  const bands: number[][] = [
    [target],
    [target - 1, target, target + 1].filter((d) => d >= 1 && d <= 3),
    [1, 2, 3],
  ]
  for (const band of bands) {
    const inBand = usable.filter((q) => band.includes(q.difficulty))
    try {
      // Prefer the target difficulty inside the band 70% of the time.
      const preferred = inBand.filter((q) => q.difficulty === target)
      if (preferred.length && rng.next() < 0.7) return drawQuestion(preferred, lastSeen, sealedExamIds, rng)
      return drawQuestion(inBand, lastSeen, sealedExamIds, rng)
    } catch {
      continue
    }
  }
  throw new Error('No playable questions. Import a Training exam with answer keys first.')
}
