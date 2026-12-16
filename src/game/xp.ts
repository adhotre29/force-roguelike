import { BALANCE } from './balance'

// XP only for a first correct answer (repeats give none), so refreshing or
// refarming a known question never pays twice. Caller checks firstAttempt.
export function xpForAnswer(difficulty: 1 | 2 | 3, correct: boolean, firstAttempt: boolean): number {
  if (!correct || !firstAttempt) return 0
  return BALANCE.xpByDifficulty[difficulty]
}

export function levelForXp(xp: number): { level: number; intoLevel: number; needed: number } {
  const level = Math.floor(xp / BALANCE.xpPerLevel) + 1
  return { level, intoLevel: xp % BALANCE.xpPerLevel, needed: BALANCE.xpPerLevel }
}
