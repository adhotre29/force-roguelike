import { BALANCE, ENEMY_FAMILY } from './balance'
import type { Choice, Nemesis, Question } from './types'

const DAY = 24 * 60 * 60 * 1000

export function makeNemesis(q: Question, wrongLetter: Choice, now: number): Nemesis {
  const family = ENEMY_FAMILY[q.topics[0] ?? 'kinematics'].name
  return {
    questionId: q.id,
    name: `The ${family} that got you`,
    bornAt: now,
    wrongLetter,
    stage: 0,
    dueAt: now + BALANCE.nemesisIntervalsDays[0] * DAY,
    scars: 1,
  }
}

// Correct: advance to the next interval; clearing the 7-day stage destroys it.
// Wrong: schedule restarts, another scar.
export function resolveNemesis(n: Nemesis, correct: boolean, now: number, wrongLetter?: Choice): Nemesis {
  if (!correct) {
    return {
      ...n,
      stage: 0,
      dueAt: now + BALANCE.nemesisIntervalsDays[0] * DAY,
      scars: n.scars + 1,
      wrongLetter: wrongLetter ?? n.wrongLetter,
    }
  }
  const stage = n.stage + 1
  if (stage >= BALANCE.nemesisIntervalsDays.length) {
    return { ...n, stage, destroyed: true, dueAt: Infinity }
  }
  return { ...n, stage, dueAt: now + BALANCE.nemesisIntervalsDays[stage] * DAY }
}

export const isDue = (n: Nemesis, now: number) => !n.destroyed && now >= n.dueAt
