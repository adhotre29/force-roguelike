import { describe, expect, it } from 'vitest'
import { BALANCE } from '../../src/game/balance'
import { applyPickup, enemyMaxHp, freshCombatState, resolveAttack, resolveBase } from '../../src/game/combat'
import { drawForFloor, drawQuestion } from '../../src/game/draw'
import { generateFloor, reachableFrom } from '../../src/game/map'
import { isDue, makeNemesis, resolveNemesis } from '../../src/game/nemesis'
import { makeRng } from '../../src/game/rng'
import { SAMPLE_QUESTIONS } from '../../src/game/samples'
import type { Question } from '../../src/game/types'
import { levelForXp, xpForAnswer } from '../../src/game/xp'

const q = (id: string, examId: string, difficulty: 1 | 2 | 3, accepted: Question['accepted'] = ['A']): Question => ({
  id, examId, number: 1, topics: ['kinematics'], difficulty, accepted, imageId: 'x',
})

describe('samples', () => {
  it('has 40 labelled originals with keys', () => {
    expect(SAMPLE_QUESTIONS).toHaveLength(40)
    for (const s of SAMPLE_QUESTIONS) {
      expect(s.sample).toBe(true)
      expect(s.accepted).toHaveLength(1)
    }
  })
})

describe('combat base', () => {
  it('strike/all-in damage and costs', () => {
    expect(resolveBase(3, 20, 'strike', true)).toEqual({ hearts: 3, enemyHp: 10 })
    expect(resolveBase(3, 20, 'allIn', true)).toEqual({ hearts: 3, enemyHp: 0 })
    expect(resolveBase(3, 20, 'strike', false)).toEqual({ hearts: 2, enemyHp: 20 })
    expect(resolveBase(3, 20, 'allIn', false)).toEqual({ hearts: 1, enemyHp: 20 })
  })
  it('enemy HP table + gravity well', () => {
    expect(enemyMaxHp('fight', 1, [])).toBe(10)
    expect(enemyMaxHp('boss', 3, [])).toBe(50)
    expect(enemyMaxHp('elite', 2, ['gravityWell'])).toBe(25)
    expect(enemyMaxHp('fight', 2, ['gravityWell'])).toBe(15)
  })
})

describe('relics', () => {
  it('friction blocks first hit per floor only', () => {
    const a = resolveAttack(freshCombatState(), 10, 'strike', false, ['friction'])
    expect(a.heartsLost).toBe(0)
    const b = resolveAttack(a.state, 10, 'strike', false, ['friction'])
    expect(b.heartsLost).toBe(1)
  })
  it('momentum scales with streak and caps', () => {
    const s = { ...freshCombatState(), streak: 3 }
    expect(resolveAttack(s, 100, 'strike', true, ['momentum']).damage).toBe(16)
    const s2 = { ...freshCombatState(), streak: 99 }
    expect(resolveAttack(s2, 100, 'strike', true, ['momentum']).damage).toBe(20)
  })
  it('spring primes on miss, pays on next correct', () => {
    const miss = resolveAttack(freshCombatState(), 50, 'strike', false, ['spring'])
    expect(miss.state.springPrimed).toBe(true)
    const hit = resolveAttack(miss.state, 50, 'strike', true, ['spring'])
    expect(hit.damage).toBe(20)
    expect(hit.state.springPrimed).toBe(false)
  })
  it('flywheel heals every third consecutive correct', () => {
    const s = { ...freshCombatState(), hearts: 2, streak: 2 }
    const r = resolveAttack(s, 100, 'strike', true, ['flywheel'])
    expect(r.state.hearts).toBe(3)
  })
  it('pulley softens first failed all-in per floor', () => {
    const a = resolveAttack(freshCombatState(), 10, 'allIn', false, ['pulley'])
    expect(a.heartsLost).toBe(1)
    const b = resolveAttack(a.state, 10, 'allIn', false, ['pulley'])
    expect(b.heartsLost).toBe(2)
  })
  it('inertia pickup raises max hearts and heals', () => {
    const s = applyPickup({ ...freshCombatState(), hearts: 3 }, 'inertia')
    expect(s.maxHearts).toBe(BALANCE.maxHearts + 1)
    expect(s.hearts).toBe(4)
  })
  it('conservation carries overflow', () => {
    const r = resolveAttack(freshCombatState(), 5, 'allIn', true, ['conservation'])
    expect(r.enemyDown).toBe(true)
    expect(r.state.carryDamage).toBe(15)
  })
  it('escape velocity saves once', () => {
    const s = { ...freshCombatState(), hearts: 1 }
    const a = resolveAttack(s, 10, 'strike', false, ['escapeVelocity'])
    expect(a.died).toBe(false)
    expect(a.state.hearts).toBe(1)
    const b = resolveAttack(a.state, 10, 'strike', false, ['escapeVelocity'])
    expect(b.died).toBe(true)
  })
  it('lever/gravityWell are passive in resolveAttack (no crash, base damage)', () => {
    expect(resolveAttack(freshCombatState(), 30, 'strike', true, ['lever', 'gravityWell']).damage).toBe(10)
  })
  it('deterministic order: momentum+spring stack', () => {
    const s = { ...freshCombatState(), streak: 2, springPrimed: true }
    const r = resolveAttack(s, 100, 'allIn', true, ['momentum', 'spring'])
    expect(r.damage).toBe(20 + 4 + 10)
    expect(r.events[0]).toContain('Momentum')
  })
})

