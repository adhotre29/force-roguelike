import { BALANCE } from './balance'
import type { RelicId } from './relics'
import type { NodeType, Stance } from './types'

// Mutable per-run combat flags that relics read/write. Kept in the saved run
// so a refresh restores them exactly.
export interface CombatState {
  hearts: number
  maxHearts: number
  streak: number // consecutive correct answers
  bestStreak: number
  springPrimed: boolean
  frictionUsedThisFloor: boolean
  pulleyUsedThisFloor: boolean
  escapeUsed: boolean
  carryDamage: number // Conservation overflow waiting for the next enemy
  leverUsedThisFight: boolean
}

export function freshCombatState(): CombatState {
  return {
    hearts: BALANCE.startHearts,
    maxHearts: BALANCE.maxHearts,
    streak: 0,
    bestStreak: 0,
    springPrimed: false,
    frictionUsedThisFloor: false,
    pulleyUsedThisFloor: false,
    escapeUsed: false,
    carryDamage: 0,
    leverUsedThisFight: false,
  }
}

export function enemyMaxHp(kind: NodeType, floor: number, relics: RelicId[]): number {
  const table = BALANCE.enemyHp[kind === 'fight' ? 'normal' : kind] ?? BALANCE.enemyHp.normal
  let hp = table[Math.min(floor, table.length) - 1]
  if ((kind === 'elite' || kind === 'boss') && relics.includes('gravityWell')) {
    hp -= BALANCE.relics.gravityWellHp
  }
  return Math.max(1, hp)
}

export interface AttackResult {
  state: CombatState
  damage: number
  heartsLost: number
  enemyHp: number
  enemyDown: boolean
  died: boolean
  events: string[] // relic proc narration, in deterministic order
}

// Deterministic relic order:
//  correct: base damage -> Momentum -> Spring -> Conservation overflow -> Flywheel heal
//  wrong:   Pulley discount -> Friction block -> Escape Velocity save
export function resolveAttack(
  prev: CombatState,
  enemyHp: number,
  stance: Stance,
  correct: boolean,
  relics: RelicId[],
): AttackResult {
  const s: CombatState = { ...prev }
  const events: string[] = []
  const move = BALANCE[stance]
  let damage: number
  let heartsLost: number

  if (correct) {
    damage = move.damage
    if (relics.includes('momentum') && s.streak > 0) {
      const bonus = Math.min(BALANCE.relics.momentumCap, s.streak * BALANCE.relics.momentumPerStreak)
      damage += bonus
      events.push(`Momentum +${bonus}`)
    }
    if (relics.includes('spring') && s.springPrimed) {
      damage += BALANCE.relics.springBonus
      s.springPrimed = false
      events.push(`Spring +${BALANCE.relics.springBonus}`)
    }
    s.streak += 1
    s.bestStreak = Math.max(s.bestStreak, s.streak)
    const remaining = enemyHp - damage
    if (remaining < 0 && relics.includes('conservation')) {
      s.carryDamage += -remaining
      events.push(`Conservation carries ${-remaining}`)
    }
    if (relics.includes('flywheel') && s.streak % BALANCE.relics.flywheelEvery === 0) {
      if (s.hearts < s.maxHearts) {
        s.hearts += 1
        events.push('Flywheel heals 1')
      }
    }
    return {
      state: s,
      damage,
      heartsLost: 0,
      enemyHp: Math.max(0, remaining),
      enemyDown: remaining <= 0,
      died: false,
      events,
    }
  }

  // wrong
  s.streak = 0
  if (relics.includes('spring')) s.springPrimed = true
  heartsLost = move.cost
  if (stance === 'allIn' && relics.includes('pulley') && !s.pulleyUsedThisFloor) {
    heartsLost = 1
    s.pulleyUsedThisFloor = true
    events.push('Pulley softens the fall')
  }
  if (relics.includes('friction') && !s.frictionUsedThisFloor) {
    heartsLost = 0
    s.frictionUsedThisFloor = true
    events.push('Friction blocks the hit')
  }
  s.hearts -= heartsLost
  let died = s.hearts <= 0
  if (died && relics.includes('escapeVelocity') && !s.escapeUsed) {
    s.escapeUsed = true
    s.hearts = 1
    died = false
    events.push('Escape Velocity! You survive with 1 heart')
  }
  s.hearts = Math.max(0, s.hearts)
  return { state: s, damage: 0, heartsLost, enemyHp, enemyDown: false, died, events }
}

// Base rule without relics (spec section 11 shape).
export function resolveBase(hearts: number, enemyHp: number, stance: Stance, correct: boolean) {
  const move = BALANCE[stance]
  return correct
    ? { hearts, enemyHp: Math.max(0, enemyHp - move.damage) }
    : { hearts: Math.max(0, hearts - move.cost), enemyHp }
}

export function heal(s: CombatState, n: number): CombatState {
  return { ...s, hearts: Math.min(s.maxHearts, s.hearts + n) }
}

// Applying Inertia on pickup.
export function applyPickup(s: CombatState, relic: RelicId): CombatState {
  if (relic === 'inertia') {
    const maxHearts = Math.min(BALANCE.maxHearts + 1, s.maxHearts + 1)
    return { ...s, maxHearts, hearts: Math.min(maxHearts, s.hearts + 1) }
  }
  return s
}