describe('drawing and sealing', () => {
  const pool = [q('a', 'training', 1), q('b', 'sealed-exam', 1), q('c', 'training', 1, [])]
  it('sealed and keyless questions never enter', () => {
    const rng = makeRng(42)
    for (let i = 0; i < 20; i++) {
      expect(drawQuestion(pool, new Map(), new Set(['sealed-exam']), rng).id).toBe('a')
    }
  })
  it('unseen first, then least recently seen', () => {
    const rng = makeRng(1)
    const seen = new Map([['a', 100]])
    const pool2 = [q('a', 't', 1), q('d', 't', 1)]
    expect(drawQuestion(pool2, seen, new Set(), rng).id).toBe('d')
  })
  it('drawForFloor widens difficulty and excludes ids', () => {
    const rng = makeRng(7)
    const pool3 = [q('x', 't', 3)]
    expect(drawForFloor(pool3, 1, false, new Map(), new Set(), rng).id).toBe('x')
    expect(() => drawForFloor(pool3, 1, false, new Map(), new Set(), rng, new Set(['x']))).toThrow()
  })
  it('rng is reproducible from saved state', () => {
    const a = makeRng(123)
    const first = [a.next(), a.next()]
    const b = makeRng(123)
    expect([b.next(), b.next()]).toEqual(first)
    const c = makeRng(a.state)
    expect(c.next()).toBe(a.next())
  })
})

describe('map', () => {
  it('floor has 3 rows + boss, all reachable', () => {
    const nodes = generateFloor(makeRng(9), 1, true)
    expect(nodes.filter((n) => n.type === 'boss')).toHaveLength(1)
    expect(nodes.filter((n) => n.type === 'nemesis').length).toBeLessThanOrEqual(1)
    // BFS from start row reaches boss
    const seen = new Set<string>()
    let frontier = [...reachableFrom(nodes, null)]
    while (frontier.length) {
      const next: string[] = []
      for (const id of frontier) {
        if (seen.has(id)) continue
        seen.add(id)
        next.push(...(nodes.find((n) => n.id === id)?.next ?? []))
      }
      frontier = next
    }
    expect(seen.size).toBe(nodes.length)
  })
})

describe('nemesis schedule', () => {
  const DAY = 24 * 60 * 60 * 1000
  it('due after 1, 3, 7 days; destroyed after third clear', () => {
    const now = 1_000_000
    let n = makeNemesis(SAMPLE_QUESTIONS[0], 'B', now)
    expect(isDue(n, now)).toBe(false)
    expect(isDue(n, now + DAY)).toBe(true)
    n = resolveNemesis(n, true, now + DAY)
    expect(n.dueAt).toBe(now + DAY + 3 * DAY)
    n = resolveNemesis(n, true, n.dueAt)
    expect(n.dueAt).toBe(now + DAY + 3 * DAY + 7 * DAY)
    n = resolveNemesis(n, true, n.dueAt)
    expect(n.destroyed).toBe(true)
  })
  it('miss restarts schedule and adds a scar', () => {
    const now = 5_000_000
    let n = makeNemesis(SAMPLE_QUESTIONS[0], 'B', now)
    n = resolveNemesis(n, true, now + DAY)
    n = resolveNemesis(n, false, now + 4 * DAY, 'C')
    expect(n.stage).toBe(0)
    expect(n.scars).toBe(2)
    expect(n.wrongLetter).toBe('C')
  })
})

describe('xp', () => {
  it('first correct only, by difficulty', () => {
    expect(xpForAnswer(1, true, true)).toBe(10)
    expect(xpForAnswer(3, true, true)).toBe(35)
    expect(xpForAnswer(3, true, false)).toBe(0)
    expect(xpForAnswer(3, false, true)).toBe(0)
  })
  it('levels', () => {
    expect(levelForXp(0).level).toBe(1)
    expect(levelForXp(200).level).toBe(2)
  })
})
